"use client";

import { useMemo, useState, type ReactNode } from "react";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import type { BaseTableColumn } from "./base-table";
import ColumnFiltersCard from "./column-filters-card";
import {
  NO_TABLE_FILTERS,
  visibleRows,
  type TableFilters,
  type TableSort,
} from "./visible-rows";

/**
 * The filters and the order of a catalog that shows its rows as a table or as
 * cards: kept in the page's component, so both views share them. Give
 * `controlled` to the table and the same state to `FilteredCards`.
 */
export function useColumnFilterState() {
  const [filters, setFilters] = useState<TableFilters>(NO_TABLE_FILTERS);
  const [sort, setSort] = useState<TableSort | null>(null);
  return useMemo(
    () => ({
      filters,
      onFiltersChange: setFilters,
      sort,
      onSortChange: setSort,
    }),
    [filters, sort]
  );
}

/**
 * A catalog's cards under a card with the table's own filters (the same
 * capsules, over the same columns), as the dashboards' cards view has. Only
 * the rows that pass the filters are drawn, in the chosen order.
 */
export default function FilteredCards<T>({
  label,
  columns,
  rows,
  dictionary,
  state,
  noMatches,
  children,
}: Readonly<{
  /** The filters card's name for screen readers. */
  label: string;
  columns: readonly BaseTableColumn<T>[];
  rows: readonly T[];
  /** The whole dictionary, for the filters' own words. */
  dictionary: I18nRecord;
  state: ReturnType<typeof useColumnFilterState>;
  /** Shown when the filters leave no row. */
  noMatches: ReactNode;
  /** The cards, for the rows that pass. */
  children: (rows: readonly T[]) => ReactNode;
}>) {
  const shown = visibleRows(rows, columns, state.filters, state.sort);
  return (
    <div className="flex flex-col gap-4">
      <ColumnFiltersCard
        label={label}
        columns={columns}
        rows={rows}
        dictionary={dictionary}
        {...state}
      />
      {shown.length === 0 ? noMatches : children(shown)}
    </div>
  );
}
