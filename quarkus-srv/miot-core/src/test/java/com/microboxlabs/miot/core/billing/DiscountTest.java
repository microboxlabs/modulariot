package com.microboxlabs.miot.core.billing;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Test;

class DiscountTest {

    @Test
    void eachTypeBecomesTheAmountOfTheFirstCharges() {
        assertEquals(450, Discount.introAmount(coupon(Coupon.Type.INTRO_PRICE, 450L, "CLP"), 19990, "CLP"));
        assertEquals(9995, Discount.introAmount(coupon(Coupon.Type.PERCENT_OFF, 50L, null), 19990, "CLP"));
        assertEquals(14990, Discount.introAmount(coupon(Coupon.Type.AMOUNT_OFF, 5000L, "CLP"), 19990, "CLP"));
        assertEquals(Discount.NOT_APPLICABLE, Discount.introAmount(coupon(Coupon.Type.COURTESY, null, null), 19990,
                "CLP"));
    }

    @Test
    void aCouponThatLeavesNothingOrIsInAnotherCurrencyDoesNotApply() {
        assertEquals(Discount.NOT_APPLICABLE,
                Discount.introAmount(coupon(Coupon.Type.AMOUNT_OFF, 19990L, "CLP"), 19990, "CLP"));
        assertEquals(Discount.NOT_APPLICABLE,
                Discount.introAmount(coupon(Coupon.Type.INTRO_PRICE, 5L, "USD"), 19990, "CLP"));
        assertEquals(Discount.NOT_APPLICABLE,
                Discount.introAmount(coupon(Coupon.Type.AMOUNT_OFF, 5L, "USD"), 19990, "CLP"));
        assertEquals(Discount.NOT_APPLICABLE, Discount.introAmount(coupon(Coupon.Type.PERCENT_OFF, 99L, null), 1,
                "CLP"));
    }

    @Test
    void aPercentageRoundsExactlyAcrossTheSupportedPriceRange() {
        Coupon half = coupon(Coupon.Type.PERCENT_OFF, 50L, null);
        assertEquals(2, Discount.introAmount(half, 3, "CLP"));
        assertEquals(4611686018427387904L, Discount.introAmount(half, Long.MAX_VALUE, "CLP"));
    }

    private static Coupon coupon(Coupon.Type type, Long value, String currency) {
        Coupon c = new Coupon();
        c.type = type;
        c.value = value;
        c.currency = currency;
        c.months = 3;
        return c;
    }
}
