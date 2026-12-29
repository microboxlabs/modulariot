"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  HiOutlineArrowRight,
  HiOutlineBuildingOffice2,
  HiOutlineIdentification,
  HiOutlineMapPin,
  HiOutlineMagnifyingGlass,
  HiXMark,
} from "react-icons/hi2";
import type { IconType } from "react-icons";
import { twMerge } from "tailwind-merge";
import type {
  PanelChip,
  PanelField,
} from "@/features/common/components/base-table/filter-panel";
import {
  CAPSULE_ACTIVE_CLASS,
  CAPSULE_CLASS,
} from "@/features/common/components/base-table/table-styles";
import type { TableFilters } from "@/features/common/components/base-table/visible-rows";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import { termsOf } from "../model/local-filters";

/** The filter panel's keys for the two fields below. */
export const ROUTE_KEY = "route";
export const DRIVER_KEY = "driver_any";
export const TERMS_KEY = "terms";
const CARRIER_KEY = "carrier";

/** A driver's ID: digits, dots, a hyphen and a K, as "12.345.678-K". */
export function looksLikeRut(text: string): boolean {
  return /\d/.test(text) && /^[\d.\-kK\s]+$/.test(text);
}

/** What the driver field shows: the ID when there is one, else the name. */
export function driverText(filters: TableFilters): string {
  return filters.search.driver_rut?.trim()
    ? (filters.search.driver_rut ?? "")
    : (filters.search.driver ?? "");
}

/**
 * Typed into the driver field, `filters` with it as the ID the server
 * filters by, or as a name the list filters by over its rows.
 */
export function withDriverText(
  filters: TableFilters,
  text: string
): TableFilters {
  const rut = looksLikeRut(text);
  return {
    ...filters,
    search: {
      ...filters.search,
      driver_rut: rut ? text : "",
      driver: rut ? "" : text,
    },
  };
}

/** What the driver field shows, reads and writes. */
interface DriverField {
  readonly placeholder: string;
  readonly label: string;
  readonly text: (filters: TableFilters) => string;
  readonly write: (filters: TableFilters, text: string) => TableFilters;
}

/** `byId`: any ID, and no names, beside a column that searches them. */
function driverField(dict: I18nRecord, byId: boolean): DriverField {
  if (!byId) {
    return {
      placeholder: tr("symptoms.driver", dict),
      label: tr("symptoms.list.driver_filter", dict),
      text: driverText,
      write: withDriverText,
    };
  }
  const label = trDynamic("driver_id", dict.searchbar as I18nRecord);
  return {
    placeholder: label,
    label,
    text: ({ search }) => search.driver_rut ?? "",
    write: (filters, text) => ({
      ...filters,
      search: { ...filters.search, driver_rut: text },
    }),
  };
}

interface Half {
  readonly key: string;
  readonly icon: IconType;
  readonly value: string;
  /** What the half shows while empty. */
  readonly placeholder: string;
  /** What a screen reader calls it. */
  readonly label: string;
  readonly onChange: (value: string) => void;
}

/**
 * Two inputs in one capsule, half and half, a line between them: either, or
 * both, can be filled. Enter goes from the first to the second and ends on
 * the second; Backspace on an empty second goes back to the first.
 */
function SplitInputs({
  label,
  halves,
}: Readonly<{ label: string; halves: readonly [Half, Half] }>) {
  const id = useId();
  const on = halves.some((half) => half.value.trim() !== "");
  const input = (half: Half, index: number) => (
    <input
      id={`${id}-${index}`}
      type="search"
      data-focus-key={half.key}
      value={half.value}
      onChange={(event) => half.onChange(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Escape") half.onChange("");
        if (event.key === "Backspace" && index === 1 && !half.value) {
          event.preventDefault();
          const back = document.getElementById(
            `${id}-0`
          ) as HTMLInputElement | null;
          back?.focus();
          back?.setSelectionRange(back.value.length, back.value.length);
        }
        if (event.key === "Enter") {
          event.preventDefault();
          if (index === 0) document.getElementById(`${id}-1`)?.focus();
          else event.currentTarget.blur();
        }
      }}
      placeholder={half.placeholder}
      aria-label={half.label}
      className="h-full min-w-0 flex-1 bg-transparent text-xs text-gray-900 placeholder:text-gray-700 focus:outline-none group-focus-within/split:placeholder:text-gray-400 dark:text-white dark:placeholder:text-gray-200 [&::-webkit-search-cancel-button]:appearance-none"
    />
  );
  const icon = (half: Half) => (
    <half.icon
      aria-hidden
      className="h-3.5 w-3.5 shrink-0 text-gray-500 transition-colors group-focus-within/half:text-gray-700 dark:text-gray-400 dark:group-focus-within/half:text-gray-200"
    />
  );
  return (
    <fieldset
      aria-label={label}
      className={twMerge(
        CAPSULE_CLASS,
        "group/split relative grid w-full min-w-0 grid-cols-2 items-center px-2.5 focus-within:border-blue-500 focus-within:ring-1 focus-within:ring-blue-500 dark:focus-within:border-blue-400 dark:focus-within:ring-blue-400",
        on && CAPSULE_ACTIVE_CLASS
      )}
    >
      <div className="group/half flex min-w-0 items-center gap-1.5">
        {icon(halves[0])}
        {input(halves[0], 0)}
      </div>
      <span
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-1/2 h-4 w-px -translate-x-1/2 -translate-y-1/2 bg-gray-300 dark:bg-gray-600"
      />
      <div className="group/half flex min-w-0 items-center gap-1.5 pl-2.5">
        {icon(halves[1])}
        {input(halves[1], 1)}
      </div>
    </fieldset>
  );
}

/** Origin and destination, either or both. */
function RouteInputs({
  filters,
  onFiltersChange,
  dict,
}: Readonly<{
  filters: TableFilters;
  onFiltersChange: (next: TableFilters) => void;
  dict: I18nRecord;
}>) {
  const bar = (key: string) => trDynamic(key, dict.searchbar as I18nRecord);
  const half = (key: "origin" | "destination", icon: IconType): Half => ({
    key,
    icon,
    value: filters.search[key] ?? "",
    placeholder: bar(key),
    label: bar(key),
    onChange: (value) =>
      onFiltersChange({
        ...filters,
        search: { ...filters.search, [key]: value },
      }),
  });
  return (
    <SplitInputs
      label={tr("symptoms.list.route_filter", dict)}
      halves={[
        half("origin", HiOutlineMapPin),
        half("destination", HiOutlineArrowRight),
      ]}
    />
  );
}

/** The driver and the carrier. */
function PeopleInputs({
  filters,
  onFiltersChange,
  dict,
  driver,
}: Readonly<{
  filters: TableFilters;
  onFiltersChange: (next: TableFilters) => void;
  dict: I18nRecord;
  driver: DriverField;
}>) {
  return (
    <SplitInputs
      label={tr("symptoms.list.people_filter", dict)}
      halves={[
        {
          key: DRIVER_KEY,
          icon: HiOutlineIdentification,
          value: driver.text(filters),
          placeholder: driver.placeholder,
          label: driver.label,
          onChange: (text) => onFiltersChange(driver.write(filters, text)),
        },
        {
          key: CARRIER_KEY,
          icon: HiOutlineBuildingOffice2,
          value: filters.search.carrier ?? "",
          placeholder: tr("symptoms.list.carrier_short", dict),
          label: tr("symptoms.list.carrier_filter", dict),
          onChange: (text) =>
            onFiltersChange({
              ...filters,
              search: { ...filters.search, carrier: text },
            }),
        },
      ]}
    />
  );
}

/**
 * Plates and trips typed one after another, each a chip: a row shows when it
 * carries any of them, the ones with the most first.
 */
function TermsInput({
  filters,
  onFiltersChange,
  dict,
}: Readonly<{
  filters: TableFilters;
  onFiltersChange: (next: TableFilters) => void;
  dict: I18nRecord;
}>) {
  const terms = termsOf(filters.search.terms);
  const [draft, setDraft] = useState("");
  const scroller = useRef<HTMLDivElement>(null);
  const label = tr("symptoms.list.terms_filter", dict);

  const write = (next: readonly string[]) =>
    onFiltersChange({
      ...filters,
      search: { ...filters.search, terms: next.join(",") },
    });
  /** The draft as a term, when it has text. */
  const commit = () => {
    const text = draft.replaceAll(",", " ").trim();
    setDraft("");
    if (text) write(termsOf([...terms, text].join(",")));
  };

  // The newest chip stays in sight.
  useEffect(() => {
    if (scroller.current) {
      scroller.current.scrollLeft = scroller.current.scrollWidth;
    }
  }, [terms.length]);

  return (
    <fieldset
      aria-label={tr("symptoms.list.terms_group", dict)}
      className={twMerge(
        CAPSULE_CLASS,
        "flex w-full min-w-0 items-center gap-1.5 px-2.5 focus-within:border-blue-500 focus-within:ring-1 focus-within:ring-blue-500 dark:focus-within:border-blue-400 dark:focus-within:ring-blue-400",
        terms.length > 0 && CAPSULE_ACTIVE_CLASS
      )}
    >
      <HiOutlineMagnifyingGlass
        aria-hidden
        className="h-3.5 w-3.5 shrink-0 text-gray-500 dark:text-gray-400"
      />
      <div
        ref={scroller}
        className="flex h-full min-w-0 flex-1 items-center gap-1 overflow-x-auto [scrollbar-width:none]! [&::-webkit-scrollbar]:hidden"
      >
        {terms.map((term) => (
          <span
            key={term}
            className="flex shrink-0 items-center gap-0.5 rounded-full bg-gray-200 py-px pr-0.5 pl-2 text-xs text-gray-900 dark:bg-gray-600 dark:text-white"
          >
            <span className="max-w-24 truncate">{term}</span>
            <button
              type="button"
              tabIndex={-1}
              aria-label={tr("symptoms.list.terms_remove", dict, { term })}
              onClick={() => write(terms.filter((other) => other !== term))}
              className="flex h-4 w-4 items-center justify-center rounded-full text-gray-600 hover:bg-gray-300 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-gray-500 dark:hover:text-white"
            >
              <HiXMark aria-hidden className="h-3 w-3" />
            </button>
          </span>
        ))}
        <input
          type="search"
          data-focus-key={TERMS_KEY}
          value={draft}
          onChange={(event) => {
            const text = event.target.value;
            // A comma ends a term, as Enter does.
            if (text.includes(",")) {
              setDraft(text);
              const parts = text.split(",");
              const last = parts.pop() ?? "";
              const done = parts.map((part) => part.trim()).filter(Boolean);
              if (done.length > 0)
                write(termsOf([...terms, ...done].join(",")));
              setDraft(last);
            } else setDraft(text);
          }}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              if (draft.trim()) commit();
              else event.currentTarget.blur();
            } else if (event.key === "Escape") setDraft("");
            else if (event.key === "Backspace" && !draft && terms.length > 0) {
              event.preventDefault();
              write(terms.slice(0, -1));
            }
          }}
          placeholder={terms.length > 0 ? "" : label}
          aria-label={label}
          className="h-full min-w-12 flex-1 bg-transparent text-xs text-gray-900 placeholder:text-gray-700 focus:outline-none focus:placeholder:text-gray-400 dark:text-white dark:placeholder:text-gray-200 [&::-webkit-search-cancel-button]:appearance-none"
        />
      </div>
    </fieldset>
  );
}

/**
 * The panel's fields of the symptoms list: origin and destination in one
 * element, and the driver in one input, by ID or name unless `driverById`.
 */
export function symptomPanelFields(
  dict: I18nRecord,
  { driverById = false }: Readonly<{ driverById?: boolean }> = {}
): PanelField[] {
  const bar = (key: string) => trDynamic(key, dict.searchbar as I18nRecord);
  const people = driverField(dict, driverById);
  const label = tr("symptoms.list.terms_filter", dict);
  const carrierLabel = tr("symptoms.list.carrier_short", dict);
  return [
    {
      key: ROUTE_KEY,
      // origin and destination share a place and a half with the driver's
      span: 1.5,
      chips: ({ search }) =>
        (["origin", "destination"] as const).flatMap<PanelChip>((key) => {
          const text = (search[key] ?? "").trim();
          return text ? [{ id: key, label: bar(key), text, focus: key }] : [];
        }),
      clear: (filters) => ({
        ...filters,
        search: { ...filters.search, origin: "", destination: "" },
      }),
      render: (props) => <RouteInputs {...props} dict={dict} />,
    },
    {
      key: TERMS_KEY,
      chips: ({ search }) =>
        termsOf(search.terms).map<PanelChip>((term) => ({
          id: `${TERMS_KEY}:${term}`,
          label,
          text: term,
          focus: TERMS_KEY,
        })),
      clear: (filters) => ({
        ...filters,
        search: { ...filters.search, terms: "" },
      }),
      render: (props) => <TermsInput {...props} dict={dict} />,
    },
    {
      key: DRIVER_KEY,
      span: 1.5,
      chips: (filters) => {
        const driver = people.text(filters).trim();
        const carrier = (filters.search.carrier ?? "").trim();
        return [
          ...(driver
            ? [
                {
                  id: DRIVER_KEY,
                  label: people.placeholder,
                  text: driver,
                  focus: DRIVER_KEY,
                },
              ]
            : []),
          ...(carrier
            ? [
                {
                  id: CARRIER_KEY,
                  label: carrierLabel,
                  text: carrier,
                  focus: CARRIER_KEY,
                },
              ]
            : []),
        ];
      },
      clear: (filters) => {
        const rest = people.write(filters, "");
        return { ...rest, search: { ...rest.search, carrier: "" } };
      },
      render: (props) => (
        <PeopleInputs {...props} dict={dict} driver={people} />
      ),
    },
  ];
}
