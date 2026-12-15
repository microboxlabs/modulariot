import type { DateRange } from "./date-range";

export type CellValue = string | number | null | undefined;

/** How a column filters: by text, by the values it has, or by a date range. */
export type TableFilterKind = "search" | "options" | "date";

export interface TableSort {
  key: string;
  direction: "asc" | "desc";
}

/** What each column filters by now, by its key. */
export interface TableFilters {
  search: Readonly<Record<string, string>>;
  options: Readonly<Record<string, readonly string[]>>;
  dates: Readonly<Record<string, DateRange | null>>;
}

export const NO_TABLE_FILTERS: TableFilters = {
  search: {},
  options: {},
  dates: {},
};

/** Whether any column is filtering. */
export function isFiltering({ search, options, dates }: TableFilters): boolean {
  return (
    Object.values(search).some((text) => text.trim() !== "") ||
    Object.values(options).some((selected) => selected.length > 0) ||
    Object.values(dates).some((range) => range !== null)
  );
}

interface ValueColumn<T> {
  readonly key: string;
  readonly value: (row: T) => CellValue;
  readonly filter?: TableFilterKind;
  /** A row's several values for an "options" filter, such as its channels. */
  readonly values?: (row: T) => readonly string[];
}

/** What an "options" filter picks among in a row: its values, or its value. */
function optionValues<T>(row: T, column: ValueColumn<T>): string[] {
  if (column.values) return [...column.values(row)];
  const value = column.value(row);
  return isEmpty(value) ? [] : [String(value)];
}

/** Lower case and without accents, so "validacion" finds "Validación". */
function plain(text: string): string {
  return text
    .normalize("NFD")
    .replaceAll(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

function isEmpty(value: CellValue): value is null | undefined | "" {
  return value === null || value === undefined || value === "";
}

/** The picker gives "YYYY-MM-DD HH:mm:ss", in the viewer's time zone. */
function localTime(text: string): number {
  return Date.parse(text.replace(" ", "T"));
}

function matches<T>(
  row: T,
  column: ValueColumn<T>,
  filters: TableFilters
): boolean {
  const value = column.value(row);
  if (column.filter === "search") {
    const query = plain((filters.search[column.key] ?? "").trim());
    return !query || plain(String(value ?? "")).includes(query);
  }
  if (column.filter === "options") {
    const selected = filters.options[column.key] ?? [];
    if (selected.length === 0) return true;
    // A row with several values passes when any is chosen.
    return column.values
      ? optionValues(row, column).some((v) => selected.includes(v))
      : selected.includes(String(value ?? ""));
  }
  const range = column.filter === "date" && filters.dates[column.key];
  if (!range) return true;
  const time = isEmpty(value) ? Number.NaN : new Date(value).getTime();
  return time >= localTime(range.from) && time <= localTime(range.to);
}

/** Rows without a value go last, whichever the direction. */
function compare<T>(
  a: T,
  b: T,
  column: ValueColumn<T>,
  direction: TableSort["direction"]
): number {
  const left = column.value(a);
  const right = column.value(b);
  if (isEmpty(left) || isEmpty(right)) {
    return Number(isEmpty(left)) - Number(isEmpty(right));
  }
  let order: number;
  if (typeof left === "number" && typeof right === "number") {
    order = left - right;
  } else if (column.filter === "date") {
    order = new Date(left).getTime() - new Date(right).getTime();
  } else {
    order = String(left).localeCompare(String(right), undefined, {
      numeric: true,
    });
  }
  return direction === "asc" ? order : -order;
}

/** The rows every filter lets through, in the chosen order (their own without one). */
export function visibleRows<T>(
  rows: readonly T[],
  columns: readonly ValueColumn<T>[],
  filters: TableFilters,
  sort: TableSort | null
): readonly T[] {
  const filtering = columns.filter((column) => column.filter);
  const shown = rows.filter((row) =>
    filtering.every((column) => matches(row, column, filters))
  );
  const by = sort && columns.find((column) => column.key === sort.key);
  return by ? shown.sort((a, b) => compare(a, b, by, sort.direction)) : shown;
}

/** The different values a column has, in order, for its menu. */
export function columnOptions<T>(
  rows: readonly T[],
  column: ValueColumn<T>
): string[] {
  const values = rows.flatMap((row) => optionValues(row, column));
  return [...new Set(values)].sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true })
  );
}

/** A sort arrow's next step: off, smallest first, largest first, then off again. */
export function nextTableSort(
  current: TableSort | null,
  key: string
): TableSort | null {
  if (current?.key !== key) return { key, direction: "asc" };
  return current.direction === "asc" ? { key, direction: "desc" } : null;
}
