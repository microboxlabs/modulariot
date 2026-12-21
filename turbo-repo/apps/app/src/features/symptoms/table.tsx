"use client";

import { useEffect, useMemo, useRef } from "react";
import { twMerge } from "tailwind-merge";
import { I18nRecord } from "@/features/i18n/i18n.service.types";
import UserStateCounter from "./components/user-counter";
import { useSearchParams, useRouter } from "next/navigation";
import { tr, trDynamic } from "../i18n/tr.service";
import {
  isFiltering,
  type TableFilters,
} from "@/features/common/components/base-table/visible-rows";
import SymptomsListTable from "./components/symptoms-list-table";
import SymptomsCardList from "./components/symptoms-card-list";
import SymptomsFilterPanel from "./components/symptoms-filter-panel";
import {
  useSymptomNames,
  usePublishSymptomNames,
  useSymptomTableQuery,
  type SymptomTableQuery,
} from "./hooks/use-symptom-names";
import {
  isHistoryQuery,
  SYMPTOM_PAGE_SIZE,
  useConditionLists,
} from "./hooks/use-symptom-list";
import {
  columnFilters,
  useSymptomTableFilters,
} from "./hooks/use-symptom-table-filters";
import { hasLocalFilters, locallyFiltered } from "./model/local-filters";
import {
  CONDITION_PARAM,
  conditionRequests,
  matchesCondition,
  parseConditions,
} from "./model/condition-filter";
import type { SymptomsView } from "./model/symptoms-version";
import { HeaderBreadcrumbAddon } from "@/features/layout/components/unified-header/header-page-actions-context";
import { slaBadge } from "./components/table-item";
import { byCondition } from "./model/symptom-order";
import { FleetTripCount } from "./cards";
import ConditionPills from "./components/condition-pills";
import { useSymptomCounts } from "@/features/common/providers/client-api.provider";

/** Why the list has no cases: what the filters explain, or a quiet fleet. */
function emptyLabelOf(
  query: SymptomTableQuery,
  filters: TableFilters,
  dict: I18nRecord
): string {
  // Without dates the list has open cases only, and a treated case is closed.
  if (query.treatment === "treated" && !query.date_range.from) {
    return tr("symptoms.treated_needs_dates", dict);
  }
  // The operator filter always has a choice, so it explains nothing.
  const options = { ...filters.options, operator: [] };
  if (isFiltering({ ...filters, options })) {
    return tr("common.table.noMatches", dict);
  }
  return `${tr("symptoms.no_active_conditions", dict)}. ${tr("symptoms.normal_operation", dict)}`;
}

/**
 * "En vivo": red while the list is live; grey with dates chosen, and then a
 * button back to the live list.
 */
function LiveButton({
  dict,
  historic,
  onLive,
}: Readonly<{ dict: I18nRecord; historic: boolean; onLive: () => void }>) {
  return (
    <button
      type="button"
      onClick={onLive}
      disabled={!historic}
      title={historic ? tr("symptoms.live", dict) : undefined}
      className={twMerge(
        "flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-sm font-light",
        historic
          ? "text-gray-500 hover:bg-gray-200 dark:text-gray-400 dark:hover:bg-gray-700"
          : "text-red-500"
      )}
    >
      <span
        aria-hidden
        className={twMerge(
          "h-2.5 w-2.5 rounded-full",
          historic ? "bg-gray-500" : "animate-pulse bg-red-500"
        )}
      />
      {tr("symptoms.live", dict)}
    </button>
  );
}

/** The vehicles on a trip in the whole fleet, whatever the filters select. */
function FleetOnTrip({ dict }: Readonly<{ dict: I18nRecord }>) {
  const { counts, error } = useSymptomCounts({ operator: "all" }, true);
  return (
    <FleetTripCount
      count={counts?.vehiclesOnTrip}
      unavailable={!!error}
      dict={dict}
    />
  );
}

/**
 * The symptoms list, as cards (their filters in a panel on top, the most
 * pressing first) or as the table (`SYMPTOMS_PAST_LIST`): the page's heading
 * over it, the filters in its headers and, for those a column does not have,
 * in the filter bar over the page. Both load more as they scroll.
 */
export default function SymptomsTable({
  dict,
  view,
}: Readonly<{
  dict: I18nRecord;
  /** The deployment's view: the table or the cards. */
  view: SymptomsView;
}>) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const query = useSymptomTableQuery(1, SYMPTOM_PAGE_SIZE);
  const conditions = searchParams.get(CONDITION_PARAM);
  const requests = useMemo(
    () => conditionRequests(parseConditions(conditions)),
    [conditions]
  );
  const list = useConditionLists(query, requests);
  // Each condition's cases, for its pill: they follow the other filters.
  const { counts } = useSymptomCounts(query);
  const { filters, onFiltersChange } = useSymptomTableFilters();

  // The symptom filter's names: the list's, whatever symptom is chosen.
  usePublishSymptomNames(query);
  const symptomNames = useSymptomNames();

  // The filters the server does not take yet, over the rows loaded. While
  // they hide every row, the list goes on to the next page by itself.
  const historyQuery = isHistoryQuery(query);
  const local =
    hasLocalFilters(searchParams) ||
    requests.keep !== null ||
    (historyQuery && !requests.held);

  const rows = useMemo(() => {
    const matching = list.rows.filter((row) => matchesCondition(row, requests));
    const ofCondition = view === "cards" ? byCondition(matching) : matching;
    return locallyFiltered(
      ofCondition,
      searchParams,
      (row) => slaBadge(row, dict)?.color
    );
  }, [list.rows, requests, searchParams, dict, view]);
  const countRows = local || historyQuery;
  const showTotal = !countRows || !list.hasMore;
  const total = countRows ? rows.length : list.total;
  const searchingOn = !list.error && local && rows.length === 0 && list.hasMore;
  const { loadMore, loadingMore } = list;
  useEffect(() => {
    if (searchingOn && !loadingMore) loadMore();
  }, [searchingOn, loadingMore, loadMore]);
  const loading = list.loading || searchingOn;

  const date_from = searchParams.get("date_from");
  const date_to = searchParams.get("date_to");
  const historic = Boolean(date_from && date_to);

  const emptyLabel = emptyLabelOf(query, filters, dict);

  // The table fills what the filters leave of the screen, so the page's
  // title scrolls away and then the table, in its own box, takes over: its
  // header and its sideways scroll are the box's, in every browser.
  const page = useRef<HTMLDivElement>(null);
  const stuck = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const top = stuck.current;
    const body = page.current;
    if (!top || !body) return;
    let scroller: HTMLElement | null = body.parentElement;
    while (
      scroller &&
      !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)
    ) {
      scroller = scroller.parentElement;
    }
    const measure = () => {
      const sticky = getComputedStyle(top).position === "sticky";
      body.style.setProperty(
        "--table-sticky-top",
        `${sticky ? top.offsetHeight : 0}px`
      );
      if (scroller) {
        body.style.setProperty("--page-h", `${scroller.clientHeight}px`);
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(top);
    if (scroller) observer.observe(scroller);
    return () => observer.disconnect();
  }, []);

  return (
    // The cards scroll with the page, their filters stuck to its top.
    <div ref={page} className="flex w-full flex-col gap-2 px-5 pb-4">
      {/* Live or not, in the main header beside the page's name. */}
      <HeaderBreadcrumbAddon>
        <div className="flex items-center gap-2">
          <LiveButton
            dict={dict}
            historic={historic}
            onLive={() => {
              // Back to the live list: the dates go.
              const params = new URLSearchParams(searchParams.toString());
              params.delete("date_from");
              params.delete("date_to");
              router.push(`?${params.toString()}`);
            }}
          />
          {showTotal && !list.loading && !list.error && (
            <span className="flex shrink-0 items-center rounded-md bg-gray-100 px-2 py-0.5 text-xs font-semibold text-gray-800 dark:bg-gray-700 dark:text-gray-100">
              {trDynamic(
                historic
                  ? "symptoms.list.total_count"
                  : "symptoms.list.active_count",
                dict,
                { count: String(total) }
              )}
            </span>
          )}
          <FleetOnTrip dict={dict} />
        </div>
      </HeaderBreadcrumbAddon>
      {/* Who of the operators is in, and who is treating a case. */}
      <div className="flex justify-end">
        <UserStateCounter dict={dict} />
      </div>
      {/* Over the cases as they scroll by, the page's colour around it. Not
          on a phone, where it would cover half the screen. */}
      <div
        ref={stuck}
        className="z-20 -mx-1 flex flex-col gap-2 bg-white px-1 py-2 dark:bg-gray-900 md:sticky md:top-0"
      >
        <SymptomsFilterPanel
          dict={dict}
          onlyWithoutColumn={view === "table"}
          rows={rows}
          filters={filters}
          onFiltersChange={onFiltersChange}
          symptomNames={symptomNames}
          query={query}
          conditions={
            <ConditionPills
              withAll={false}
              dict={dict}
              selected={filters.options.condition ?? []}
              counts={{
                "4": counts?.conditions.codeBlack,
                "3": counts?.conditions.critic,
                "2": counts?.conditions.compromised,
                "1": counts?.conditions.observation,
                "9": counts?.ignored,
              }}
              onChange={(condition) =>
                onFiltersChange({
                  ...filters,
                  options: { ...filters.options, condition },
                })
              }
            />
          }
        />
      </div>
      {view === "table" ? (
        // Under the filters, to the bottom of the screen: the table scrolls in
        // its box, both ways, and loads more as it does.
        <div
          className="min-h-80"
          style={{
            height:
              "calc(var(--page-h, 100vh) - var(--table-sticky-top, 0px) - 1.5rem)",
          }}
        >
          <SymptomsListTable
            dict={dict}
            rows={rows}
            loading={loading}
            loadingMore={list.loadingMore}
            error={list.error?.message}
            onEndReached={list.loadMore}
            filters={columnFilters(filters)}
            onFiltersChange={onFiltersChange}
            symptomNames={symptomNames}
            icuCode={query.icu_code}
            emptyLabel={emptyLabel}
          />
        </div>
      ) : (
        <SymptomsCardList
          dict={dict}
          rows={rows}
          loading={loading}
          loadingMore={list.loadingMore}
          error={list.error?.message}
          onEndReached={list.loadMore}
          emptyLabel={emptyLabel}
        />
      )}
    </div>
  );
}
