"use client";

import { headerCountClass } from "@/features/layout/components/unified-header/header-count";
import { Button } from "flowbite-react";
import { FilterSearchField } from "@/features/credentials/components/filter-search-field";
import { SelectFilterBadge } from "@/features/dashboard/components/dashboard-filters-card/select-filter-badge";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import {
  HeaderBreadcrumbAddon,
  useHasHeaderBreadcrumbAddon,
} from "@/features/layout/components/unified-header/header-page-actions-context";
import { selectFilter } from "../platform/usage-tenants-toolbar";
import {
  NO_MEMBER_FILTERS,
  isFilteringMembers,
  type MemberFilters,
} from "./team-filters";

export interface FilterOption {
  value: string;
  label: string;
}

/** The options of each member filter. A filter without options is hidden. */
export interface MemberFilterOptions {
  baseRoles: readonly FilterOption[];
  roles: readonly FilterOption[];
  statuses: readonly FilterOption[];
  sources: readonly FilterOption[];
  teams: readonly FilterOption[];
}

type ListKey = Exclude<keyof MemberFilters, "query">;

const LIST_KEYS: readonly ListKey[] = ["statuses", "sources", "teams"];

/**
 * Status and source come from the members themselves: with one value they
 * would not narrow anything, so they need two to show.
 */
const MIN_OPTIONS: Partial<Record<ListKey, number>> = {
  statuses: 2,
  sources: 2,
  teams: 1,
};

const LABEL_KEYS: Partial<Record<ListKey, string>> = {
  statuses: "filterStatus",
  sources: "filterSource",
  teams: "filterTeam",
};

/**
 * "{shown} of {total}". Inside the unified header it sits right after the
 * breadcrumb as a small pill; standalone it stays at the end of the filter strip.
 */
export function ShownCount({
  shown,
  total,
  d,
}: Readonly<{ shown: number; total: number; d: I18nRecord }>) {
  const inHeader = useHasHeaderBreadcrumbAddon();
  const text = tr("shownOfTotal", d, {
    shown: String(shown),
    total: String(total),
  });
  if (inHeader) {
    return (
      <HeaderBreadcrumbAddon>
        <span className={headerCountClass} aria-live="polite">
          {text}
        </span>
      </HeaderBreadcrumbAddon>
    );
  }
  return (
    <span
      className="ml-auto text-xs text-gray-500 dark:text-gray-400"
      aria-live="polite"
    >
      {text}
    </span>
  );
}

/** The Roles tab's search over its permissions grid, with the count. */
export function TeamSearchToolbar({
  id,
  query,
  onQuery,
  placeholder,
  shown,
  total,
  d,
}: Readonly<{
  id: string;
  query: string;
  onQuery: (query: string) => void;
  placeholder: string;
  shown: number;
  total: number;
  d: I18nRecord;
}>) {
  return (
    <>
      <FilterSearchField
        id={id}
        value={query}
        placeholder={placeholder}
        clearLabel={tr("clearSearch", d)}
        onChange={onQuery}
      />
      <ShownCount shown={shown} total={total} d={d} />
    </>
  );
}

/** The Members filters with something to pick, which the bar shows. */
function offeredKeys(options: MemberFilterOptions): ListKey[] {
  return LIST_KEYS.filter(
    (key) => options[key].length >= (MIN_OPTIONS[key] ?? 1)
  );
}

/** Whether the bar has any filter: with none, the page leaves it out. */
export function hasMemberBar(options: MemberFilterOptions): boolean {
  return offeredKeys(options).length > 0;
}

/**
 * The Members tab filter strip: a multi-select badge per filter that has no
 * column (the table's headers search and filter the rest), the shown count
 * and a clear action.
 */
export function TeamMembersToolbar({
  filters,
  onFiltersChange,
  options,
  shown,
  total,
  d,
  rootDict,
}: Readonly<{
  filters: MemberFilters;
  onFiltersChange: (filters: MemberFilters) => void;
  options: MemberFilterOptions;
  shown: number;
  total: number;
  d: I18nRecord;
  rootDict: I18nRecord;
}>) {
  const set = (key: ListKey, values: string[]) =>
    onFiltersChange({ ...filters, [key]: values });
  return (
    <>
      {offeredKeys(options).map((key) => (
        <SelectFilterBadge
          key={key}
          filter={selectFilter(
            key,
            trDynamic(LABEL_KEYS[key] ?? "", d),
            options[key]
          )}
          values={[...filters[key]]}
          onApply={(values) => set(key, values)}
          onClear={() => set(key, [])}
          dictionary={rootDict}
        />
      ))}
      {isFilteringMembers(filters) && (
        <Button
          size="xs"
          color="light"
          onClick={() => onFiltersChange(NO_MEMBER_FILTERS)}
        >
          {tr("clearFilters", d)}
        </Button>
      )}
      <ShownCount shown={shown} total={total} d={d} />
    </>
  );
}
