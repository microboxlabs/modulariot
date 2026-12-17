"use client";

import { useEffect, useMemo, useState } from "react";
import {
  HiOutlineBell,
  HiOutlineRefresh,
} from "react-icons/hi";
import { useDebounce } from "use-debounce";
import { headerCountClass } from "@/features/layout/components/unified-header/header-count";
import { HeaderBreadcrumbAddon } from "@/features/layout/components/unified-header/header-page-actions-context";
import BaseTable, { type BaseTableColumn } from "@/features/common/components/base-table/base-table";
import { tr } from "@/features/i18n/tr.service";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { useOrgScopes } from "@/features/layout/components/secured-navbar/org-switcher/use-org-scopes";
import {
  JOB_STATES,
  JOB_STATE_DOT,
  formatDateTime,
  jobContextLine,
  jobLabel,
  jobTypeLabel,
  readJobOp,
  relativeAge,
  shortJobId,
  type AsyncJob,
  type JobState,
} from "../integration-job.types";
import {
  useIntegrationJobPages,
  useIntegrationJobsCount,
  useIntegrationJobsOverview,
  useRevalidateJobs,
} from "../use-integration-jobs";
import { useJobEvents } from "../use-job-events";
import JobDetailPanel from "./job-detail-panel";
import JobStateBadge from "./job-state-badge";
import NotificationRulesPanel from "./notification-rules-panel";

interface JobConsolePageContentProps {
  readonly dict: I18nRecord;
  /** The whole dictionary, for the table's own words. */
  readonly rootDict: I18nRecord;
}

/** Long enough that typing a correlation key is one request, not eight. */
const SEARCH_DEBOUNCE_MS = 350;

const CONTEXT_TONE: Record<JobState, string> = {
  PENDING: "text-amber-600 dark:text-amber-400",
  RUNNING: "text-blue-600 dark:text-blue-400",
  SUCCEEDED: "text-green-700 dark:text-green-400",
  FAILED: "text-rose-600 dark:text-rose-400",
  CANCELLED: "text-gray-500 dark:text-gray-400",
};

/**
 * The one value a header filter is set to: the server takes a single one, so
 * ticking another takes the previous one's place.
 */
function picked(current: string, next: readonly string[] = []): string {
  return next.find((value) => value !== current) ?? next[0] ?? "";
}

/**
 * The ledger's columns. The server filters and orders it a page at a time, so
 * only what it can filter has a filter, and nothing is ordered from here.
 */
function jobColumns({
  jobTypes,
  lanes,
  nowMs,
  dict,
  onOpen,
}: Readonly<{
  jobTypes: readonly string[];
  lanes: readonly string[];
  nowMs: number;
  dict: I18nRecord;
  onOpen: (jobId: string) => void;
}>): BaseTableColumn<AsyncJob>[] {
  return [
    {
      key: "jobType",
      label: tr("table.job", dict),
      filter: "options",
      sortable: false,
      options: jobTypes.map((type) => ({
        value: type,
        label: jobTypeLabel(type),
      })),
      value: (job) => job.jobType,
      render: (job) => (
        // A button, for opening the detail from the keyboard; the row's click
        // is the mouse's convenience.
        <button type="button" onClick={() => onOpen(job.id)} className="block text-left">
          <span className="block text-[13px] font-semibold text-gray-900 dark:text-white">
            {jobLabel(job.jobType, readJobOp(job.payload))}
          </span>
          <span className="block font-mono text-[10px] text-gray-400 dark:text-gray-500">
            {shortJobId(job.id)}
            {job.chainKey ? ` · ${tr("table.chainStep", dict)} ${job.chainSequence}` : ""}
          </span>
        </button>
      ),
    },
    {
      key: "correlation",
      label: tr("table.correlation", dict),
      filter: "search",
      sortable: false,
      value: (job) => job.correlationKey,
      render: (job) => <span className="font-mono">{job.correlationKey ?? "—"}</span>,
    },
    {
      key: "lane",
      label: tr("table.lane", dict),
      filter: "options",
      sortable: false,
      options: lanes.map((lane) => ({ value: lane, label: lane })),
      value: (job) => job.executor,
      render: (job) => (
        <span className="rounded bg-gray-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-gray-700 dark:bg-gray-700 dark:text-gray-300">
          {job.executor}
        </span>
      ),
    },
    {
      key: "state",
      label: tr("table.state", dict),
      filter: "options",
      sortable: false,
      options: JOB_STATES.map((state) => ({
        value: state,
        label: tr(`states.${state}`, dict),
      })),
      value: (job) => job.state,
      render: (job) => <JobStateBadge state={job.state} label={tr(`states.${job.state}`, dict)} />,
    },
    {
      key: "attempts",
      label: tr("table.attempts", dict),
      sortable: false,
      value: (job) => job.attempts,
      render: (job) => (
        <span
          className={`font-mono ${
            job.attempts > 1 ? "text-amber-600 dark:text-amber-400" : "text-gray-500 dark:text-gray-400"
          }`}
        >
          {job.attempts}/{job.maxAttempts}
        </span>
      ),
    },
    {
      key: "detail",
      label: tr("table.detail", dict),
      sortable: false,
      value: (job) => jobContextLine(job, nowMs),
      render: (job) => (
        <span className={`block max-w-[220px] truncate ${CONTEXT_TONE[job.state]}`}>
          {jobContextLine(job, nowMs)}
        </span>
      ),
    },
    {
      key: "age",
      label: tr("table.age", dict),
      sortable: false,
      value: (job) => job.createdAt,
      render: (job) => (
        <span
          className="whitespace-nowrap text-[11px] text-gray-400 dark:text-gray-500"
          title={formatDateTime(job.createdAt)}
        >
          {relativeAge(job.createdAt, nowMs)}
        </span>
      ),
    },
  ];
}

export default function JobConsolePageContent({ dict, rootDict }: JobConsolePageContentProps) {
  const { activeOrg } = useOrgScopes();
  const orgSlug = activeOrg?.slug ?? null;

  const [stateFilter, setStateFilter] = useState<JobState | null>(null);
  const [typeFilter, setTypeFilter] = useState<string>("");
  const [laneFilter, setLaneFilter] = useState<string>("");
  const [searchInput, setSearchInput] = useState("");
  const [search] = useDebounce(searchInput, SEARCH_DEBOUNCE_MS);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // One right-hand panel at a time: a job opens the detail, the bell opens
  // the notification rules — each closes the other.
  const openJob = (jobId: string) => {
    setRulesOpen(false);
    setSelectedJobId(jobId);
  };

  // Countdown/age labels tick every 5s without refetching.
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 5_000);
    return () => window.clearInterval(timer);
  }, []);

  const { overview, isLoading: overviewLoading } = useIntegrationJobsOverview(orgSlug);

  // Every filter is applied by the backend over the whole ledger — a console
  // that sifted only the loaded page would hide the rows being looked for.
  const filters = useMemo(
    () => ({
      state: stateFilter ?? undefined,
      jobType: typeFilter || undefined,
      executor: laneFilter || undefined,
      search: search.trim() || undefined,
    }),
    [stateFilter, typeFilter, laneFilter, search],
  );

  const { total } = useIntegrationJobsCount(orgSlug, filters);
  const { jobs, isLoading, loadingMore, error, loadMore } = useIntegrationJobPages(
    orgSlug,
    filters,
    total,
  );
  const { connected, liveConfigured } = useJobEvents(orgSlug);

  // Refresh has to revalidate the count and the overview too, not just the
  // rows: on their own the page would come back fresh beside a stale "of N"
  // and stale state tiles. This is the same fan-out a live event triggers.
  const refresh = useRevalidateJobs(orgSlug);

  // Dropdown options are facets of the whole ledger, not of the rows on
  // screen — otherwise they would change as the operator pages. Older
  // backends don't send them; fall back to what this page holds.
  const jobTypes = useMemo(() => {
    const types = new Set<string>(overview?.jobTypes ?? jobs.map((job) => job.jobType));
    if (typeFilter) types.add(typeFilter);
    return [...types].sort((a, b) => a.localeCompare(b));
  }, [overview?.jobTypes, jobs, typeFilter]);

  const lanes = useMemo(() => {
    const executors = new Set<string>(overview?.executors ?? jobs.map((job) => job.executor));
    if (laneFilter) executors.add(laneFilter);
    return [...executors].sort((a, b) => a.localeCompare(b));
  }, [overview?.executors, jobs, laneFilter]);

  const counts = overview?.counts;

  let liveDotClass = "bg-gray-400";
  if (connected) liveDotClass = "animate-pulse bg-green-500";
  else if (liveConfigured) liveDotClass = "bg-amber-500";

  return (
    <div className="mx-auto flex h-full min-h-0 w-full max-w-screen-2xl flex-col gap-4 p-4">
      <HeaderBreadcrumbAddon>
        <span className={headerCountClass}>
          {tr("table.count", dict, { count: (total ?? jobs.length).toLocaleString() })}
        </span>
      </HeaderBreadcrumbAddon>
      {/* header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-xl font-bold text-gray-900 dark:text-white">{tr("title", dict)}</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">{tr("subtitle", dict)}</p>
        </div>
        <div className="flex items-center gap-2">
          <span
            className="inline-flex items-center gap-1.5 rounded-lg bg-gray-100 px-2.5 py-1.5 text-xs font-medium text-gray-700 dark:bg-gray-700 dark:text-gray-300"
            title={liveConfigured ? undefined : tr("live.notConfigured", dict)}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${liveDotClass}`} />
            {connected ? tr("live.connected", dict) : tr("live.disconnected", dict)}
          </span>
          <button
            type="button"
            onClick={() => {
              setSelectedJobId(null);
              setRulesOpen((open) => !open);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
              rulesOpen
                ? "border-gray-900 bg-gray-900 text-white dark:border-white dark:bg-white dark:text-gray-900"
                : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700"
            }`}
          >
            <HiOutlineBell className="h-3.5 w-3.5" />
            {tr("notifications.button", dict)}
          </button>
          <button
            type="button"
            onClick={() => refresh()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700"
          >
            <HiOutlineRefresh className="h-3.5 w-3.5" />
            {tr("refresh", dict)}
          </button>
        </div>
      </div>

      {/* state summary tiles */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {JOB_STATES.map((state) => {
          const active = stateFilter === state;
          const count = counts?.[state];
          return (
            <button
              key={state}
              type="button"
              onClick={() => setStateFilter(active ? null : state)}
              className={`rounded-lg border bg-white p-3 text-left transition-colors dark:bg-gray-800 ${
                active
                  ? "border-gray-900 ring-2 ring-gray-900/10 dark:border-white dark:ring-white/10"
                  : "border-gray-200 hover:border-gray-400 dark:border-gray-700 dark:hover:border-gray-500"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-2xl font-bold tabular-nums text-gray-900 dark:text-white">
                  {count ?? (overviewLoading ? "…" : 0)}
                </span>
                <span className={`h-2 w-2 rounded-full ${JOB_STATE_DOT[state]}`} />
              </div>
              <div className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{tr(`states.${state}`, dict)}</div>
            </button>
          );
        })}
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-900/20 dark:text-red-300">
          {tr("loadError", dict)}
        </div>
      )}

      {/* table + detail */}
      <div
        className={`grid min-h-0 flex-1 grid-cols-1 gap-4 ${selectedJobId || rulesOpen ? "grid-rows-[minmax(20rem,1fr)_auto] xl:grid-cols-[minmax(0,1fr)_400px] xl:grid-rows-[minmax(0,1fr)]" : "grid-rows-[minmax(0,1fr)]"}`}
      >
        <div className="min-h-0">
          <BaseTable
            label={tr("table.title", dict)}
            columns={jobColumns({ jobTypes, lanes, nowMs, dict, onOpen: openJob })}
            rows={jobs}
            rowKey={(job) => job.id}
            dictionary={rootDict}
            loading={isLoading && jobs.length === 0}
            loadingMore={loadingMore}
            onEndReached={loadMore}
            emptyLabel={tr("table.empty", dict)}
            remote={{
              filters: {
                search: { correlation: searchInput },
                options: {
                  jobType: typeFilter ? [typeFilter] : [],
                  lane: laneFilter ? [laneFilter] : [],
                  state: stateFilter ? [stateFilter] : [],
                },
                dates: {},
              },
              onFiltersChange: ({ search: typed, options }) => {
                setSearchInput(typed.correlation ?? "");
                setTypeFilter(picked(typeFilter, options.jobType));
                setLaneFilter(picked(laneFilter, options.lane));
                setStateFilter((picked(stateFilter ?? "", options.state) || null) as JobState | null);
              },
            }}
            onRowClick={(job) => openJob(job.id)}
            rowClassName={(job) => (selectedJobId === job.id ? "!bg-gray-100 dark:!bg-gray-700/60" : undefined)}
            striped
            dense
          />
        </div>

        {selectedJobId && orgSlug && (
          <div className="min-h-0 overflow-y-auto">
            <JobDetailPanel
              orgSlug={orgSlug}
              jobId={selectedJobId}
              dict={dict}
              nowMs={nowMs}
              onClose={() => setSelectedJobId(null)}
              onSelectJob={openJob}
            />
          </div>
        )}
        {rulesOpen && orgSlug && (
          <div className="min-h-0 overflow-y-auto">
            <NotificationRulesPanel
              orgSlug={orgSlug}
              jobTypes={jobTypes}
              dict={dict}
              onClose={() => setRulesOpen(false)}
            />
          </div>
        )}
      </div>
    </div>
  );
}
