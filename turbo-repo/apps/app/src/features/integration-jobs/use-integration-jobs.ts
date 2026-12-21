"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import useSWRInfinite from "swr/infinite";
import type {
  AsyncJob,
  JobListFilters,
  JobsOverview,
  NotificationRule,
  NotificationRuleUpsert,
} from "./integration-job.types";
import {
  deleteNotificationRule,
  fetchJob,
  fetchJobs,
  fetchJobsCount,
  fetchJobsOverview,
  fetchNotificationRules,
  retryJob,
  upsertNotificationRule,
} from "./integration-jobs-data-service";

const JOBS_KEY = "org-integration-jobs";
const JOBS_COUNT_KEY = "org-integration-jobs-count";
const OVERVIEW_KEY = "org-integration-jobs-overview";
const JOB_KEY = "org-integration-job";
const RULES_KEY = "org-integration-notification-rules";

/** The filters, in the fixed order both SWR keys use. */
const filterKey = (filters: JobListFilters) => [
  filters.state ?? "",
  filters.jobType ?? "",
  filters.chainKey ?? "",
  filters.executor ?? "",
  filters.search ?? "",
];

export function useIntegrationJobs(orgSlug: string | null, filters: JobListFilters = {}) {
  const { data, error, isLoading, mutate } = useSWR<AsyncJob[], Error>(
    orgSlug
      ? [JOBS_KEY, orgSlug, ...filterKey(filters), filters.limit ?? 100, filters.offset ?? 0]
      : null,
    () => fetchJobs(orgSlug as string, filters),
    { revalidateOnFocus: false, dedupingInterval: 5_000, keepPreviousData: true },
  );
  return { jobs: data ?? [], isLoading, error, refresh: mutate };
}

/** How many jobs the console asks for at a time. */
export const JOBS_PAGE_SIZE = 50;

/** Said on the window when the jobs changed: the paged list refreshes then. */
const JOBS_CHANGED_EVENT = "integration-jobs-changed";

/**
 * The jobs a page at a time, for a list that loads more as it scrolls:
 * `loadMore` asks for the next page. SWR's filtered refresh skips lists like
 * this one, so a change to the jobs reaches it as a window event instead.
 */
export function useIntegrationJobPages(
  orgSlug: string | null,
  filters: JobListFilters,
  total: number | null
) {
  const { data, error, isLoading, isValidating, size, setSize, mutate } = useSWRInfinite<
    AsyncJob[],
    Error
  >(
    (index, previous: AsyncJob[] | null) => {
      if (!orgSlug) return null;
      if (previous && previous.length < JOBS_PAGE_SIZE) return null;
      return [
        JOBS_KEY,
        orgSlug,
        "pages",
        ...filterKey(filters),
        JOBS_PAGE_SIZE,
        index,
      ];
    },
    // The page's number is the key's last part.
    (key: readonly unknown[]) =>
      fetchJobs(orgSlug as string, {
        ...filters,
        limit: JOBS_PAGE_SIZE,
        offset: (key.at(-1) as number) * JOBS_PAGE_SIZE,
      }),
    { revalidateOnFocus: false, revalidateFirstPage: false, dedupingInterval: 5_000 }
  );

  useEffect(() => {
    const refresh = (event: Event) => {
      const ids = new Set((event as CustomEvent<string[]>).detail);
      void mutate((pages) => pages, {
        revalidate: (page, key) =>
          !page ||
          (key as unknown[]).at(-1) === 0 ||
          page.some((job) => ids.has(job.id)),
      });
    };
    window.addEventListener(JOBS_CHANGED_EVENT, refresh);
    return () => window.removeEventListener(JOBS_CHANGED_EVENT, refresh);
  }, [mutate]);

  // A job can move between two requests: shown once.
  const jobs = useMemo(() => {
    const seen = new Set<string>();
    return (data ?? []).flat().filter((job) => {
      if (seen.has(job.id)) return false;
      seen.add(job.id);
      return true;
    });
  }, [data]);

  const last = data?.at(-1);
  const missingPage = !!data && data.length < size;
  const loadingMore = !isLoading && isValidating && missingPage;
  const hasMore =
    last?.length === JOBS_PAGE_SIZE && (total === null || jobs.length < total);

  return {
    jobs,
    isLoading,
    loadingMore,
    error,
    loadMore: () => {
      if (hasMore && !error && !isValidating) void setSize((data?.length ?? 0) + 1);
    },
  };
}

/**
 * Total matching jobs, keyed on the filters alone — paging reuses the cached
 * count instead of recounting the ledger on every page turn.
 */
export function useIntegrationJobsCount(orgSlug: string | null, filters: JobListFilters = {}) {
  const { data, isLoading } = useSWR<number, Error>(
    orgSlug ? [JOBS_COUNT_KEY, orgSlug, ...filterKey(filters)] : null,
    () => fetchJobsCount(orgSlug as string, filters),
    { revalidateOnFocus: false, dedupingInterval: 5_000, keepPreviousData: true },
  );
  return { total: data ?? null, isLoading };
}

export function useIntegrationJobsOverview(orgSlug: string | null) {
  const { data, error, isLoading, mutate } = useSWR<JobsOverview, Error>(
    orgSlug ? [OVERVIEW_KEY, orgSlug] : null,
    () => fetchJobsOverview(orgSlug as string),
    { revalidateOnFocus: false, dedupingInterval: 10_000 },
  );
  return { overview: data ?? null, isLoading, error, refresh: mutate };
}

export function useIntegrationJob(orgSlug: string | null, jobId: string | null) {
  const { data, error, isLoading, mutate } = useSWR<AsyncJob, Error>(
    orgSlug && jobId ? [JOB_KEY, orgSlug, jobId] : null,
    () => fetchJob(orgSlug as string, jobId as string),
    { revalidateOnFocus: false },
  );
  return { job: data ?? null, isLoading, error, refresh: mutate };
}

/** Chain members for the detail panel (only fetches when the job has a chain). */
export function useIntegrationJobChain(orgSlug: string | null, chainKey: string | null) {
  const { data } = useSWR<AsyncJob[], Error>(
    orgSlug && chainKey ? [JOBS_KEY, orgSlug, "chain", chainKey] : null,
    () => fetchJobs(orgSlug as string, { chainKey: chainKey as string, limit: 50 }),
    { revalidateOnFocus: false, dedupingInterval: 5_000 },
  );
  return { chain: data ?? [] };
}

export function useRetryJob(orgSlug: string | null) {
  const { mutate } = useSWRConfig();
  const [retrying, setRetrying] = useState<string | null>(null);
  const [retryError, setRetryError] = useState<Error | null>(null);

  const retry = useCallback(
    async (jobId: string) => {
      if (!orgSlug) return null;
      setRetrying(jobId);
      setRetryError(null);
      try {
        const updated = await retryJob(orgSlug, jobId);
        window.dispatchEvent(new CustomEvent(JOBS_CHANGED_EVENT, { detail: [jobId] }));
        await Promise.all([
          mutate(
            (key) =>
              Array.isArray(key) &&
              (key[0] === JOBS_KEY || key[0] === JOBS_COUNT_KEY) &&
              key[1] === orgSlug,
          ),
          mutate([OVERVIEW_KEY, orgSlug]),
          mutate([JOB_KEY, orgSlug, jobId]),
        ]);
        return updated;
      } catch (error) {
        setRetryError(error as Error);
        return null;
      } finally {
        setRetrying(null);
      }
    },
    [orgSlug, mutate],
  );

  return { retry, retrying, retryError };
}

export function useNotificationRules(orgSlug: string | null) {
  const { data, error, isLoading, mutate } = useSWR<NotificationRule[], Error>(
    orgSlug ? [RULES_KEY, orgSlug] : null,
    () => fetchNotificationRules(orgSlug as string),
    { revalidateOnFocus: false, dedupingInterval: 5_000 },
  );
  return { rules: data ?? [], isLoading, error, refresh: mutate };
}

/** Save/delete a notification rule, revalidating the rules list on success. */
export function useSaveNotificationRule(orgSlug: string | null) {
  const { mutate } = useSWRConfig();
  const [saving, setSaving] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<Error | null>(null);

  const run = useCallback(
    async (jobType: string, action: () => Promise<unknown>) => {
      if (!orgSlug) return false;
      setSaving(jobType);
      setSaveError(null);
      try {
        await action();
        await mutate([RULES_KEY, orgSlug]);
        return true;
      } catch (error) {
        setSaveError(error as Error);
        return false;
      } finally {
        setSaving(null);
      }
    },
    [orgSlug, mutate],
  );

  const save = useCallback(
    (jobType: string, rule: NotificationRuleUpsert) =>
      run(jobType, () => upsertNotificationRule(orgSlug as string, jobType, rule)),
    [orgSlug, run],
  );

  const remove = useCallback(
    (jobType: string) => run(jobType, () => deleteNotificationRule(orgSlug as string, jobType)),
    [orgSlug, run],
  );

  return { save, remove, saving, saveError, clearError: () => setSaveError(null) };
}

/** Revalidates every jobs-related SWR key for the org (used on live events). */
export function useRevalidateJobs(orgSlug: string | null) {
  const { mutate } = useSWRConfig();
  return useCallback((jobIds: string[] = []) => {
    if (!orgSlug) return;
    window.dispatchEvent(new CustomEvent(JOBS_CHANGED_EVENT, { detail: jobIds }));
    void mutate(
      (key) =>
        Array.isArray(key) &&
        (key[0] === JOBS_KEY ||
          key[0] === JOBS_COUNT_KEY ||
          key[0] === OVERVIEW_KEY ||
          key[0] === JOB_KEY) &&
        key[1] === orgSlug,
    );
  }, [orgSlug, mutate]);
}
