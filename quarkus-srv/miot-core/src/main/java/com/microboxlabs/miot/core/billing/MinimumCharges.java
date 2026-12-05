package com.microboxlabs.miot.core.billing;

import com.microboxlabs.miot.core.product.ProductRefused;
import io.smallrye.config.ConfigMapping;
import io.smallrye.config.WithParentName;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.util.Map;

/** The smallest amount the provider charges, per currency ({@code miot.billing.minimum-charge.<currency>}). */
@ApplicationScoped
public class MinimumCharges {

    public static final String BELOW_MINIMUM = "amount_below_minimum";

    @ConfigMapping(prefix = "miot.billing.minimum-charge")
    public interface Config {

        @WithParentName
        Map<String, Long> amounts();
    }

    private final Map<String, Long> amounts;

    @Inject
    public MinimumCharges(Config config) {
        this.amounts = Map.copyOf(config.amounts());
    }

    /** 422 {@value #BELOW_MINIMUM} when {@code amount} is below the minimum of {@code currency}. */
    public void require(long amount, String currency) {
        Long minimum = currency == null ? null : amounts.get(currency);
        if (minimum != null && amount < minimum) {
            throw new ProductRefused(422, BELOW_MINIMUM,
                    "The amount is below the minimum charge of " + currency + " " + minimum);
        }
    }

    /** {@code amount}, raised to the minimum of {@code currency}. */
    public long atLeast(long amount, String currency) {
        Long minimum = currency == null ? null : amounts.get(currency);
        return minimum == null ? amount : Math.max(amount, minimum);
    }
}
