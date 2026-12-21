"use client";

import { useMemo } from "react";
import { useCurrencies } from "./products-api";
import { formatAmount } from "./products-view";
import type { CurrencyDecimals } from "./products-form";

/** Formats amounts with each currency's decimals, once the currencies are loaded. */
export function useAmountFormat(lang: string): {
  readonly decimals: CurrencyDecimals;
  readonly format: (amount: number, currency: string | null) => string;
} {
  const { currencies } = useCurrencies();
  return useMemo(() => {
    const decimals = new Map(
      currencies.map((currency) => [currency.code, currency.decimals])
    );
    return {
      decimals,
      format: (amount: number, currency: string | null) =>
        formatAmount(
          amount,
          currency,
          lang,
          currency === null ? undefined : decimals.get(currency)
        ),
    };
  }, [currencies, lang]);
}
