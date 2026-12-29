"use client";

import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { useParams } from "next/navigation";
import { useTableColumnWidths } from "@microboxlabs/miot-dashboard-ui/react";
import {
  ContextMenu,
  type ContextMenuItem,
} from "@/features/common/components/context-menu";
import SelectBox from "@/features/common/components/select-box";
import { HiDotsVertical } from "react-icons/hi";
import { twMerge } from "tailwind-merge";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import {
  DateFilter,
  LeadingSlot,
  OptionsFilter,
  SearchFilter,
  SortButton,
} from "./header-filters";
import {
  CELL_INSET_CLASS,
  TABLE_BACKGROUND_CLASS,
  TABLE_FRAME_CLASS,
  TABLE_HEADER_CLASS,
  TABLE_ROW_CLASS,
} from "./table-styles";
import { useEndReached } from "./use-end-reached";
import {
  columnOptions,
  isFiltering,
  nextTableSort,
  NO_TABLE_FILTERS,
  visibleRows,
  type CellValue,
  type TableFilterKind,
  type TableFilters,
  type TableSort,
} from "./visible-rows";

export interface BaseTableColumn<T> {
  readonly key: string;
  readonly label: string;
  /**
   * What the filter and the order read, and what the cell shows without
   * `render`: the text as shown, a number, or an ISO date.
   */
  readonly value: (row: T) => CellValue;
  readonly searchText?: (row: T) => string;
  /** The cell's content, when it is more than its value: a unit, a link, a button. */
  readonly render?: (row: T) => ReactNode;
  /**
   * The column's filter, in its header: "search" by text, "options" to choose
   * among the values it has, "date" for a range. None when absent.
   */
  readonly filter?: TableFilterKind;
  /**
   * The "options" filter's choices, when they are not the values the rows
   * have: a server filter's codes, each with what it reads.
   */
  readonly options?: readonly { value: string; label: string }[];
  /**
   * The "options" filter takes one choice at a time: its capsule reads the
   * choice instead of a count.
   */
  readonly single?: boolean;
  /**
   * A row's several values, for an "options" filter over a column that holds
   * more than one, such as channels: a row passes when any is chosen.
   */
  readonly values?: (row: T) => readonly string[];
  /** False for a column whose order means nothing. */
  readonly sortable?: boolean;
  /** "center" for a column of marks, such as a comparison's checks. */
  readonly align?: "center";
  /**
   * The value at the column's edge rather than under a filter capsule's
   * label: for a table whose headers do not filter.
   */
  readonly flush?: boolean;
  /** Shown after the header, such as an icon that explains the column. */
  readonly description?: ReactNode;
  /**
   * The page's own header in place of the table's, for a filter the table
   * does not know. It gets the sort arrow to place inside it, and whether it
   * is the last column, to open its menus toward the left. The page filters
   * the rows itself; the table still sorts them.
   */
  readonly header?: (slot: {
    readonly leading: ReactNode;
    readonly isLast: boolean;
  }) => ReactNode;
}

/** Column widths the person drags, kept by the page by column key. */
export interface BaseTableResizing {
  /** The widths kept so far; the last column always fills what is left. */
  readonly savedWidths?: Record<string, number>;
  /** Whether a resize is kept (`onCommit`) or stays with this viewer. */
  readonly editable?: boolean;
  readonly onCommit?: (widths: Record<string, number>) => void;
  /** The handle's name: drag, arrow keys, and Enter or double-click to fit. */
  readonly handleLabel: (columnLabel: string) => string;
}

export interface BaseTableContextMenu<T> {
  /** The menu's name for screen readers, for the rows it acts on. */
  readonly label: (rows: readonly T[]) => string;
  /** The entries for the rows it acts on, and the row that was clicked. */
  readonly items: (rows: readonly T[], row: T) => ContextMenuItem[];
  /**
   * With a name, each row with entries also gets a ⋮ button at its end that
   * opens the same menu under it: it shows the row can be acted on.
   */
  readonly button?: string;
}

export interface BaseTableSelection<T> {
  readonly selected: ReadonlySet<string>;
  readonly onChange: (next: ReadonlySet<string>) => void;
  /** A row's box name, e.g. "Select FL-12"; the first column's value without it. */
  readonly rowLabel?: (row: T) => string;
}

/** Where a click on a row goes. */
export interface BaseTableRowLink {
  readonly href: string;
  readonly target: "_self" | "_blank";
  /** The link's name for screen readers. */
  readonly label?: string;
}

interface BaseTableProps<T> {
  /** The table's name for screen readers. */
  readonly label: string;
  readonly columns: readonly BaseTableColumn<T>[];
  readonly rows: readonly T[];
  /** Stable across filtering and sorting. */
  readonly rowKey: (row: T) => string;
  /** The whole dictionary, for the filters' own words. */
  readonly dictionary: I18nRecord;
  /**
   * Shown under the columns when there are no rows. With `remote` filters the
   * page knows why there are none, so it says so here.
   */
  readonly emptyLabel?: string;
  /**
   * Shown in place of `emptyLabel` when there are no rows, for a page whose
   * empty list deserves more than a line (an illustration).
   */
  readonly emptyContent?: ReactNode;
  readonly noMatchesLabel?: string;
  readonly loading?: boolean;
  readonly error?: string | null;
  /** Every other row a shade lighter, to follow a row across. Off by default. */
  readonly striped?: boolean;
  /**
   * The rows' words a size smaller and in the normal weight, as the settings
   * catalogs had them, for lists of long sentences. Off by default.
   */
  readonly dense?: boolean;
  /**
   * The filters, kept by the page, for rows the server filters: the rows show
   * as given, in the server's order, and the headers do not sort.
   */
  readonly remote?: {
    readonly filters: TableFilters;
    readonly onFiltersChange: (next: TableFilters) => void;
  };
  /**
   * The filters and the order kept by the page, for rows the table filters
   * itself, so another view of the same rows (the cards) can share them.
   */
  readonly controlled?: {
    readonly filters: TableFilters;
    readonly onFiltersChange: (next: TableFilters) => void;
    readonly sort: TableSort | null;
    readonly onSortChange: (next: TableSort | null) => void;
  };
  /** Called when the last row scrolls into view, to load the next ones. */
  readonly onEndReached?: () => void;
  /** More rows are on their way: placeholders show under the last one. */
  readonly loadingMore?: boolean;
  /** A row's own look over the table's, such as its state's colour. */
  readonly rowClassName?: (row: T) => string | undefined;
  /** A row's own style, for a colour the page computes, such as a rule's. */
  readonly rowStyle?: (row: T) => CSSProperties | undefined;
  /**
   * Where a click on the row goes. Its first cell is the link, for the
   * keyboard; a click on a button or a link inside the row stays theirs.
   */
  readonly rowLink?: (row: T) => BaseTableRowLink | undefined;
  /**
   * What a click on a row does, when it opens something that is not a page,
   * such as a side panel. A control inside the row keeps its click; give the
   * row one, for the keyboard.
   */
  readonly onRowClick?: (row: T) => void;
  /**
   * The right-click menu, as the dashboards list's. On a selected row it acts
   * on the whole selection, otherwise on the row clicked. No items, no menu:
   * the browser's own shows.
   */
  readonly contextMenu?: BaseTableContextMenu<T>;
  /**
   * Rows can be selected, as in the dashboards list: a box in the first
   * cell, Ctrl/⌘-click to add or take out one, Shift-click for a run of them.
   * The page keeps the selected keys (from `rowKey`).
   */
  readonly selection?: BaseTableSelection<T>;
  /** A last column with each row's buttons; `label` names it for screen readers. */
  readonly actions?: {
    readonly label: string;
    readonly render: (row: T) => ReactNode;
  };
  /**
   * No box of its own, for a table that is the body of a card: its header and
   * rows continue the card, which draws the border.
   */
  readonly bare?: boolean;
  /**
   * Each column's width, as CSS ("40%"), so tables side by side line their
   * columns up whatever their cells hold. Otherwise they fit their cells.
   */
  readonly columnWidths?: readonly string[];
  /** Lets the columns be resized by dragging their edges. */
  readonly resizing?: BaseTableResizing;
  /** The rows shown after the filters and the order, for a count or an export. */
  readonly onVisibleRowsChange?: (rows: readonly T[]) => void;
  /**
   * What opens under a row, across the whole table, such as a run's
   * messages. The page keeps which rows are open; nothing, no line.
   */
  readonly rowDetail?: (row: T) => ReactNode;
  /**
   * The rows in sections, such as a module's permissions: a heading row
   * across the table opens each run of rows with the same `of`. The page
   * gives the rows in their sections' order.
   */
  readonly groups?: BaseTableGroups<T>;
  /**
   * The first column stays on the left while the table scrolls sideways,
   * with a line between it and the columns passing under it.
   */
  readonly stickyFirstColumn?: boolean;
  /**
   * Lines across the table, as a comparison has: a faint one under each row
   * and a clearer one between columns.
   */
  readonly gridLines?: boolean;
}

export interface BaseTableGroups<T> {
  /** The section a row belongs to. */
  readonly of: (row: T) => string;
  /** The section's heading. */
  readonly label: (group: string) => ReactNode;
}

/** Placeholder rows under the last one while more load. */
const MORE_WIDTHS = ["w-24", "w-16", "w-28"];

/** Wide enough for the column's name, its arrow and its icon. */
const HEADER_WIDTHS: Record<TableFilterKind, string> = {
  search: "min-w-44",
  options: "min-w-36",
  date: "min-w-40",
};

/** A dense table's headers, narrower with its smaller words. */
const DENSE_HEADER_WIDTHS: Record<TableFilterKind, string> = {
  search: "min-w-36",
  options: "min-w-28",
  date: "min-w-32",
};

/** Cells without a value. */
const NO_VALUE = "—";

/** With `striped`: every other row lighter, still darker than a hovered one. */
/**
 * Every other row's shade, by the row's place rather than the element's, so a
 * row's opened detail keeps its row's shade.
 */
const STRIPE_CLASS = "bg-gray-100/60 dark:bg-gray-700/20";

/** A dense table's rows: the settings catalogs' words, smaller than the rows'. */
const DENSE_ROW_CLASS = "text-xs font-normal text-gray-600 dark:text-gray-300";

/** Name widths of the loading rows, so they do not look stamped out. */
const LOADING_WIDTHS = ["w-28", "w-20", "w-24", "w-16", "w-32"];

/** The gap between columns is split between both; the ends match the list's. */
const CELL_CLASS = "px-1.5 first:pl-3 last:pr-3";

/**
 * The first column held on the left: opaque, so the columns scroll under it,
 * with a line on its right. Its ground follows the row's hover.
 */
const STICKY_HEAD_CLASS =
  "sticky left-0 z-20 border-r border-gray-200 dark:border-gray-700";
const STICKY_CELL_CLASS = `sticky left-0 z-[1] border-r border-gray-200 dark:border-gray-700 ${TABLE_BACKGROUND_CLASS} group-hover/row:bg-gray-100 dark:group-hover/row:bg-[color-mix(in_oklab,var(--color-gray-800)_70%,var(--color-gray-900))]`;

/** A comparison's lines: faint under each row, clearer between columns. */
const ROW_LINE_CLASS = "border-b border-gray-100 dark:border-gray-700/50";
const COLUMN_LINE_CLASS = "border-r border-r-gray-200 dark:border-r-gray-600";

/** A section's heading row, between the header's weight and the rows'. */
const GROUP_ROW_CLASS =
  "border-b border-gray-200 bg-white text-xs font-semibold uppercase tracking-wide text-gray-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-400";

/** What a click on a row leaves alone: the controls inside it. */
const INTERACTIVE =
  "a, button, input, select, textarea, [contenteditable=true]";

/**
 * What a header needs around its name, in px, to work out how narrow its
 * column may get: the cell's padding, the capsule's border and padding, the
 * sort arrow where it sorts, and the chevron (or magnifier, or calendar) where
 * it filters.
 */
const HEADER_SPACE = {
  cell: 18,
  capsule: 22,
  sort: 14,
  icon: 26,
  /** The count of chosen values a filtering capsule shows, with its gap. */
  badge: 30,
  description: 20,
  selectBox: 26,
} as const;

/** At least this many characters of a name show, however short it is. */
const MIN_NAME_CHARS = 3;

/** About how wide a character of a header's name is (text-xs). */
const HEADER_CHAR_WIDTH = 7;

/**
 * The narrowest a column gets: half of its name shows (three characters at
 * least), with its sort arrow, its filter's icon and the count it shows while
 * filtering, and the selection box in the first column.
 */
export function columnMinWidth(
  column: {
    readonly label: string;
    readonly filter?: TableFilterKind;
    readonly header?: unknown;
    readonly description?: ReactNode;
  },
  options: { readonly sortable: boolean; readonly selectBox: boolean }
): number {
  const halfName =
    Math.max(MIN_NAME_CHARS, Math.ceil(column.label.length / 2)) *
    HEADER_CHAR_WIDTH;
  let width = HEADER_SPACE.cell + HEADER_SPACE.capsule + halfName;
  if (options.sortable) width += HEADER_SPACE.sort;
  // A filter's icon, and room for its count so filtering does not squeeze it.
  if (column.filter || column.header) {
    width += HEADER_SPACE.icon + HEADER_SPACE.badge;
  }
  if (column.description) width += HEADER_SPACE.description;
  if (options.selectBox) width += HEADER_SPACE.selectBox;
  return width;
}

/** The last row's room for the column that fills what is left, when resizing. */
const LAST_COLUMN_MIN = 80;

/** The first cell with a selection box: the box where the header's is. */
const SELECT_CELL_CLASS = "flex items-center gap-2.5";

interface CellLayout {
  readonly resizing: boolean;
  readonly stickyFirstColumn: boolean;
  readonly gridLines: boolean;
  readonly columnCount: number;
}

function cellClass(
  column: Pick<BaseTableColumn<unknown>, "align">,
  columnIndex: number,
  layout: CellLayout
): string {
  const first = columnIndex === 0;
  const last = columnIndex === layout.columnCount - 1;
  return twMerge(
    "h-10 py-1.5 align-middle",
    CELL_CLASS,
    layout.resizing && "overflow-hidden",
    layout.stickyFirstColumn && first && STICKY_CELL_CLASS,
    layout.gridLines && ROW_LINE_CLASS,
    layout.gridLines && !last && COLUMN_LINE_CLASS,
    column.align === "center" && "text-center"
  );
}

/** With a box, the value sits where the header's does, after the box. */
function cellBoxClass(
  column: Pick<BaseTableColumn<unknown>, "align" | "flush">,
  selectable: boolean
): string | undefined {
  if (selectable) return SELECT_CELL_CLASS;
  if (column.align === "center") return "flex justify-center";
  return column.flush ? undefined : CELL_INSET_CLASS;
}

/** A cell's value; after a selection box, inset as the capsule's label is. */
function CellValue({
  inset,
  children,
}: Readonly<{ inset: boolean; children: ReactNode }>) {
  return inset ? (
    <div className={twMerge("min-w-0", CELL_INSET_CLASS)}>{children}</div>
  ) : (
    <>{children}</>
  );
}

/** A selected row: as the dashboards list's. */
const SELECTED_ROW_CLASS =
  "bg-gray-200 hover:bg-gray-200 dark:bg-gray-700/70 dark:hover:bg-gray-700/70";

/** A click that builds a selection instead of opening the row. */
function selects(event: MouseEvent): boolean {
  return event.metaKey || event.ctrlKey || event.shiftKey;
}

/** The keys from one row to another, both included, in the order shown. */
function keysBetween(
  keys: readonly string[],
  from: string,
  to: string
): string[] {
  const start = keys.indexOf(from);
  const end = keys.indexOf(to);
  if (start === -1 || end === -1) return [to];
  return keys.slice(Math.min(start, end), Math.max(start, end) + 1);
}

/** The header's box: none, some or all of the shown rows selected. */
function selectAllState(
  keys: readonly string[],
  selected: ReadonlySet<string>
): boolean | "mixed" {
  const count = keys.filter((key) => selected.has(key)).length;
  if (count === 0) return false;
  return count === keys.length ? true : "mixed";
}

/** Follows a row's link, unless the click was on a control or chose text. */
function followRowLink(event: MouseEvent<HTMLTableRowElement>) {
  if (event.defaultPrevented) return;
  const target = event.target as HTMLElement;
  if (target.closest(INTERACTIVE)) return;
  const win = event.currentTarget.ownerDocument.defaultView;
  if (win?.getSelection()?.toString()) return;
  const link =
    event.currentTarget.querySelector<HTMLAnchorElement>("a[data-row-link]");
  if (!link) return;
  if (event.metaKey || event.ctrlKey || event.shiftKey) {
    win?.open(link.href, "_blank", "noopener,noreferrer");
  } else {
    link.click();
  }
}

/** A column's header: its name, sort arrow and filter, as one capsule. */
export function ColumnHeader<T>({
  column,
  rows,
  dictionary,
  lang,
  filters,
  onFiltersChange,
  sort,
  onSortChange,
  sortable,
  isLast,
}: Readonly<{
  column: BaseTableColumn<T>;
  rows: readonly T[];
  dictionary: I18nRecord;
  lang?: string;
  filters: TableFilters;
  onFiltersChange: (next: TableFilters) => void;
  sort: TableSort | null;
  onSortChange: (next: TableSort | null) => void;
  /** Whether the table orders its own rows; a server's are in its order. */
  sortable: boolean;
  isLast: boolean;
}>) {
  const { key, label } = column;
  const name = { column: label.toLowerCase() };
  const direction = sort?.key === key ? sort.direction : "off";
  const sortLabels = {
    off: tr("common.table.sortBy", dictionary, name),
    asc: tr("common.table.sortedAsc", dictionary, name),
    desc: tr("common.table.sortedDesc", dictionary, name),
  };
  const leading = sortable && column.sortable !== false && (
    <SortButton
      label={sortLabels[direction]}
      direction={direction}
      onClick={() => onSortChange(nextTableSort(sort, key))}
    />
  );
  if (column.header) return column.header({ leading, isLast });
  const filterLabels = {
    filter: tr("common.table.filter", dictionary, name),
    clear: tr("common.table.clearFilter", dictionary),
  };

  if (column.filter === "search") {
    return (
      <SearchFilter
        placeholder={label}
        labels={{
          search: tr("common.table.search", dictionary, name),
          clear: tr("common.table.clearSearch", dictionary),
        }}
        value={filters.search[key] ?? ""}
        onChange={(value) =>
          onFiltersChange({
            ...filters,
            search: { ...filters.search, [key]: value },
          })
        }
        leading={leading}
      />
    );
  }
  if (column.filter === "options") {
    return (
      <OptionsFilter
        label={label}
        labels={{
          ...filterLabels,
          noOptions: tr("common.table.noOptions", dictionary),
        }}
        options={
          column.options?.map((option) => option.value) ??
          columnOptions(rows, column)
        }
        optionLabel={
          column.options &&
          ((value) =>
            column.options?.find((option) => option.value === value)?.label ??
            value)
        }
        selected={filters.options[key] ?? []}
        onChange={(selected) =>
          onFiltersChange({
            ...filters,
            options: { ...filters.options, [key]: selected },
          })
        }
        leading={leading}
        align={isLast ? "right" : "left"}
        // The values can be wider than the column.
        menuClassName="w-max min-w-full max-w-64"
        single={column.single}
      />
    );
  }
  if (column.filter === "date") {
    return (
      <DateFilter
        label={label}
        labels={filterLabels}
        dictionary={dictionary}
        lang={lang}
        range={filters.dates[key] ?? null}
        onChange={(range) =>
          onFiltersChange({
            ...filters,
            dates: { ...filters.dates, [key]: range },
          })
        }
        leading={leading}
      />
    );
  }
  return (
    <span
      className={twMerge(
        "relative flex h-7 items-center whitespace-nowrap text-xs font-normal",
        !column.flush && CELL_INSET_CLASS,
        leading && "pl-6.5"
      )}
    >
      {leading && <LeadingSlot>{leading}</LeadingSlot>}
      {label}
    </span>
  );
}

/** A row's ⋮ button: opens the row's menu under it, aligned to its right. */
function RowMenuButton({
  label,
  onOpen,
}: Readonly<{ label: string; onOpen: (x: number, y: number) => void }>) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-haspopup="menu"
      onClick={(event) => {
        event.stopPropagation();
        const rect = event.currentTarget.getBoundingClientRect();
        onOpen(rect.left, rect.bottom + 4);
      }}
      className="flex h-7 w-7 items-center justify-center rounded-full text-gray-500 transition-colors hover:bg-gray-200 hover:text-gray-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-gray-100"
    >
      <HiDotsVertical aria-hidden className="h-4 w-4" />
    </button>
  );
}

/** The grip on a column's right edge: drag, arrows (Shift for more), or fit. */
function ResizeHandle({
  label,
  onPointerDown,
  onFit,
  onStep,
}: Readonly<{
  label: string;
  onPointerDown: (event: PointerEvent<HTMLButtonElement>) => void;
  onFit: () => void;
  onStep: (delta: number) => void;
}>) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className="absolute top-1/2 -right-1 z-10 flex h-6 w-2 -translate-y-1/2 cursor-col-resize touch-none items-center justify-center rounded text-gray-300 hover:text-blue-500 focus-visible:text-blue-500 focus-visible:outline-none dark:text-gray-600"
      onPointerDown={onPointerDown}
      onClick={(event) => {
        event.stopPropagation();
        // A keyboard's Enter or Space fits the column; a pointer's click does not.
        if (event.detail === 0) onFit();
      }}
      onDoubleClick={(event) => {
        event.stopPropagation();
        onFit();
      }}
      onKeyDown={(event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        event.stopPropagation();
        onStep(
          (event.key === "ArrowRight" ? 1 : -1) * (event.shiftKey ? 50 : 10)
        );
      }}
    >
      <span aria-hidden="true" className="h-4 w-px bg-current" />
    </button>
  );
}

/**
 * The app's table, after the dashboards' list: the same box, colors and rows,
 * and a header whose columns filter and sort. Both happen in the browser, over
 * `rows`, unless `remote` hands them to the page, which asks its server for
 * the rows. Its columns always show: while loading, after an error, and
 * without rows. With `onEndReached` it is an endless list: it asks for more
 * as its last row scrolls into view.
 *
 * Every table follows the same design: light text in the rows (from
 * TABLE_ROW_CLASS, shared with the dashboards' list), regular in the headers.
 * `striped` and `dense` are the only looks a table chooses.
 */
export default function BaseTable<T>({
  label,
  columns,
  rows,
  rowKey,
  dictionary,
  emptyLabel,
  emptyContent,
  noMatchesLabel,
  loading = false,
  error,
  striped = false,
  dense = false,
  remote,
  controlled,
  onEndReached,
  loadingMore = false,
  rowClassName,
  rowStyle,
  rowLink,
  onRowClick,
  contextMenu,
  selection,
  actions,
  bare = false,
  columnWidths,
  resizing,
  onVisibleRowsChange,
  rowDetail,
  groups,
  stickyFirstColumn = false,
  gridLines = false,
}: BaseTableProps<T>) {
  // The page's language, for the chosen dates.
  const lang = useParams<{ lang?: string }>()?.lang;
  const [ownFilters, setOwnFilters] = useState<TableFilters>(NO_TABLE_FILTERS);
  const filters = remote?.filters ?? controlled?.filters ?? ownFilters;
  const setFilters =
    remote?.onFiltersChange ?? controlled?.onFiltersChange ?? setOwnFilters;
  const [ownSort, setOwnSort] = useState<TableSort | null>(null);
  const sort = controlled ? controlled.sort : ownSort;
  const setSort = controlled?.onSortChange ?? setOwnSort;
  const shown = useMemo(
    () => (remote ? rows : visibleRows(rows, columns, filters, sort)),
    [remote, rows, columns, filters, sort]
  );

  const notified = useRef<readonly T[] | null>(null);
  useEffect(() => {
    if (!onVisibleRowsChange) {
      notified.current = null;
      return;
    }
    const previous = notified.current;
    if (
      previous?.length === shown.length &&
      shown.every((row, i) => Object.is(row, previous[i]))
    )
      return;
    notified.current = shown;
    onVisibleRowsChange(shown);
  }, [shown, onVisibleRowsChange]);

  // Selection and the right-click menu, over the rows as shown.
  const shownKeys = useMemo(
    () => shown.map((row) => rowKey(row)),
    [shown, rowKey]
  );
  const anchor = useRef<string | null>(null);
  const [menu, setMenu] = useState<{
    x: number;
    y: number;
    label: string;
    items: ContextMenuItem[];
  } | null>(null);
  const toggleRow = (key: string, range: boolean) => {
    if (!selection) return;
    const next = new Set(selection.selected);
    if (range && anchor.current) {
      for (const each of keysBetween(shownKeys, anchor.current, key)) {
        next.add(each);
      }
    } else if (next.has(key)) {
      next.delete(key);
    } else {
      next.add(key);
    }
    anchor.current = key;
    selection.onChange(next);
  };
  const toggleAll = () => {
    if (!selection) return;
    const next = new Set(selection.selected);
    const all = selectAllState(shownKeys, selection.selected) === true;
    for (const key of shownKeys) {
      if (all) next.delete(key);
      else next.add(key);
    }
    selection.onChange(next);
  };
  const clickRow = (
    event: MouseEvent<HTMLTableRowElement>,
    key: string,
    row: T,
    link: BaseTableRowLink | undefined
  ) => {
    if (selection && selects(event)) {
      const target = event.target as HTMLElement;
      // A control inside the row keeps its click, except the row's own link.
      if (target.closest(INTERACTIVE)?.matches("a[data-row-link]") === false) {
        return;
      }
      event.preventDefault();
      toggleRow(key, event.shiftKey);
      return;
    }
    if (link) followRowLink(event);
    else if (!(event.target as HTMLElement).closest(INTERACTIVE))
      onRowClick?.(row);
  };
  // On a selected row the menu acts on the whole selection.
  const selectedRows =
    contextMenu && selection?.selected.size
      ? rows.filter((row) => selection.selected.has(rowKey(row)))
      : [];
  const menuTargets = (row: T, key: string): T[] =>
    selection?.selected.has(key) ? selectedRows : [row];
  /** Opens the menu at a point; false when it has nothing to offer. */
  const openMenuAt = (row: T, key: string, x: number, y: number) => {
    if (!contextMenu) return false;
    const targets = menuTargets(row, key);
    const items = contextMenu.items(targets, row);
    if (items.length === 0) return false;
    setMenu({ x, y, label: contextMenu.label(targets), items });
    return true;
  };
  const openMenu = (
    event: MouseEvent<HTMLTableRowElement>,
    row: T,
    key: string
  ) => {
    if (openMenuAt(row, key, event.clientX, event.clientY)) {
      event.preventDefault();
    }
  };
  // The ⋮ column: the same menu, opened under the button.
  const menuColumn =
    contextMenu?.button === undefined
      ? undefined
      : {
          label: contextMenu.button,
          render: (row: T, key: string) =>
            contextMenu.items(menuTargets(row, key), row).length > 0 && (
              <RowMenuButton
                label={contextMenu.button ?? ""}
                onOpen={(x, y) => openMenuAt(row, key, x, y)}
              />
            ),
        };
  const trailing:
    | { label: string; render: (row: T, key: string) => ReactNode }
    | undefined = actions ?? menuColumn;
  const rowLabel = (row: T) =>
    selection?.rowLabel?.(row) ??
    tr("common.table.selectRow", dictionary, {
      row: String(columns[0]?.value(row) ?? ""),
    });

  // The endless list: a line under the last row asks for more.
  const box = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLTableRowElement>(null);
  useEndReached(
    box,
    end,
    onEndReached,
    loading || loadingMore || Boolean(error),
    shown.length
  );

  // Widths follow the rows, so the columns would move as a filter hides them:
  // while one is on they keep the widths they had before.
  const table = useRef<HTMLTableElement>(null);
  const [widths, setWidths] = useState<readonly number[] | null>(null);

  // Resizing: the widths the person dragged, by column, over the measured ones.
  const headerRow = useRef<HTMLTableRowElement>(null);
  const noStickyColumns = useCallback(() => {}, []);
  // No column narrower than its header needs: a narrow table scrolls
  // sideways instead of squeezing its columns, and a drag stops there.
  const minWidth = (index: number) => {
    const column = columns[index];
    if (!column) return 0;
    return columnMinWidth(column, {
      sortable: !remote && column.sortable !== false,
      selectBox: Boolean(selection) && index === 0,
    });
  };
  const resized = useTableColumnWidths({
    minColumnWidth: minWidth,
    columns,
    enabled: Boolean(resizing),
    savedWidths: resizing?.savedWidths,
    editable: resizing?.editable,
    onCommit: resizing?.onCommit,
    tableRef: table,
    headerRowRef: headerRow,
    hasActions: Boolean(trailing),
    loading,
    error,
    measureStickyOffsets: noStickyColumns,
  });
  const resizedWidth = (index: number): number | undefined => {
    const own = resized.columnWidths[index];
    return own == null ? undefined : Math.max(own, minWidth(index));
  };
  const width = (index: number): CSSProperties | undefined => {
    if (columnWidths && !resizing) return { width: columnWidths[index] };
    if (resizing) {
      const own = resizedWidth(index);
      return own === undefined
        ? { minWidth: minWidth(index) }
        : { width: own, minWidth: own, maxWidth: own };
    }
    if (widths) return { width: widths[index] };
    // A header of the page's own has no width class: it gets its minimum.
    return columns[index]?.header ? { minWidth: minWidth(index) } : undefined;
  };
  const columnCount = columns.length + Number(Boolean(trailing));

  const changeFilters = (next: TableFilters) => {
    setFilters(next);
    // Resized columns keep their widths already.
    if (resizing) return;
    if (!isFiltering(next)) {
      setWidths(null);
    } else if (!widths) {
      const headers = headerRow.current?.cells ?? [];
      setWidths(Array.from(headers, (th) => th.offsetWidth));
    }
  };

  const tableStyle = (): CSSProperties | undefined => {
    if (resizing) {
      return {
        tableLayout: "fixed",
        minWidth:
          columns
            .slice(0, -1)
            .reduce<number>(
              (sum, _, index) => sum + (resizedWidth(index) ?? 0),
              0
            ) +
          Math.max(LAST_COLUMN_MIN, minWidth(columns.length - 1)) +
          resized.actionsColumnWidth,
      };
    }
    return widths
      ? {
          tableLayout: "fixed",
          minWidth: widths.reduce((sum, own) => sum + own, 0),
        }
      : undefined;
  };

  let message: ReactNode = null;
  if (error) {
    message = tr("common.table.error", dictionary, { message: error });
  } else if (!loading && rows.length === 0) {
    message =
      emptyContent ?? emptyLabel ?? tr("common.table.empty", dictionary);
  } else if (!loading && shown.length === 0) {
    message = noMatchesLabel ?? tr("common.table.noMatches", dictionary);
  }
  const cellLayout: CellLayout = {
    resizing: Boolean(resizing),
    stickyFirstColumn,
    gridLines,
    columnCount: columns.length,
  };

  return (
    <div
      ref={box}
      className={`h-full min-h-0 w-full overflow-auto ${bare ? "" : TABLE_FRAME_CLASS}`}
    >
      <table
        ref={table}
        aria-label={label}
        aria-busy={loading}
        className={twMerge(
          "w-full border-separate border-spacing-0 text-left",
          columnWidths && !resizing && "table-fixed"
        )}
        style={tableStyle()}
      >
        {resizing && (
          <colgroup>
            {columns.map((column, index) => (
              <col
                key={column.key}
                ref={(element) => {
                  resized.colRefs.current[index] = element;
                }}
                style={{ width: resizedWidth(index) }}
              />
            ))}
            {trailing && <col />}
          </colgroup>
        )}
        <thead className="sticky top-0 z-10 bg-white dark:bg-gray-800">
          <tr ref={headerRow}>
            {columns.map((column, index) => (
              <th
                key={column.key}
                scope="col"
                aria-label={column.label}
                aria-sort={
                  sort?.key === column.key
                    ? `${sort.direction}ending`
                    : undefined
                }
                ref={(element) => {
                  resized.thRefs.current[index] = element;
                }}
                style={width(index)}
                className={twMerge(
                  "relative h-10",
                  TABLE_HEADER_CLASS,
                  CELL_CLASS,
                  column.filter &&
                    !resizing &&
                    (dense ? DENSE_HEADER_WIDTHS : HEADER_WIDTHS)[
                      column.filter
                    ],
                  stickyFirstColumn && index === 0 && STICKY_HEAD_CLASS,
                  gridLines && index < columns.length - 1 && COLUMN_LINE_CLASS,
                  column.align === "center" && "text-center"
                )}
              >
                <div className="flex min-w-0 items-center gap-1">
                  {selection && index === 0 && (
                    <span className="mr-1.5 flex shrink-0">
                      <SelectBox
                        checked={selectAllState(shownKeys, selection.selected)}
                        label={tr("common.table.selectAll", dictionary)}
                        onToggle={toggleAll}
                      />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <ColumnHeader
                      column={column}
                      rows={rows}
                      dictionary={dictionary}
                      lang={lang}
                      filters={filters}
                      onFiltersChange={changeFilters}
                      sort={sort}
                      onSortChange={setSort}
                      sortable={!remote}
                      isLast={index === columns.length - 1}
                    />
                  </div>
                  {column.description}
                </div>
                {resizing && index < columns.length - 1 && (
                  <ResizeHandle
                    label={resizing.handleLabel(column.label)}
                    onPointerDown={(event) =>
                      resized.handleResizePointerDown(event, index)
                    }
                    onFit={() => resized.autoFitColumn(index)}
                    onStep={(delta) => resized.resizeColumnBy(index, delta)}
                  />
                )}
              </th>
            ))}
            {trailing && (
              <th
                scope="col"
                className={twMerge("h-10 w-px", TABLE_HEADER_CLASS, CELL_CLASS)}
              >
                <span className="sr-only">{trailing.label}</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {message && (
            <tr>
              <td
                colSpan={columnCount}
                role={error ? "alert" : undefined}
                className={twMerge(
                  "px-4 py-10 text-center text-sm text-gray-500 dark:text-gray-400",
                  error && "text-red-600 dark:text-red-400"
                )}
              >
                {message}
              </td>
            </tr>
          )}
          {!message &&
            loading &&
            LOADING_WIDTHS.map((width) => (
              <tr key={width} aria-hidden>
                {columns.map((column) => (
                  <td key={column.key} className={twMerge("h-10", CELL_CLASS)}>
                    <div className={CELL_INSET_CLASS}>
                      <div
                        className={`h-3.5 max-w-full animate-pulse rounded bg-gray-200 dark:bg-gray-700 ${width}`}
                      />
                    </div>
                  </td>
                ))}
                {trailing && <td />}
              </tr>
            ))}
          {!message &&
            !loading &&
            shown.map((row, index) => {
              const link = rowLink?.(row);
              const key = shownKeys[index] ?? rowKey(row);
              const isSelected = selection?.selected.has(key) === true;
              const detail = rowDetail?.(row);
              const group = groups?.of(row);
              const opensGroup =
                groups !== undefined &&
                (index === 0 || groups.of(shown[index - 1] as T) !== group);
              return (
                <Fragment key={key}>
                  {opensGroup && group !== undefined && (
                    <tr className={GROUP_ROW_CLASS}>
                      <th
                        scope="rowgroup"
                        colSpan={columnCount}
                        className="h-9 border-b border-gray-200 px-3 pt-3 pb-1.5 text-left font-semibold dark:border-gray-700"
                      >
                        <span
                          className={twMerge(
                            !columns[0]?.flush && CELL_INSET_CLASS,
                            stickyFirstColumn && "sticky left-3"
                          )}
                        >
                          {groups.label(group)}
                        </span>
                      </th>
                    </tr>
                  )}
                  <tr
                    aria-selected={selection ? isSelected : undefined}
                    className={twMerge(
                      TABLE_ROW_CLASS,
                      "group/row",
                      dense && DENSE_ROW_CLASS,
                      striped && index % 2 === 1 && STRIPE_CLASS,
                      (link || onRowClick) && "cursor-pointer",
                      selection && "select-none",
                      rowClassName?.(row),
                      isSelected && SELECTED_ROW_CLASS
                    )}
                    style={isSelected ? undefined : rowStyle?.(row)}
                    onClick={
                      link || selection || onRowClick
                        ? (event) => clickRow(event, key, row, link)
                        : undefined
                    }
                    onContextMenu={
                      contextMenu
                        ? (event) => openMenu(event, row, key)
                        : undefined
                    }
                  >
                    {columns.map((column, columnIndex) => {
                      const value = column.value(row);
                      const content =
                        column.render?.(row) ??
                        (value === "" ? NO_VALUE : (value ?? NO_VALUE));
                      return (
                        <td
                          key={column.key}
                          style={width(columnIndex)}
                          className={cellClass(column, columnIndex, cellLayout)}
                        >
                          <div
                            className={cellBoxClass(
                              column,
                              Boolean(selection) && columnIndex === 0
                            )}
                          >
                            {selection && columnIndex === 0 && (
                              <SelectBox
                                checked={isSelected}
                                label={rowLabel(row)}
                                onToggle={() => toggleRow(key, false)}
                              />
                            )}
                            <CellValue
                              inset={Boolean(selection) && columnIndex === 0}
                            >
                              {columnIndex === 0 && link ? (
                                <>
                                  <a
                                    data-row-link
                                    href={link.href}
                                    target={link.target}
                                    rel={
                                      link.target === "_blank"
                                        ? "noopener noreferrer"
                                        : undefined
                                    }
                                    aria-label={link.label || undefined}
                                    className={
                                      column.render
                                        ? "sr-only focus:not-sr-only"
                                        : "focus-visible:underline"
                                    }
                                  >
                                    {column.render
                                      ? String(value ?? link.href)
                                      : content}
                                  </a>
                                  {column.render && content}
                                </>
                              ) : (
                                content
                              )}
                            </CellValue>
                          </div>
                        </td>
                      );
                    })}
                    {trailing && (
                      <td
                        className={twMerge(
                          "h-10 py-1.5 text-right",
                          CELL_CLASS
                        )}
                      >
                        <div className="flex items-center justify-end gap-1">
                          {trailing.render(row, key)}
                        </div>
                      </td>
                    )}
                  </tr>
                  {detail != null && detail !== false && (
                    <tr
                      className={twMerge(
                        striped && index % 2 === 1 && STRIPE_CLASS
                      )}
                    >
                      <td colSpan={columnCount} className={CELL_CLASS}>
                        <div className={twMerge(CELL_INSET_CLASS, "pb-3")}>
                          {detail}
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          {!message &&
            !loading &&
            loadingMore &&
            MORE_WIDTHS.map((width) => (
              <tr key={`more-${width}`} aria-hidden>
                {columns.map((column) => (
                  <td key={column.key} className={twMerge("h-10", CELL_CLASS)}>
                    <div className={CELL_INSET_CLASS}>
                      <div
                        className={`h-3.5 max-w-full animate-pulse rounded bg-gray-200 dark:bg-gray-700 ${width}`}
                      />
                    </div>
                  </td>
                ))}
                {trailing && <td />}
              </tr>
            ))}
          {onEndReached && !message && !loading && (
            <tr ref={end} aria-hidden>
              <td colSpan={columnCount} className="h-px p-0" />
            </tr>
          )}
        </tbody>
      </table>
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          label={menu.label}
          items={menu.items}
          onClose={() => setMenu(null)}
        />
      )}
    </div>
  );
}
