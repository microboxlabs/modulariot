"use client";

import { useParams } from "next/navigation";
import { twMerge } from "tailwind-merge";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { ColumnHeader, type BaseTableColumn } from "./base-table";
import type { TableFilters, TableSort } from "./visible-rows";

/** How wide each kind of filter is in the card; a search takes what is left. */
const FILTER_WIDTH = {
  search: "min-w-48 flex-1",
  options: "w-full sm:w-44",
  date: "w-full sm:w-52",
} as const;

/**
 * A table's filters as a card above its cards, as the dashboards' cards view
 * has: the same capsules the table's header has, over the same columns, so the
 * filters stay where the person looks for them when the view changes. The page
 * keeps the filters and the order, and gives them to the table as `controlled`
 * too, so both views share them.
 */
export default function ColumnFiltersCard<T>({
  label,
  columns,
  rows,
  dictionary,
  filters,
  onFiltersChange,
  sort,
  onSortChange,
}: Readonly<{
  /** The card's name for screen readers. */
  label: string;
  columns: readonly BaseTableColumn<T>[];
  /** Every row, whatever the filters: an "options" filter offers its values. */
  rows: readonly T[];
  /** The whole dictionary, for the filters' own words. */
  dictionary: I18nRecord;
  filters: TableFilters;
  onFiltersChange: (next: TableFilters) => void;
  sort: TableSort | null;
  onSortChange: (next: TableSort | null) => void;
}>) {
  const lang = useParams<{ lang?: string }>()?.lang;
  const filtering = columns.filter((column) => column.filter);
  return (
    <div
      role="search"
      aria-label={label}
      // The list header's spacing: 40px tall around 28px pills, 12px in from
      // the sides and between controls.
      className="flex min-h-10 flex-wrap items-center gap-3 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm dark:border-gray-700 dark:bg-gray-800"
    >
      {filtering.map((column, index) => (
        <div
          key={column.key}
          className={twMerge(
            "flex",
            column.filter && FILTER_WIDTH[column.filter]
          )}
        >
          <div className="min-w-0 flex-1">
            <ColumnHeader
              column={column}
              rows={rows}
              dictionary={dictionary}
              lang={lang}
              filters={filters}
              onFiltersChange={onFiltersChange}
              sort={sort}
              onSortChange={onSortChange}
              sortable
              isLast={index === filtering.length - 1}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
