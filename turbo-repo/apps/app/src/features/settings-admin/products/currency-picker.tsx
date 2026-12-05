"use client";

import { useMemo, useState } from "react";
import {
  Combobox,
  ComboboxButton,
  ComboboxInput,
  ComboboxOption,
  ComboboxOptions,
} from "@headlessui/react";
import { HiCheck, HiChevronDown } from "react-icons/hi";
import type { Currency } from "./products.types";

function folded(text: string): string {
  return text
    .normalize("NFD")
    .replaceAll(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

/** The currency's name in the page language, or the platform's English name. */
export function currencyName(currency: Currency, lang: string): string {
  try {
    return (
      new Intl.DisplayNames([lang], { type: "currency" }).of(currency.code) ??
      currency.name
    );
  } catch {
    return currency.name;
  }
}

/** The currencies whose code or names contain every word of `query`, accents ignored. */
export function matchCurrencies(
  currencies: readonly Currency[],
  query: string,
  lang: string
): Currency[] {
  const words = folded(query).split(/\s+/).filter(Boolean);
  return currencies.filter((currency) => {
    const text = folded(
      `${currency.code} ${currency.name} ${currencyName(currency, lang)}`
    );
    return words.every((word) => text.includes(word));
  });
}

interface CurrencyPickerProps {
  readonly id: string;
  readonly currencies: readonly Currency[];
  readonly lang: string;
  readonly value: string;
  readonly onChange: (code: string) => void;
  readonly placeholder: string;
  readonly noMatches: string;
  readonly disabled?: boolean;
  readonly invalid?: boolean;
  readonly ariaLabel?: string;
  readonly describedBy?: string;
}

/** A currency chosen from the platform's list, searched by code or name. */
export default function CurrencyPicker({
  id,
  currencies,
  lang,
  value,
  onChange,
  placeholder,
  noMatches,
  disabled = false,
  invalid = false,
  ariaLabel,
  describedBy,
}: CurrencyPickerProps) {
  const [query, setQuery] = useState("");
  const matches = useMemo(
    () => matchCurrencies(currencies, query, lang),
    [currencies, query, lang]
  );
  const selected = currencies.find((currency) => currency.code === value);
  const border = invalid
    ? "border-red-500 focus:border-red-500 focus:ring-red-500 dark:border-red-500"
    : "border-gray-300 focus:border-blue-500 focus:ring-blue-500 dark:border-gray-600";

  return (
    <Combobox
      value={value}
      onChange={(code: string | null) => onChange(code ?? "")}
      onClose={() => setQuery("")}
      disabled={disabled}
      immediate
    >
      <div className="relative">
        <ComboboxInput
          id={id}
          aria-label={ariaLabel}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          placeholder={placeholder}
          autoComplete="off"
          title={selected ? currencyName(selected, lang) : undefined}
          displayValue={(code: string) => code}
          onChange={(e) => setQuery(e.target.value)}
          className={`w-full rounded-lg border bg-gray-50 py-2.5 pl-3 pr-9 text-sm uppercase text-gray-900 placeholder:normal-case disabled:cursor-not-allowed disabled:opacity-50 dark:bg-gray-700 dark:text-white ${border}`}
        />
        <ComboboxButton className="absolute inset-y-0 right-0 flex items-center pr-3 text-gray-400">
          <HiChevronDown aria-hidden className="h-4 w-4" />
        </ComboboxButton>
      </div>
      <ComboboxOptions
        anchor="bottom start"
        className="z-[1000] max-h-72 w-[max(var(--input-width),16rem)] overflow-y-auto rounded-lg border border-gray-200 bg-white py-1 text-sm shadow-lg [--anchor-gap:4px] empty:invisible dark:border-gray-600 dark:bg-gray-700"
      >
        {matches.map((currency) => (
          <ComboboxOption
            key={currency.code}
            value={currency.code}
            className="group flex cursor-default items-center gap-3 px-3 py-2 data-[focus]:bg-gray-100 dark:data-[focus]:bg-gray-600"
          >
            <span className="w-10 shrink-0 font-semibold tabular-nums text-gray-900 dark:text-white">
              {currency.code}
            </span>
            <span className="min-w-0 flex-1 truncate text-gray-600 dark:text-gray-300">
              {currencyName(currency, lang)}
            </span>
            <HiCheck className="invisible h-4 w-4 shrink-0 text-blue-600 group-data-[selected]:visible" />
          </ComboboxOption>
        ))}
        {matches.length === 0 && (
          <p className="px-3 py-2 text-xs text-gray-500 dark:text-gray-400">
            {noMatches}
          </p>
        )}
      </ComboboxOptions>
    </Combobox>
  );
}
