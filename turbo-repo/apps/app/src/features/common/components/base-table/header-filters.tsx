"use client";

/**
 * The headers that filter, as in the dashboards' list. They are drawn as
 * capsules as wide as their column, the name inside and, at the right end, what
 * they do: a magnifier for a search, a chevron for a menu, a calendar for a
 * date range. Sorting is the small arrow at the left end.
 */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import {
  HiArrowDown,
  HiArrowUp,
  HiCheck,
  HiChevronDown,
  HiOutlineCalendar,
  HiOutlineSearch,
  HiOutlineSwitchVertical,
  HiX,
} from "react-icons/hi";
import { twMerge } from "tailwind-merge";
import { useDismiss } from "@/features/common/hooks/use-dismiss";
import TimeRangePicker from "@/features/dashboard/components/dashboard-filter-bar/time-range-picker";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { formatDateRange, type DateRange } from "./date-range";
import {
  CAPSULE_ACTIVE_CLASS,
  CAPSULE_BARE_ACTIVE_CLASS,
  CAPSULE_BARE_CLASS,
  CAPSULE_CLASS,
} from "./table-styles";

/** Where a capsule's leading button sits: inside it, on the left. */
export function LeadingSlot({ children }: Readonly<{ children: ReactNode }>) {
  return <span className="absolute left-1 z-10 flex">{children}</span>;
}

/** About the tallest a header's menu gets. */
const MENU_ROOM = 232;

/**
 * Where an open menu's button is on screen, followed as the page and the table
 * scroll, and whether the menu fits better above it.
 */
export function useMenuPlace(
  button: RefObject<HTMLElement | null>,
  open: boolean
): { over: CSSProperties; above: boolean } | null {
  const [place, setPlace] = useState<{
    over: CSSProperties;
    above: boolean;
  } | null>(null);
  useLayoutEffect(() => {
    if (!open) {
      setPlace(null);
      return;
    }
    const measure = () => {
      const box = button.current?.getBoundingClientRect();
      if (!box) return;
      const below = window.innerHeight - box.bottom;
      setPlace({
        over: {
          top: box.top,
          left: box.left,
          width: box.width,
          height: box.height,
        },
        above: below < MENU_ROOM && box.top > below,
      });
    };
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [button, open]);
  return place;
}

/** A header button that opens a small menu under it. */
function HeaderMenu({
  label,
  button,
  active = false,
  align = "left",
  buttonClassName,
  className,
  menuClassName,
  children,
}: Readonly<{
  label: string;
  button: ReactNode;
  active?: boolean;
  align?: "left" | "right";
  /** Replaces the plain look, e.g. with a capsule's. */
  buttonClassName?: string;
  /** For the wrapper, e.g. to fill its column. */
  className?: string;
  /** For the menu, e.g. to take the button's width. */
  menuClassName?: string;
  children: (close: () => void) => ReactNode;
}>) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(root, open, close, menu);
  const place = useMenuPlace(root, open);
  const trigger = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const panel = menu.current?.firstElementChild;
    if (!(panel instanceof HTMLElement)) return;
    panel.style.translate = "";
    const rect = panel.getBoundingClientRect();
    const offset = Math.max(
      -rect.left,
      Math.min(0, window.innerWidth - rect.right)
    );
    panel.style.translate = `${offset}px`;
  }, [place]);
  // Opened from the keyboard, the menu takes the focus: it is not next in line.
  const fromKeys = useRef(false);
  useEffect(() => {
    if (!open || !place || !fromKeys.current) return;
    fromKeys.current = false;
    menu.current?.querySelector<HTMLElement>("input, select, button")?.focus();
  }, [open, place]);
  return (
    <div ref={root} className={twMerge("relative", className)}>
      <button
        ref={trigger}
        type="button"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(event) => {
          fromKeys.current = event.detail === 0;
          setOpen((current) => !current);
        }}
        className={twMerge(
          "inline-flex h-7 items-center gap-1 rounded px-1.5 text-sm font-medium transition-colors",
          "text-gray-700 hover:bg-gray-200 dark:text-gray-300 dark:hover:bg-gray-700",
          active && "text-blue-700 dark:text-blue-300",
          buttonClassName
        )}
      >
        {button}
      </button>
      {open &&
        place &&
        createPortal(
          // Over the button, in the page's body: the table scrolls in its
          // own box, which would cut off a menu taller than its rows.
          <div
            ref={menu}
            className="pointer-events-none fixed z-[900]"
            style={place.over}
          >
            <div
              role="menu"
              onKeyDown={(event) => {
                if (event.key === "Tab") {
                  const controls = event.currentTarget.querySelectorAll(
                    "input:enabled, select:enabled, button:enabled"
                  );
                  const edge = event.shiftKey ? 0 : controls.length - 1;
                  if (event.target !== controls[edge]) return;
                } else if (event.key !== "Escape") return;
                trigger.current?.focus();
                close();
              }}
              style={{ maxWidth: "100vw" }}
              aria-label={label}
              className={twMerge(
                "pointer-events-auto absolute min-w-[min(12rem,100vw)] rounded-md border border-gray-200 bg-white py-1 text-sm font-normal shadow-lg dark:border-gray-700 dark:bg-gray-800",
                place.above ? "bottom-full mb-1" : "top-full mt-1",
                align === "right" ? "right-0" : "left-0",
                menuClassName
              )}
            >
              {children(close)}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}

function CheckItem({
  label,
  checked,
  onToggle,
}: Readonly<{ label: string; checked: boolean; onToggle: () => void }>) {
  return (
    <button
      type="button"
      role="menuitemcheckbox"
      aria-checked={checked}
      onClick={onToggle}
      className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-700"
    >
      <span
        className={twMerge(
          "flex h-4 w-4 shrink-0 items-center justify-center rounded border",
          checked
            ? "border-blue-600 bg-blue-600 text-white"
            : "border-gray-300 dark:border-gray-600"
        )}
      >
        {checked && <HiCheck className="h-3 w-3" />}
      </span>
      <span className="truncate" title={label}>
        {label}
      </span>
    </button>
  );
}

/** From how many options the menu offers a search over them. */
const SEARCH_FROM = 8;

/** A field inside a header's menu: a darker well than the menu. */
const MENU_FIELD_CLASS =
  "h-8 w-full min-w-0 rounded-md border border-gray-300 bg-white px-2 text-sm font-normal text-gray-900 placeholder:text-gray-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 dark:border-gray-600 dark:bg-gray-900 dark:text-white dark:focus:border-blue-400 dark:focus:ring-blue-400 [&::-webkit-search-cancel-button]:appearance-none";

/** Adds `value` to the filter, or takes it out. */
function toggled(values: readonly string[], value: string): string[] {
  return values.includes(value)
    ? values.filter((v) => v !== value)
    : [...values, value];
}

/** A header that filters by the values its column has, chosen in a menu. */
export function OptionsFilter({
  label,
  labels,
  options,
  selected,
  onChange,
  leading,
  align,
  menuClassName = "w-full min-w-0",
  optionLabel = (value) => value,
  active,
  searchLabel,
  noMatchesLabel,
  bare = false,
  single = false,
}: Readonly<{
  /** Half of a capsule that holds two: no border or ground of its own. */
  bare?: boolean;
  /** The column's name, as the capsule reads. */
  label: string;
  labels: {
    /** "Filter by tag". */
    filter: string;
    clear: string;
    /** In the menu when the column has no values. */
    noOptions: string;
  };
  options: readonly string[];
  selected: readonly string[];
  onChange: (selected: string[]) => void;
  /** A small button inside the capsule, on its left, e.g. to sort. */
  leading?: ReactNode;
  /** The side of the capsule the menu lines up with. */
  align?: "left" | "right";
  /** As wide as the capsule that opens it when absent; long values are cut short. */
  menuClassName?: string;
  /**
   * Whether it reads as filtering: blue, with how many are chosen. Anything
   * chosen, when absent; a menu with a default choice is not filtering while
   * it keeps it.
   */
  active?: boolean;
  /** What an option reads, when it is not its value: a code's name. */
  optionLabel?: (value: string) => string;
  /**
   * With many options, a field at the top of the menu that narrows them;
   * this is its name. None when absent.
   */
  searchLabel?: string;
  /** In the menu when the search matches no option. */
  noMatchesLabel?: string;
  /** One choice at a time: the capsule reads it, choosing replaces it. */
  single?: boolean;
}>) {
  const count = selected.length;
  const filtering = active ?? count > 0;
  const [query, setQuery] = useState("");
  const searching = Boolean(searchLabel) && options.length > SEARCH_FROM;
  const needle = query.trim().toLowerCase();
  const shown =
    searching && needle
      ? options.filter((option) =>
          optionLabel(option).toLowerCase().includes(needle)
        )
      : options;
  return (
    <div className="relative flex w-full items-center">
      {leading && <LeadingSlot>{leading}</LeadingSlot>}
      <HeaderMenu
        label={labels.filter}
        align={align}
        active={filtering}
        className="w-full"
        menuClassName={twMerge("max-h-56 overflow-y-auto", menuClassName)}
        buttonClassName={twMerge(
          bare ? CAPSULE_BARE_CLASS : CAPSULE_CLASS,
          "w-full gap-1.5 pl-3 pr-2",
          leading && "pl-6.5",
          filtering && (bare ? CAPSULE_BARE_ACTIVE_CLASS : CAPSULE_ACTIVE_CLASS)
        )}
        button={
          <>
            <span className="truncate">
              {single && count > 0 ? optionLabel(selected[0]) : label}
            </span>
            {!single && filtering && count > 0 && (
              <span className="rounded-full bg-blue-600 px-1.5 text-xs text-white">
                {count}
              </span>
            )}
            <HiChevronDown aria-hidden className="ml-auto h-4 w-4 shrink-0" />
          </>
        }
      >
        {() => (
          <>
            {searching && (
              <div className="px-2 pt-1 pb-1.5">
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={searchLabel}
                  aria-label={searchLabel}
                  className={MENU_FIELD_CLASS}
                />
              </div>
            )}
            {options.length === 0 && (
              <p className="px-3 py-1.5 text-gray-500 dark:text-gray-400">
                {labels.noOptions}
              </p>
            )}
            {options.length > 0 && shown.length === 0 && (
              <p className="px-3 py-1.5 text-gray-500 dark:text-gray-400">
                {noMatchesLabel ?? labels.noOptions}
              </p>
            )}
            {shown.map((option) => (
              <CheckItem
                key={option}
                label={optionLabel(option)}
                checked={selected.includes(option)}
                onToggle={() =>
                  onChange(
                    single
                      ? selected.includes(option)
                        ? []
                        : [option]
                      : toggled(selected, option)
                  )
                }
              />
            ))}
            {count > 0 && (
              <button
                type="button"
                role="menuitem"
                onClick={() => onChange([])}
                className="mt-1 w-full border-t border-gray-100 px-3 py-1.5 text-left text-blue-700 hover:bg-gray-100 dark:border-gray-700 dark:text-blue-300 dark:hover:bg-gray-700"
              >
                {labels.clear}
              </button>
            )}
          </>
        )}
      </HeaderMenu>
    </div>
  );
}

/**
 * A header that is also the search: a capsule that reads the column's name
 * with a magnifier at its end until typed in, then filters by what was typed.
 */
export function SearchFilter({
  labels,
  value,
  onChange,
  placeholder,
  leading,
}: Readonly<{
  labels: {
    /** "Search by name". */
    search: string;
    clear: string;
  };
  value: string;
  onChange: (value: string) => void;
  /** The column's name, as the capsule reads while empty. */
  placeholder: string;
  /** A small button inside the capsule, on its left, e.g. to sort. */
  leading?: ReactNode;
}>) {
  return (
    <div className="flex min-w-0 flex-1 items-center">
      <div className="relative flex w-full min-w-0 items-center">
        {leading && <LeadingSlot>{leading}</LeadingSlot>}
        <input
          type="search"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") onChange("");
          }}
          placeholder={placeholder}
          aria-label={labels.search}
          className={twMerge(
            CAPSULE_CLASS,
            "w-full min-w-0 py-0 pl-3 pr-8 text-gray-900 dark:text-white",
            leading && "pl-6.5",
            "placeholder:text-gray-700 dark:placeholder:text-gray-200",
            "focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 focus:placeholder:text-gray-400",
            // Typing in it: the page's darker background, to stand out.
            "focus:bg-white dark:focus:border-blue-400 dark:focus:bg-gray-900 dark:focus:ring-blue-400",
            // The browser's own clear button; this one matches the header.
            "[&::-webkit-search-cancel-button]:appearance-none"
          )}
        />
        {value ? (
          <button
            type="button"
            aria-label={labels.clear}
            title={labels.clear}
            onClick={() => onChange("")}
            className="absolute right-1.5 rounded-full p-0.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-700 dark:hover:text-gray-200"
          >
            <HiX className="h-4 w-4" />
          </button>
        ) : (
          <HiOutlineSearch
            aria-hidden
            className="pointer-events-none absolute right-2.5 h-4 w-4 text-gray-500 dark:text-gray-400"
          />
        )}
      </div>
    </div>
  );
}

const SORT_ICONS = {
  off: HiOutlineSwitchVertical,
  asc: HiArrowUp,
  desc: HiArrowDown,
} as const;

export type SortDirection = keyof typeof SORT_ICONS;

/** The small arrow inside a header, on its left, that orders the rows by it. */
export function SortButton({
  label,
  direction,
  onClick,
}: Readonly<{
  /** What it is sorted by now, or would be: "Sort by name". */
  label: string;
  direction: SortDirection;
  onClick: () => void;
}>) {
  const Icon = SORT_ICONS[direction];
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      data-sort={direction}
      onClick={onClick}
      className={twMerge(
        "flex h-5 w-5 items-center justify-center rounded-full transition-colors",
        direction === "off"
          ? "text-gray-500 hover:bg-gray-200 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-gray-100"
          : "bg-blue-100 text-blue-700 hover:bg-blue-200 dark:bg-blue-900/50 dark:text-blue-300 dark:hover:bg-blue-900"
      )}
    >
      <Icon aria-hidden className="h-3.5 w-3.5" />
    </button>
  );
}

/**
 * A header that filters by date: it opens the dashboards' own date range
 * picker. While filtering it turns blue, shows the range, and swaps its
 * calendar for a button that drops it.
 */
export function DateFilter({
  label,
  labels,
  dictionary,
  range,
  onChange,
  leading,
  lang,
  bare = false,
}: Readonly<{
  /** Half of a capsule that holds two: no border or ground of its own. */
  bare?: boolean;
  /** The column's name, as the capsule reads without a range. */
  label: string;
  labels: {
    /** "Filter by creation date". */
    filter: string;
    clear: string;
  };
  /** The page's language, for the chosen range's dates. */
  lang?: string;
  /** The whole dictionary, for the picker's own words. */
  dictionary: I18nRecord;
  range: DateRange | null;
  onChange: (range: DateRange | null) => void;
  /** A small button inside the capsule, on its left, e.g. to sort. */
  leading?: ReactNode;
}>) {
  const active = range !== null;
  return (
    <div className="relative flex w-full items-center">
      {leading && <LeadingSlot>{leading}</LeadingSlot>}
      <TimeRangePicker
        fullWidth
        mode="date"
        ranges="date"
        dictionary={dictionary}
        from={range?.from}
        to={range?.to}
        onDateChange={(from, to) => onChange({ from, to })}
        trigger={{
          label: labels.filter,
          className: twMerge(
            bare ? CAPSULE_BARE_CLASS : CAPSULE_CLASS,
            "flex w-full items-center gap-1.5 pl-3 pr-2.5",
            leading && "pl-6.5",
            active && (bare ? CAPSULE_BARE_ACTIVE_CLASS : CAPSULE_ACTIVE_CLASS)
          ),
          content: (
            <>
              {/* The chosen range in place of the label, once there is one. */}
              <span className="truncate">
                {range ? formatDateRange(range, lang) : label}
              </span>
              {/* With an icon of its own on the left, this one would be a second. */}
              {!leading && (
                <HiOutlineCalendar
                  aria-hidden
                  className={twMerge(
                    "ml-auto h-4 w-4 shrink-0 text-gray-500 dark:text-gray-400",
                    // The clear button sits here instead.
                    active && "invisible"
                  )}
                />
              )}
            </>
          ),
        }}
      />
      {active && (
        <button
          type="button"
          aria-label={labels.clear}
          title={labels.clear}
          onClick={() => onChange(null)}
          className="absolute right-1.5 rounded-full p-0.5 text-blue-600 hover:bg-blue-100 hover:text-blue-800 dark:text-blue-300 dark:hover:bg-blue-900/50 dark:hover:text-blue-100"
        >
          <HiX className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

/** How a number filter compares: equal to, over, under, or between two. */
export type NumberOperator = "equals" | "gt" | "lt" | "between";

/** A number filter as typed: the bounds stay text until there is a number. */
export interface NumberCondition {
  readonly operator: NumberOperator;
  /** The value, or the lower bound of "between". */
  readonly first: string;
  /** The upper bound of "between". */
  readonly second: string;
}

/** How long typing waits before it filters. */
const TYPING_DELAY = 300;

/** The menu of a number filter: the comparison and the value(s). */
function NumberMenu({
  labels,
  condition,
  onChange,
}: Readonly<{
  labels: NumberFilterLabels;
  condition: NumberCondition | null;
  onChange: (condition: NumberCondition) => void;
}>) {
  const [draft, setDraft] = useState<NumberCondition>(
    condition ?? { operator: "equals", first: "", second: "" }
  );
  // Typing waits for a pause; closing the menu sends what is still waiting.
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const waiting = useRef<NumberCondition | null>(null);
  const send = useRef(onChange);
  send.current = onChange;
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      if (waiting.current) send.current(waiting.current);
    },
    []
  );
  const change = (next: NumberCondition) => {
    setDraft(next);
    waiting.current = next;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      waiting.current = null;
      send.current(next);
    }, TYPING_DELAY);
  };
  const between = draft.operator === "between";
  return (
    <div className="flex flex-col gap-2 px-2 py-1.5">
      <select
        aria-label={labels.operator}
        value={draft.operator}
        onChange={(event) =>
          change({ ...draft, operator: event.target.value as NumberOperator })
        }
        className={MENU_FIELD_CLASS}
      >
        <option value="equals">{labels.equals}</option>
        <option value="gt">{labels.greaterThan}</option>
        <option value="lt">{labels.lessThan}</option>
        <option value="between">{labels.between}</option>
      </select>
      <div className="flex gap-2">
        <input
          type="number"
          value={draft.first}
          aria-label={between ? labels.min : labels.value}
          placeholder={between ? labels.min : labels.value}
          onChange={(event) => change({ ...draft, first: event.target.value })}
          className={MENU_FIELD_CLASS}
        />
        {between && (
          <input
            type="number"
            value={draft.second}
            aria-label={labels.max}
            placeholder={labels.max}
            onChange={(event) =>
              change({ ...draft, second: event.target.value })
            }
            className={MENU_FIELD_CLASS}
          />
        )}
      </div>
    </div>
  );
}

export interface NumberFilterLabels {
  /** "Filter by weight". */
  readonly filter: string;
  readonly clear: string;
  readonly operator: string;
  readonly equals: string;
  readonly greaterThan: string;
  readonly lessThan: string;
  readonly between: string;
  readonly value: string;
  readonly min: string;
  readonly max: string;
}

/**
 * A header that filters by number: a capsule with a chevron that opens the
 * comparison (equal to, over, under, between) and its values. While filtering
 * it turns blue, reads the condition, and swaps its chevron for a button that
 * drops it, as the date header does.
 */
export function NumberFilter({
  label,
  labels,
  condition,
  summary,
  onChange,
  leading,
  align,
}: Readonly<{
  /** The column's name, as the capsule reads. */
  label: string;
  labels: NumberFilterLabels;
  /** The condition being filtered by, or null. */
  condition: NumberCondition | null;
  /** What the capsule reads while filtering, after the name: "> 10". */
  summary?: string;
  onChange: (condition: NumberCondition | null) => void;
  /** A small button inside the capsule, on its left, e.g. to sort. */
  leading?: ReactNode;
  align?: "left" | "right";
}>) {
  const active = condition !== null;
  return (
    <div className="relative flex w-full items-center">
      {leading && <LeadingSlot>{leading}</LeadingSlot>}
      <HeaderMenu
        label={labels.filter}
        align={align}
        active={active}
        className="w-full"
        menuClassName="w-64"
        buttonClassName={twMerge(
          CAPSULE_CLASS,
          "w-full gap-1.5 pl-3 pr-2",
          leading && "pl-6.5",
          active && CAPSULE_ACTIVE_CLASS
        )}
        button={
          <>
            <span className="truncate">
              {active && summary ? `${label} ${summary}` : label}
            </span>
            <HiChevronDown
              aria-hidden
              className={twMerge(
                "ml-auto h-4 w-4 shrink-0",
                // The clear button sits here instead.
                active && "invisible"
              )}
            />
          </>
        }
      >
        {() => (
          <NumberMenu
            labels={labels}
            condition={condition}
            onChange={onChange}
          />
        )}
      </HeaderMenu>
      {active && (
        <button
          type="button"
          aria-label={labels.clear}
          title={labels.clear}
          onClick={() => onChange(null)}
          className="absolute right-1.5 rounded-full p-0.5 text-blue-600 hover:bg-blue-100 hover:text-blue-800 dark:text-blue-300 dark:hover:bg-blue-900/50 dark:hover:text-blue-100"
        >
          <HiX className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
