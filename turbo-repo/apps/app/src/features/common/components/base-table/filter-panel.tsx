"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentType,
  type CSSProperties,
  type ReactNode,
} from "react";
import { useParams } from "next/navigation";
import { HiChevronDown, HiX } from "react-icons/hi";
import { twMerge } from "tailwind-merge";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import type { BaseTableColumn } from "./base-table";
import { DateFilter, OptionsFilter, SearchFilter } from "./header-filters";
import { CAPSULE_ACTIVE_CLASS, CAPSULE_CLASS } from "./table-styles";
import { columnOptions, type TableFilters } from "./visible-rows";

/**
 * The panel's frame: the dashboards' card view filter bar. The capsules are
 * the table headers' own, with their words in light text here, as the rows'.
 */
const PANEL_CLASS =
  "flex flex-col gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm dark:border-gray-700 dark:bg-gray-800 [&_button]:font-light [&_input]:font-light";

/**
 * Every filter in a place of the same width: eight to a line on a wide
 * screen (all of the symptoms' on one), four from a small one, two on a
 * phone. A group spans as many as it has filters (its
 * `--places`), so groups of four fill a line between them. Each place is
 * two grid columns, so a filter can take a place and a half.
 */
const GRID_CLASS =
  "grid grid-cols-4 gap-x-2 gap-y-1.5 sm:grid-cols-8 min-[87.5rem]:grid-cols-[repeat(16,minmax(0,1fr))]";

/** Places (halves allowed) as grid columns: two to a place. */
const columnas = (places: number) => Math.round(places * 2);
const GROUP_CLASS =
  "col-span-full grid min-w-0 grid-cols-subgrid gap-y-0.5 sm:[grid-column:span_var(--places)]";

/** Filters that belong together, with what they are about. */
export interface FilterGroup {
  readonly id: string;
  readonly label: string;
  /** Column keys, left to right; one without a filter is left out. */
  readonly keys: readonly string[];
  /**
   * Two filters in one capsule, half and half with a line between: the group
   * takes one place of the grid, not two.
   */
  readonly joined?: boolean;
  /** How many places the joined capsule takes; one when absent. */
  readonly span?: number;
}

type Icon = ComponentType<{ className?: string }>;

/** One applied filter, as the closed panel lists it. */
export interface PanelChip {
  readonly id: string;
  /** What it filters: "Origen". */
  readonly label: string;
  /** What it filters by: "Santiago". */
  readonly text: string;
  /** The `data-focus-key` of the input to focus when the chip is clicked. */
  readonly focus: string;
}

/**
 * A filter that is not one column's: one element that sets several filters
 * (an origin and a destination, a driver's name or ID). It goes in a group by
 * its `key`, like a column.
 */
export interface PanelField {
  readonly key: string;
  /** How many places of the grid it takes (halves too); one when absent. */
  readonly span?: number;
  /** What it filters by now, one chip each. */
  readonly chips: (filters: TableFilters) => readonly PanelChip[];
  /** `filters` with this field's back at rest. */
  readonly clear: (filters: TableFilters) => TableFilters;
  /**
   * The field itself. Its inputs carry a `data-focus-key`, the one their
   * chip names, so a chip can put the focus on them.
   */
  readonly render: (props: {
    filters: TableFilters;
    onFiltersChange: (next: TableFilters) => void;
  }) => ReactNode;
}

/** A filter's icon, inside its capsule on the left, where a sort arrow goes. */
function FilterIcon({ icon: IconOf }: Readonly<{ icon: Icon }>) {
  return (
    <span className="pointer-events-none flex h-5 w-5 items-center justify-center text-gray-500 dark:text-gray-400">
      <IconOf aria-hidden className="h-3.5 w-3.5" />
    </span>
  );
}

interface FilterProps<T> {
  readonly column: BaseTableColumn<T>;
  /** Whether it filters by something other than its resting choice. */
  readonly on: boolean;
  readonly label: string;
  readonly icon?: Icon;
  readonly rows: readonly T[];
  readonly filters: TableFilters;
  readonly onFiltersChange: (next: TableFilters) => void;
  readonly dictionary: I18nRecord;
  readonly lang?: string;
  /** Half of a joined capsule: no border or ground of its own. */
  readonly bare?: boolean;
}

/** One column's filter capsule: a table header's own, with its icon. */
function ColumnFilter<T>({
  column,
  on,
  label,
  icon,
  rows,
  filters,
  onFiltersChange,
  dictionary,
  lang,
  bare,
}: FilterProps<T>) {
  const { key, filter } = column;
  const name = { column: column.label.toLowerCase() };
  const leading = icon && <FilterIcon icon={icon} />;
  const filterLabels = {
    filter: tr("common.table.filter", dictionary, name),
    clear: tr("common.table.clearFilter", dictionary),
  };
  if (filter === "search") {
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
  if (filter === "options") {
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
        menuClassName="w-max min-w-full max-w-64"
        // on while something is chosen, its default too; with nothing
        // chosen it is every row, so it looks off
        active={(filters.options[key]?.length ?? 0) > 0}
        single={column.single}
        leading={leading}
        bare={bare}
      />
    );
  }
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
      bare={bare}
    />
  );
}

/** What a menu has chosen when nobody has touched it, by column key. */
type RestingOptions = Readonly<Record<string, readonly string[]>>;

/** Whether a column filters by something other than its resting choice. */
function isOn<T>(
  { key, filter }: BaseTableColumn<T>,
  filters: TableFilters,
  resting: RestingOptions
): boolean {
  if (filter === "search") return (filters.search[key] ?? "").trim() !== "";
  if (filter === "date") return Boolean(filters.dates[key]);
  const selected = new Set(filters.options[key]);
  const defaults = new Set(resting[key]);
  return (
    selected.size !== defaults.size ||
    [...selected].some((value) => !defaults.has(value))
  );
}

/** `filters` with those of `columns` back at rest, and the others as they are. */
function cleared<T>(
  filters: TableFilters,
  columns: readonly BaseTableColumn<T>[],
  resting: RestingOptions
): TableFilters {
  const search = { ...filters.search };
  const options = { ...filters.options };
  const dates = { ...filters.dates };
  for (const { key, filter } of columns) {
    if (filter === "search") search[key] = "";
    if (filter === "options") options[key] = resting[key] ?? [];
    if (filter === "date") dates[key] = null;
  }
  return { search, options, dates };
}

/** Whether the panel is open, remembered in this browser; open at first. */
function useOpen(storageKey: string): [boolean, () => void, () => void] {
  const [open, setOpen] = useState(true);
  useEffect(() => {
    try {
      setOpen(localStorage.getItem(storageKey) !== "closed");
    } catch {
      // No storage: open, as at first.
    }
  }, [storageKey]);
  const set = (next: boolean) => {
    setOpen(next);
    try {
      localStorage.setItem(storageKey, next ? "open" : "closed");
    } catch {
      // It holds for this visit only.
    }
  };
  return [open, () => set(!open), () => set(true)];
}

/** "Sin filtros aplicados", "1 aplicado", "3 aplicados". */
function appliedLabel(count: number, dictionary: I18nRecord): string {
  if (count === 0) return tr("common.table.filtersNone", dictionary);
  if (count === 1) return tr("common.table.filtersOne", dictionary);
  return tr("common.table.filtersMany", dictionary, { count: String(count) });
}

/**
 * A list's filters on the page, over its rows (a list of cards, say). Its
 * title opens and closes it, says how many filters are applied, and clears
 * them; under it, the filters in named groups, all of the same width. They
 * are the table headers' own capsules, with an icon each.
 */
export function FilterPanel<T>({
  columns,
  groups,
  fields = [],
  quick,
  rows,
  filters,
  onFiltersChange,
  dictionary,
  label,
  storageKey,
  labels = {},
  icons = {},
  resting = {},
  showApplied = true,
  groupTitles = true,
  spans,
  collapsible = true,
}: Readonly<{
  columns: readonly BaseTableColumn<T>[];
  /** The filters by what they are about, in order. */
  groups: readonly FilterGroup[];
  /** Filters that are not one column's; a group's `keys` name them too. */
  fields?: readonly PanelField[];
  /**
   * The filter used most, beside the title with a control of its own, so it
   * is at hand with the panel closed too. Without a key, it is not counted
   * among the applied filters nor cleared with them.
   */
  quick?: { readonly key?: string; readonly control: ReactNode };
  rows: readonly T[];
  filters: TableFilters;
  onFiltersChange: (next: TableFilters) => void;
  /** The whole dictionary, for the filters' own words. */
  dictionary: I18nRecord;
  /** What the panel filters, for screen readers. */
  label: string;
  /** Where the browser remembers whether it is open. */
  storageKey: string;
  /** Shorter names than the columns', by key, where room is short. */
  labels?: Readonly<Record<string, string>>;
  /** Each filter's icon, by key. */
  icons?: Readonly<Record<string, Icon>>;
  /** The menus that choose something by default; clearing goes back to it. */
  resting?: RestingOptions;
  /**
   * Whether the title's line says how many filters are applied, with the
   * button that clears them. Without it, the quick filter has the whole line,
   * and the button is at the end of the open panel while there is something
   * to clear, so nothing on the line moves as filters come and go.
   */
  showApplied?: boolean;
  /** Whether each group has its name over it; its screen-reader label stays. */
  groupTitles?: boolean;
  /** Places of the grid a column's filter takes, by key; one when absent. */
  spans?: Readonly<Record<string, number>>;
  /**
   * Whether the panel has a title that opens and closes it. Without one the
   * panel is always open, and its first line is only the quick filter.
   */
  collapsible?: boolean;
}>) {
  const lang = useParams<{ lang?: string }>()?.lang;
  const [open, toggleOpen] = useOpen(storageKey);
  const bodyId = useId();
  const body = useRef<HTMLDivElement>(null);
  const byKey = new Map(columns.map((column) => [column.key, column]));
  const fieldByKey = new Map(fields.map((field) => [field.key, field]));
  const filterable = (keys: readonly string[]) =>
    keys.flatMap((key) => {
      const column = byKey.get(key);
      return column?.filter ? [column] : [];
    });
  const shown = groups.map((group) => ({
    ...group,
    columns: filterable(group.keys),
    fields: group.keys.flatMap((key) => fieldByKey.get(key) ?? []),
  }));
  const all = [
    ...filterable(quick?.key ? [quick.key] : []),
    ...shown.flatMap((group) => group.columns),
  ];
  const shownFields = shown.flatMap((group) => group.fields);
  const clearAll = () =>
    shownFields.reduce(
      (next, field) => field.clear(next),
      cleared(filters, all, resting)
    );
  const applied =
    all.filter((column) => isOn(column, filters, resting)).length +
    shownFields.reduce(
      (count, field) => count + field.chips(filters).length,
      0
    );

  const clearButton = (
    <>
      {/*
      Only there with something to clear: it opens out of nothing, as
      the dashboards list's add-tag button does on hover.
    */}
      <span
        aria-hidden={applied === 0}
        className={twMerge(
          "grid transition-[grid-template-columns,opacity,scale] duration-200 ease-out motion-reduce:transition-none",
          applied > 0
            ? "grid-cols-[1fr] scale-100 opacity-100"
            : "pointer-events-none grid-cols-[0fr] scale-75 opacity-0"
        )}
      >
        <span className="min-w-0 overflow-hidden">
          <button
            type="button"
            disabled={applied === 0}
            tabIndex={applied === 0 ? -1 : undefined}
            onClick={() => onFiltersChange(clearAll())}
            className="flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-blue-300 bg-blue-50 px-2 text-xs text-blue-700 hover:bg-blue-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-blue-700 dark:bg-blue-900/30 dark:text-blue-200 dark:hover:bg-blue-900/50"
          >
            <HiX aria-hidden className="h-3.5 w-3.5" />
            {tr("common.table.clearFilters", dictionary)}
          </button>
        </span>
      </span>
    </>
  );

  return (
    <div role="search" aria-label={label} className={PANEL_CLASS}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {collapsible && (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={bodyId}
            onClick={toggleOpen}
            className="flex h-7 items-center gap-2 rounded-md text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-white"
          >
            <HiChevronDown
              aria-hidden
              className={twMerge(
                "h-4 w-4 text-gray-500 transition-transform duration-200 ease-out motion-reduce:transition-none dark:text-gray-400",
                !open && "-rotate-90"
              )}
            />
            <span className="font-medium">
              {tr("common.table.filtersTitle", dictionary)}
            </span>
          </button>
        )}
        {quick && (
          <div className="order-last min-w-0 flex-1 basis-full xl:order-none xl:basis-0">
            {quick.control}
          </div>
        )}
        {/*
          How many are applied, at the end with the button that clears them:
          beside the title it grew and shrank as they changed, and moved the
          quick filter along.
        */}
        {showApplied && (
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <span
              aria-live="polite"
              className={twMerge(
                "whitespace-nowrap text-xs text-gray-500 dark:text-gray-400",
                applied > 0 &&
                  "rounded-full bg-blue-100 px-2 py-0.5 text-blue-800 dark:bg-blue-900/50 dark:text-blue-200"
              )}
            >
              {appliedLabel(applied, dictionary)}
            </span>
            {clearButton}
          </div>
        )}
      </div>
      <div
        id={bodyId}
        ref={body}
        hidden={collapsible && !open}
        className="flex"
      >
        <div className={twMerge(GRID_CLASS, "min-w-0 flex-1")}>
          {shown.map((group) => (
            <div
              key={group.id}
              role="group"
              aria-label={group.label}
              style={
                {
                  "--places": columnas(
                    group.joined
                      ? (group.span ?? 1)
                      : group.columns.reduce(
                          (places, column) =>
                            places + (spans?.[column.key] ?? 1),
                          0
                        ) +
                          group.fields.reduce(
                            (places, field) => places + (field.span ?? 1),
                            0
                          )
                  ),
                } as CSSProperties
              }
              className={GROUP_CLASS}
            >
              {groupTitles && (
                <span
                  aria-hidden
                  className="col-span-full text-[11px] font-medium uppercase leading-4 tracking-wide text-gray-500 dark:text-gray-400"
                >
                  {group.label}
                </span>
              )}
              {group.joined && group.columns.length === 2 ? (
                // Two filters as halves of one capsule.
                <div
                  style={{ gridColumn: `span ${columnas(group.span ?? 1)}` }}
                  className={twMerge(
                    CAPSULE_CLASS,
                    "relative grid min-w-0 grid-cols-2 items-center",
                    group.columns.some((column) =>
                      isOn(column, filters, resting)
                    ) && CAPSULE_ACTIVE_CLASS
                  )}
                >
                  {group.columns.map((column, index) => (
                    <div
                      key={column.key}
                      data-focus-key={column.key}
                      className={twMerge("min-w-0", index === 1 && "pl-0.5")}
                    >
                      <ColumnFilter
                        column={column}
                        on={isOn(column, filters, resting)}
                        label={labels[column.key] ?? column.label}
                        icon={icons[column.key]}
                        rows={rows}
                        filters={filters}
                        onFiltersChange={onFiltersChange}
                        dictionary={dictionary}
                        lang={lang}
                        bare
                      />
                    </div>
                  ))}
                  <span
                    aria-hidden
                    className="pointer-events-none absolute top-1/2 left-1/2 h-4 w-px -translate-x-1/2 -translate-y-1/2 bg-gray-300 dark:bg-gray-600"
                  />
                </div>
              ) : null}
              {group.keys.map((key) => {
                if (group.joined && group.columns.length === 2) {
                  // Its columns are in the capsule above; its fields go on.
                  if (byKey.get(key)?.filter) return null;
                }
                const column = byKey.get(key);
                const field = fieldByKey.get(key);
                if (column?.filter) {
                  return (
                    <div
                      key={key}
                      data-focus-key={key}
                      className="min-w-0"
                      style={{ gridColumn: `span ${columnas(spans?.[key] ?? 1)}` }}
                    >
                      <ColumnFilter
                        column={column}
                        on={isOn(column, filters, resting)}
                        label={labels[key] ?? column.label}
                        icon={icons[key]}
                        rows={rows}
                        filters={filters}
                        onFiltersChange={onFiltersChange}
                        dictionary={dictionary}
                        lang={lang}
                      />
                    </div>
                  );
                }
                if (!field) return null;
                return (
                  <div
                    key={key}
                    className="min-w-0"
                    style={{ gridColumn: `span ${columnas(field.span ?? 1)}` }}
                  >
                    {field.render({ filters, onFiltersChange })}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
        {/*
          Clearing, at the far right of the filters: its place opens beside
          them, pushing them aside a little, and it scales in; they have the
          whole line back when it goes.
        */}
        {!showApplied && (
          <span
            className={twMerge(
              "relative h-7 shrink-0 transition-[width,margin] duration-200 ease-out motion-reduce:transition-none",
              applied > 0 ? "ml-2 w-7" : "ml-0 w-0"
            )}
          >
            <button
              type="button"
              aria-label={tr("common.table.clearFilters", dictionary)}
              title={tr("common.table.clearFilters", dictionary)}
              aria-hidden={applied === 0}
              disabled={applied === 0}
              tabIndex={applied === 0 ? -1 : undefined}
              onClick={() => onFiltersChange(clearAll())}
              className={twMerge(
                "absolute inset-0 flex items-center justify-center rounded-full border border-blue-300 bg-blue-50 text-blue-700 transition-[scale,opacity] duration-200 ease-out hover:bg-blue-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 motion-reduce:transition-none dark:border-blue-700 dark:bg-blue-900/30 dark:text-blue-200 dark:hover:bg-blue-900/50",
                applied > 0
                  ? "scale-100 opacity-100"
                  : "pointer-events-none scale-0 opacity-0"
              )}
            >
              <HiX aria-hidden className="h-3.5 w-3.5" />
            </button>
          </span>
        )}
      </div>
    </div>
  );
}
