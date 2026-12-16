package com.microboxlabs.miot.core.product;

import java.util.Comparator;
import java.util.Currency;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * The currencies prices and coupons may use: the ISO 4217 currencies some country uses today. Funds, precious metals,
 * test codes and withdrawn currencies are left out.
 */
public final class Currencies {

    public record CurrencyView(String code, String name, int decimals) {
    }

    private static final List<CurrencyView> ALL = build();
    private static final Map<String, CurrencyView> BY_CODE = ALL.stream()
            .collect(Collectors.toUnmodifiableMap(CurrencyView::code, Function.identity()));

    private Currencies() {
    }

    /** Sorted by code. */
    public static List<CurrencyView> list() {
        return ALL;
    }

    /** The code in upper case; 400 when it is not an accepted currency. */
    public static String require(String value, String field) {
        String code = value == null ? "" : value.trim().toUpperCase(Locale.ROOT);
        if (!BY_CODE.containsKey(code)) {
            throw ProductRefused.badRequest(field + " is not an accepted ISO 4217 currency: " + value);
        }
        return code;
    }

    private static List<CurrencyView> build() {
        var inUse = Locale.getISOCountries(Locale.IsoCountryCode.PART1_ALPHA2).stream()
                .map(Currencies::currencyOf).filter(Objects::nonNull).collect(Collectors.toSet());
        return Currency.getAvailableCurrencies().stream()
                .filter(inUse::contains)
                .filter(c -> c.getDefaultFractionDigits() >= 0)
                .map(c -> new CurrencyView(c.getCurrencyCode(), c.getDisplayName(Locale.ENGLISH),
                        c.getDefaultFractionDigits()))
                .sorted(Comparator.comparing(CurrencyView::code))
                .toList();
    }

    private static Currency currencyOf(String country) {
        try {
            return Currency.getInstance(Locale.of("", country));
        } catch (IllegalArgumentException e) {
            return null;
        }
    }
}
