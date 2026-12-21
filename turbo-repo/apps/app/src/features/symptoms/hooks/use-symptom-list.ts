"use client";

import { useCallback, useEffect, useMemo } from "react";
import useSWRInfinite from "swr/infinite";
import fetcher from "@/features/common/providers/fetcher";
import type { FetcherError } from "@/features/common/providers/fetcher.types";
import type { SymptomTableResponse } from "../types/symptoms";
import type { TableItemType } from "../components/table-item.type";
import { OPERATOR_PARAM } from "../model/operator-filter";
import { TREATMENT_PARAM } from "../model/treatment-state";
import { SYMPTOMS_CHANGED_EVENT } from "../control-tower/control-tower-api";
import { HELD_CODE, type ConditionRequests } from "../model/condition-filter";
import type { SymptomTableQuery } from "./use-symptom-names";

/** Rows asked for at a time, as the list scrolls. */
export const SYMPTOM_PAGE_SIZE = 30;

/** How often the loaded pages refresh. */
const REFRESH_MS = 30_000;

/** The list's filters, without the page. */
export type SymptomListQuery = Omit<SymptomTableQuery, "page" | "pageSize">;

export function isHistoryQuery(query: SymptomListQuery): boolean {
  return Boolean(
    query.date_range.from || query.date_range.to || query.trip_id.trim()
  );
}

/** The request for one page of the symptoms list. */
export function symptomListKey(
  query: SymptomListQuery,
  page: number,
  size: number = SYMPTOM_PAGE_SIZE
): string {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(size),
  });
  const set = (key: string, value: string | undefined) => {
    if (value) params.set(key, value);
  };
  set("trip_id", query.trip_id);
  set("icu_code", query.icu_code);
  set("asset_id", query.asset_id);
  set("driver_id", query.driver_id);
  set("carrier_id", query.carrier_id);
  set("origin", query.origin);
  set("destination", query.destination);
  set("symptom_name", query.symptom_name);
  set("from", query.date_range.from);
  set("to", query.date_range.to);
  set(OPERATOR_PARAM, query.operator);
  set(TREATMENT_PARAM, query.treatment);
  return `/app/api/symptoms/table?${params}`;
}

/**
 * The symptoms list, a page at a time: `loadMore` asks for the next page as
 * the list scrolls. Every loaded page refreshes every 30 seconds, and when a
 * case changes on this tab (`revalidateCase`). Other filters start over from
 * the first page. Nothing is asked for without `enabled`.
 */
export function useSymptomList(query: SymptomListQuery, enabled = true) {
  const { data, error, isLoading, isValidating, size, setSize, mutate } =
    useSWRInfinite<SymptomTableResponse, FetcherError>(
      (index, previous: SymptomTableResponse | null) =>
        !enabled || (previous && previous.data.length < SYMPTOM_PAGE_SIZE)
          ? null
          : symptomListKey(query, index + 1),
      fetcher,
      {
        revalidateOnFocus: true,
        revalidateOnReconnect: true,
        // The timer below keeps it fresh: the next page alone, when scrolling.
        revalidateFirstPage: false,
      }
    );

  const historic = isHistoryQuery(query);
  // A case change refreshes every loaded page, including history.
  useEffect(() => {
    if (!enabled) return;
    const refresh = () => void mutate();
    const timer = historic
      ? undefined
      : setInterval(() => {
          if (!document.hidden) refresh();
        }, REFRESH_MS);
    globalThis.addEventListener(SYMPTOMS_CHANGED_EVENT, refresh);
    return () => {
      clearInterval(timer);
      globalThis.removeEventListener(SYMPTOMS_CHANGED_EVENT, refresh);
    };
  }, [mutate, enabled, historic]);

  // A case can move to another page between two requests: shown once.
  const rows = useMemo(() => {
    const seen = new Set<string>();
    const all: TableItemType[] = [];
    for (const page of data ?? []) {
      for (const row of page.data ?? []) {
        if (seen.has(row.id)) continue;
        seen.add(row.id);
        all.push(row);
      }
    }
    return all;
  }, [data]);

  const total = data?.[0]?.pagination.total_rows ?? 0;
  const last = data?.at(-1);
  const loadingMore =
    isValidating &&
    !isLoading &&
    size > 0 &&
    data !== undefined &&
    data[size - 1] === undefined;
  const hasMore =
    last !== undefined &&
    last.data.length >= SYMPTOM_PAGE_SIZE &&
    rows.length < total;

  const loadMore = useCallback(() => {
    if (hasMore && !loadingMore && !error) void setSize(size + 1);
  }, [hasMore, loadingMore, error, setSize, size]);

  return {
    rows,
    total,
    loading: isLoading,
    loadingMore,
    hasMore,
    error,
    loadMore,
  };
}

/**
 * The list for the chosen conditions. The server lists the cases on hold
 * apart from the rest, so with both there are two lists: the levels', then
 * the ones on hold.
 */
export function useConditionLists(
  query: SymptomListQuery,
  { levels, held }: ConditionRequests
) {
  const main = useSymptomList(
    { ...query, icu_code: levels ?? "" },
    levels !== null
  );
  const onHold = useSymptomList({ ...query, icu_code: HELD_CODE }, held);
  const rows = useMemo(() => {
    if (onHold.rows.length === 0) return main.rows;
    // With dates, the list of every case has those on hold too.
    const seen = new Set(main.rows.map((row) => row.id));
    return [...main.rows, ...onHold.rows.filter((row) => !seen.has(row.id))];
  }, [main.rows, onHold.rows]);
  return {
    rows,
    total: main.total + onHold.total,
    loading: main.loading || onHold.loading,
    loadingMore: main.loadingMore || onHold.loadingMore,
    hasMore: main.hasMore || onHold.hasMore,
    error: main.error ?? onHold.error,
    loadMore: main.hasMore ? main.loadMore : onHold.loadMore,
  };
}
