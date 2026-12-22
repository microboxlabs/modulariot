"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { TableFilters } from "@/features/common/components/base-table/visible-rows";
import { TREATMENT_PARAM } from "../model/treatment-state";
import { CONDITION_PARAM, parseConditions } from "../model/condition-filter";
import { LOCAL_PARAMS } from "../model/local-filters";
import {
  OPERATOR_PARAM,
  parseOperatorFilter,
  type OperatorFilter,
} from "../model/operator-filter";
import { storeOperatorFilter, useOperatorFilter } from "./use-operator-filter";

/**
 * The symptoms table's header filters and their URL parameters, by column
 * key. The server filters by those the filter bar had (the bar keeps those
 * without a column); the list filters by the others itself, over the rows it
 * loaded, until the server takes them (`LOCAL_PARAMS`).
 */
export const SEARCH_COLUMNS = {
  plate: "asset_id",
  trip: "trip_id",
  driver: LOCAL_PARAMS.driver,
  // Also in the filter bar, without a column: the list's filter panel has them.
  driver_rut: "driver_id",
  carrier: "carrier_id",
  origin: "origin",
  destination: "destination",
  // The plate-or-trip field's terms: the list's own.
  terms: LOCAL_PARAMS.terms,
} as const;
export const OPTION_COLUMNS = {
  symptom: "symptom_name",
  treatment: TREATMENT_PARAM,
  active_time: LOCAL_PARAMS.active,
  sla: LOCAL_PARAMS.sla,
  recurrence: LOCAL_PARAMS.recurrence,
} as const;

/**
 * The filters that have no column, as the filter bar has them: only a
 * filter panel shows them. The operator filter is always on (its default
 * keeps the operators' cases), so it is not one to count as filtering.
 */
export const BAR_ONLY_KEYS = [
  "driver_rut",
  "carrier",
  "origin",
  "destination",
  "terms",
  "operator",
  "condition",
] as const;

/** The filters without those that have no column: what a table shows. */
export function columnFilters(filters: TableFilters): TableFilters {
  const search = { ...filters.search };
  const options = { ...filters.options };
  for (const key of BAR_ONLY_KEYS) {
    delete search[key];
    delete options[key];
  }
  return { ...filters, search, options };
}
/** Written as `date_from` and `date_to`, as the filter bar did. */
export const DATE_COLUMNS = { created: "date" } as const;

/** How long typing in a search waits before asking the server. */
const SEARCH_DELAY_MS = 400;

/** The header filters the URL holds. */
export function filtersFromParams(
  params: URLSearchParams,
  operator?: OperatorFilter
): TableFilters {
  const search: Record<string, string> = {};
  for (const [column, param] of Object.entries(SEARCH_COLUMNS)) {
    search[column] = params.get(param) ?? "";
  }
  const options: Record<string, string[]> = {};
  for (const [column, param] of Object.entries(OPTION_COLUMNS)) {
    const value = params.get(param);
    options[column] = value ? [value] : [];
  }
  // The one filter with several values.
  options.condition = parseConditions(params.get(CONDITION_PARAM));
  // "all" is every case: nothing chosen.
  if (operator) options.operator = operator === "all" ? [] : [operator];
  const dates: TableFilters["dates"] = Object.fromEntries(
    Object.entries(DATE_COLUMNS).map(([column, param]) => {
      const from = params.get(`${param}_from`);
      const to = params.get(`${param}_to`);
      return [column, from && to ? { from, to } : null];
    })
  );
  return { search, options, dates };
}

/**
 * The server takes one value per filter: the one just ticked replaces the
 * one before.
 */
function chosen(next: readonly string[], before: readonly string[]): string {
  return next.find((value) => !before.includes(value)) ?? next[0] ?? "";
}

/**
 * `params` with the header filters written in. A filter `next` does not
 * have is left as it is: a table has no say over the filters it has no
 * column for.
 */
export function paramsWithFilters(
  params: URLSearchParams,
  next: TableFilters,
  before: TableFilters
): URLSearchParams {
  const out = new URLSearchParams(params);
  const put = (key: string, value: string) => {
    if (value) out.set(key, value);
    else out.delete(key);
  };
  for (const [column, param] of Object.entries(SEARCH_COLUMNS)) {
    if (!(column in next.search)) continue;
    // As typed: the server trims it, and the box keeps a space being typed.
    const text = next.search[column] ?? "";
    put(param, text.trim() ? text : "");
  }
  for (const [column, param] of Object.entries(OPTION_COLUMNS)) {
    if (!(column in next.options)) continue;
    put(
      param,
      chosen(next.options[column] ?? [], before.options[column] ?? [])
    );
  }
  if (next.options.condition) {
    put(CONDITION_PARAM, parseConditions(next.options.condition.join()).join());
  }
  // Taken out, it is every case: "all", or its default would come back.
  if (next.options.operator) {
    out.set(
      OPERATOR_PARAM,
      chosen(next.options.operator, before.options.operator ?? []) || "all"
    );
  }
  for (const [column, param] of Object.entries(DATE_COLUMNS)) {
    if (!(column in next.dates)) continue;
    const range = next.dates[column];
    put(`${param}_from`, range?.from ?? "");
    put(`${param}_to`, range?.to ?? "");
  }
  return out;
}

/** Whether `next` changes a menu or a date, not only what is typed. */
function choicesChanged(next: TableFilters, before: TableFilters): boolean {
  return (
    Object.entries(next.options).some(
      ([key, values]) => values.join() !== (before.options[key] ?? []).join()
    ) ||
    Object.entries(next.dates).some(
      ([key, range]) =>
        range?.from !== before.dates[key]?.from ||
        range?.to !== before.dates[key]?.to
    )
  );
}

/**
 * The symptoms table's filters, kept in the URL as the filter bar kept them,
 * so links, the bar's other filters and the cards share them. A choice shows
 * at once, before the URL has it; what is typed in a search too, and reaches
 * the URL after a pause.
 *
 * Written with `history.pushState`, not `router.push`: the router would
 * navigate, asking the server for the page again (and its access check) on
 * every click, while nothing on the server reads these parameters. Next.js
 * keeps `useSearchParams` in step with the native call.
 */
export function useSymptomTableFilters(): {
  filters: TableFilters;
  onFiltersChange: (next: TableFilters) => void;
} {
  const searchParams = useSearchParams();
  const query = searchParams.toString();
  const operator = useOperatorFilter();
  const saved = useMemo(
    () => filtersFromParams(new URLSearchParams(query), operator),
    [query, operator]
  );

  // Typed, not yet in the URL. A URL that changes drops it: the search
  // reached it, or something else changed the filters.
  const [typed, setTyped] = useState<{
    query: string;
    search: Record<string, string>;
  } | null>(null);
  if (typed && typed.query !== query) setTyped(null);

  // Chosen, not yet in the URL: as the URL will have it, so the buttons and
  // menus turn at the click. The URL taking it, or any other change, drops it.
  const [pending, setPending] = useState<{
    query: string;
    filters: TableFilters;
  } | null>(null);
  if (pending && pending.query !== query) setPending(null);

  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), [query]);

  const shown = pending?.filters ?? saved;
  const filters = typed
    ? { ...shown, search: { ...shown.search, ...typed.search } }
    : shown;

  /** The URL parameters with `next` in, or null when they are as they are. */
  const paramsFor = (next: TableFilters) => {
    const params = paramsWithFilters(new URLSearchParams(query), next, shown);
    return params.toString() === query ? null : params;
  };
  const write = (params: URLSearchParams, replace: boolean) => {
    const text = params.toString();
    // The browser's own path, with the app's base (`/app`): the router's
    // `usePathname` leaves it out, and a URL without it is no page of ours.
    const path = globalThis.location.pathname;
    const url = text ? `${path}?${text}` : path;
    if (replace) globalThis.history.replaceState(null, "", url);
    else globalThis.history.pushState(null, "", url);
  };

  const onFiltersChange = (changed: TableFilters) => {
    clearTimeout(timer.current);
    // A table hands over its columns' searches only: the text being typed in
    // the panel's others stays.
    const next: TableFilters = {
      ...changed,
      search: { ...filters.search, ...changed.search },
    };
    // The operator choice is kept for the next visit, as the bar keeps it.
    const before = shown.options.operator ?? [];
    const operatorPicked = next.options.operator;
    if (operatorPicked && operatorPicked.join() !== before.join()) {
      storeOperatorFilter(
        parseOperatorFilter(chosen(operatorPicked, before)) ?? "all"
      );
    }
    // Only typing waits: a menu, a date or clearing them all applies at once.
    if (choicesChanged(next, filters)) {
      setTyped(null);
      const params = paramsFor(next);
      if (!params) return;
      // The page first, then the URL.
      const nextOperator =
        parseOperatorFilter(params.get(OPERATOR_PARAM)) ?? operator;
      setPending({ query, filters: filtersFromParams(params, nextOperator) });
      write(params, false);
      return;
    }
    setTyped({ query, search: { ...next.search } });
    const href = globalThis.location.href;
    timer.current = setTimeout(() => {
      if (globalThis.location.href !== href) return;
      const params = paramsFor(next);
      if (params) write(params, true);
    }, SEARCH_DELAY_MS);
  };

  return { filters, onFiltersChange };
}
