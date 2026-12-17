package com.microboxlabs.miot.core.billing;

import java.math.BigDecimal;
import java.math.RoundingMode;

/** Every discount type becomes an amount for the coupon's first {@code months} charges, then the list price. */
public final class Discount {

    public static final long NOT_APPLICABLE = -1;

    private Discount() {
    }

    /**
     * The amount of the first charges of a {@code list} price in {@code currency}, or {@link #NOT_APPLICABLE} when
     * the coupon is not a discount, is in another currency, or leaves nothing to charge.
     */
    public static long introAmount(Coupon coupon, long list, String currency) {
        long amount = switch (coupon.type) {
            case INTRO_PRICE -> coupon.currency.equals(currency) ? coupon.value : NOT_APPLICABLE;
            case AMOUNT_OFF -> coupon.currency.equals(currency) ? list - coupon.value : NOT_APPLICABLE;
            case PERCENT_OFF -> BigDecimal.valueOf(list).multiply(BigDecimal.valueOf(100 - coupon.value, 2))
                    .setScale(0, RoundingMode.HALF_UP).longValueExact();
            case COURTESY -> NOT_APPLICABLE;
        };
        return amount > 0 ? amount : NOT_APPLICABLE;
    }
}
