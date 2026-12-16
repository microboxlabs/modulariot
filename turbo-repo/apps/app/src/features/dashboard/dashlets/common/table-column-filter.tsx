"use client";

/**
 * The data table's column filters, drawn with the base table's own headers:
 * a search capsule for text, a menu with a chevron for lists and yes/no, the
 * dashboards' date range picker for dates, and a menu for numbers. They filter
 * as the table widget always has, by the column's data type, so the widget
 * keeps the filters (`useColumnFilters`) and filters its rows; these only edit
 * them.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useParams } from "next/navigation";
import { HiX } from "react-icons/hi";
import {
  DateFilter,
  NumberFilter,
  OptionsFilter,
  SearchFilter,
  type NumberCondition,
} from "@/features/common/components/base-table/header-filters";
import type { DateRange } from "@/features/common/components/base-table/date-range";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import type { ColumnFilter } from "./column-filter-types";
import { formatFilterValue } from "./column-filter-toolbar";
import type { DataType } from "./column-types";

/** How long typing waits before it filters, as before. */
const TYPING_DELAY = 300;

/** The bounds of a "between" without one side: what JSON can keep. */
const NO_LOWER = -Number.MAX_VALUE;
const NO_UPPER = Number.MAX_VALUE;

type OnFilterChange = (columnKey: string, filter: ColumnFilter | null) => void;

/** A number filter as its menu shows it. */
function numberCondition(
  filter: ColumnFilter | undefined
): NumberCondition | null {
  if (filter?.dataType !== "number") return null;
  if (filter.operator === "between" && Array.isArray(filter.value)) {
    const [low, high] = filter.value as [number, number];
    return {
      operator: "between",
      first: low === NO_LOWER ? "" : String(low),
      second: high === NO_UPPER ? "" : String(high),
    };
  }
  if (
    filter.operator === "equals" ||
    filter.operator === "gt" ||
    filter.operator === "lt"
  ) {
    return {
      operator: filter.operator,
      first: String(filter.value),
      second: "",
    };
  }
  return null;
}

/** The menu's condition as the widget's filter, or none without a number. */
export function numberFilter(
  columnKey: string,
  condition: NumberCondition | null
): ColumnFilter | null {
  if (!condition) return null;
  const { operator, first, second } = condition;
  if (operator !== "between") {
    const value = Number.parseFloat(first);
    return Number.isNaN(value)
      ? null
      : { columnKey, dataType: "number", operator, value };
  }
  const low = Number.parseFloat(first);
  const high = Number.parseFloat(second);
  if (Number.isNaN(low) && Number.isNaN(high)) return null;
  return {
    columnKey,
    dataType: "number",
    operator: "between",
    value: [
      Number.isNaN(low) ? NO_LOWER : low,
      Number.isNaN(high) ? NO_UPPER : high,
    ],
  };
}

/**
 * A date filter's days as the picker's range: the widget keeps whole days
 * ("YYYY-MM-DD"), the picker a time too.
 */
function dateRange(filter: ColumnFilter | undefined): DateRange | null {
  if (filter?.operator !== "dateRange" || !Array.isArray(filter.value)) {
    return null;
  }
  const [from, to] = filter.value as [string, string];
  if (!from && !to) return null;
  return {
    from: `${from || to} 00:00:00`,
    to: `${to || from} 23:59:59`,
  };
}

/** The picker's range as the widget's filter, by day, as it has always been. */
export function dateFilter(
  columnKey: string,
  range: DateRange | null
): ColumnFilter | null {
  if (!range) return null;
  return {
    columnKey,
    dataType: "date",
    operator: "dateRange",
    value: [range.from.slice(0, 10), range.to.slice(0, 10)],
  };
}

/** The values a list filter has chosen. */
function chosen(filter: ColumnFilter | undefined): string[] {
  return filter?.operator === "in" && Array.isArray(filter.value)
    ? (filter.value as string[])
    : [];
}

/** A text column's search, typed in its header; it filters after a pause. */
function TextSearch({
  columnKey,
  label,
  currentFilter,
  onFilterChange,
  dictionary,
  leading,
}: Readonly<{
  columnKey: string;
  label: string;
  currentFilter: ColumnFilter | undefined;
  onFilterChange: OnFilterChange;
  dictionary: I18nRecord;
  leading?: ReactNode;
}>) {
  const applied =
    typeof currentFilter?.value === "string" ? currentFilter.value : "";
  const [text, setText] = useState(applied);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // Dropped elsewhere, such as from its chip: the field empties too.
  useEffect(() => {
    if (!currentFilter) setText("");
  }, [currentFilter]);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <SearchFilter
      placeholder={label}
      labels={{
        search: tr("common.table.search", dictionary, {
          column: label.toLowerCase(),
        }),
        clear: tr("common.table.clearSearch", dictionary),
      }}
      value={text}
      leading={leading}
      onChange={(value) => {
        setText(value);
        clearTimeout(timer.current);
        timer.current = setTimeout(
          () =>
            onFilterChange(
              columnKey,
              value.trim() === ""
                ? null
                : { columnKey, dataType: "text", operator: "contains", value }
            ),
          TYPING_DELAY
        );
      }}
    />
  );
}

export interface TableColumnFilterProps {
  readonly columnKey: string;
  /** The column's name, as the capsule reads. */
  readonly label: string;
  readonly dataType: DataType;
  readonly currentFilter: ColumnFilter | undefined;
  /** The values the column has, for the lists to choose from. */
  readonly enumValues: readonly string[];
  readonly onFilterChange: OnFilterChange;
  readonly dictionary: I18nRecord;
  /** The sort arrow, inside the capsule on its left. */
  readonly leading?: ReactNode;
  /** The side of the capsule the menu lines up with. */
  readonly align?: "left" | "right";
}

/** The column's header: the base table's capsule for its data type. */
export function TableColumnFilter({
  columnKey,
  label,
  dataType,
  currentFilter,
  enumValues,
  onFilterChange,
  dictionary,
  leading,
  align = "left",
}: TableColumnFilterProps) {
  const lang = useParams<{ lang?: string }>()?.lang;
  const t = (key: string) => tr(`dashboard.settings.${key}`, dictionary);
  const name = { column: label.toLowerCase() };
  const labels = {
    filter: tr("common.table.filter", dictionary, name),
    clear: tr("common.table.clearFilter", dictionary),
    noOptions: t("columnFilterNoValues"),
  };

  if (dataType === "number") {
    return (
      <NumberFilter
        label={label}
        labels={{
          ...labels,
          operator: t("columnFilterOperator"),
          equals: t("columnFilterEquals"),
          greaterThan: t("columnFilterGreaterThan"),
          lessThan: t("columnFilterLessThan"),
          between: t("columnFilterBetween"),
          value: t("columnFilterValue"),
          min: t("columnFilterMin"),
          max: t("columnFilterMax"),
        }}
        condition={numberCondition(currentFilter)}
        summary={
          currentFilter
            ? formatFilterValue(currentFilter, dictionary)
            : undefined
        }
        onChange={(condition) =>
          onFilterChange(columnKey, numberFilter(columnKey, condition))
        }
        leading={leading}
        align={align}
      />
    );
  }

  if (dataType === "date") {
    return (
      <DateFilter
        label={label}
        labels={labels}
        dictionary={dictionary}
        lang={lang}
        range={dateRange(currentFilter)}
        onChange={(range) =>
          onFilterChange(columnKey, dateFilter(columnKey, range))
        }
        leading={leading}
      />
    );
  }

  if (dataType === "boolean") {
    const value = currentFilter?.value;
    const selected = typeof value === "boolean" ? [String(value)] : [];
    return (
      <OptionsFilter
        label={label}
        labels={labels}
        options={["true", "false"]}
        optionLabel={(option) =>
          option === "true" ? t("columnFilterYes") : t("columnFilterNo")
        }
        selected={selected}
        // One answer at a time: choosing the other one swaps them.
        onChange={(next) => {
          const added = next.find((option) => !selected.includes(option));
          onFilterChange(
            columnKey,
            added === undefined
              ? null
              : {
                  columnKey,
                  dataType: "boolean",
                  operator: "is",
                  value: added === "true",
                }
          );
        }}
        leading={leading}
        align={align}
      />
    );
  }

  // Lists, and text columns with few values, as the widget has always done,
  // unless the text column is already searching by what was typed.
  const asList =
    dataType === "enum" ||
    (enumValues.length > 0 &&
      (!currentFilter || Array.isArray(currentFilter.value)));
  if (asList) {
    return (
      <OptionsFilter
        label={label}
        labels={labels}
        options={[...new Set(enumValues)]}
        optionLabel={(option) => option || `(${t("columnFilterEmpty")})`}
        selected={chosen(currentFilter)}
        onChange={(next) =>
          onFilterChange(
            columnKey,
            next.length === 0
              ? null
              : { columnKey, dataType: "enum", operator: "in", value: next }
          )
        }
        leading={leading}
        align={align}
        menuClassName="w-max min-w-full max-w-64"
        searchLabel={t("columnFilterSearch")}
        noMatchesLabel={t("columnFilterNoMatches")}
      />
    );
  }

  return (
    <TextSearch
      columnKey={columnKey}
      label={label}
      currentFilter={currentFilter}
      onFilterChange={onFilterChange}
      dictionary={dictionary}
      leading={leading}
    />
  );
}

export interface ClearFiltersButtonProps {
  /** Drops every column's filter. */
  readonly onClear: () => void;
  readonly dictionary: I18nRecord;
}

/**
 * Beside the table's title while it filters: drops every filter at once.
 * Each column's own filter is in its header capsule.
 */
export function ClearFiltersButton({
  onClear,
  dictionary,
}: ClearFiltersButtonProps) {
  return (
    <button
      type="button"
      onClick={onClear}
      className="no-drag inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-gray-100"
    >
      <HiX aria-hidden className="h-3.5 w-3.5" />
      {tr("common.table.clearFilters", dictionary)}
    </button>
  );
}
