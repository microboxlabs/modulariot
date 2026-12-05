package com.microboxlabs.miot.core.product;

import io.quarkus.hibernate.reactive.panache.Panache;
import io.smallrye.mutiny.Uni;
import java.math.BigDecimal;
import java.math.BigInteger;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Totals of a product for its card. {@code organizations} counts those with a plan in force from any source,
 * resolved by {@link ProductPlans#choose}; {@code activeCoupons} those active, not expired and not used up.
 */
public record ProductStats(long offers, long organizations, long activeSubscriptions, long activeCoupons,
        List<Amount> monthlyRecurring) {

    public record Amount(String currency, BigInteger amount) {
    }

    static final ProductStats EMPTY = new ProductStats(0, 0, 0, 0, List.of());

    private static final BigDecimal MONTHS_PER_YEAR = BigDecimal.valueOf(12);

    /** The ACTIVE subscriptions' current amounts per currency, an annual one as a twelfth, rounded once. */
    public static List<Amount> monthlyRecurring(List<ProductSubscription> subscriptions) {
        Map<String, BigDecimal> annualized = new TreeMap<>();
        for (ProductSubscription sub : subscriptions) {
            if (sub.status != ProductSubscription.Status.ACTIVE) {
                continue;
            }
            BigDecimal amount = BigDecimal.valueOf(sub.currentAmount);
            annualized.merge(sub.currency, sub.period == ProductSubscription.Period.ANNUAL ? amount
                    : amount.multiply(MONTHS_PER_YEAR), BigDecimal::add);
        }
        return annualized.entrySet().stream().map(e -> new Amount(e.getKey(),
                e.getValue().divide(MONTHS_PER_YEAR, 0, RoundingMode.HALF_UP).toBigIntegerExact())).toList();
    }

    /** The stats of every product, or of {@code only} when not null, in a fixed number of queries. Needs a session. */
    @SuppressWarnings("java:S3252") // Reactive Panache generates static methods per entity.
    static Uni<Map<String, ProductStats>> of(String only, Instant now) {
        String where = only == null ? "" : " where id.product = :product";
        String productFilter = only == null ? "" : " and product = :product";
        Map<String, Object> params = only == null ? Map.of() : Map.of("product", only);
        Map<String, Object> current = new HashMap<>(params);
        current.put("now", now);
        return ProductOffer.<ProductOffer>find("from ProductOffer" + where, params).list()
                .flatMap(offers -> ProductPlan.<ProductPlan>find("from ProductPlan where (validUntil is null or validUntil > :now)"
                                + (only == null ? "" : " and id.product = :product"), current).list()
                        .flatMap(plans -> ProductSubscription.<ProductSubscription>find(
                                        "from ProductSubscription where (status = ACTIVE or (status in (PAST_DUE, CANCELED)"
                                                + " and paidUntil > :now))" + productFilter, current).list()
                                .flatMap(subs -> ProductTrial.<ProductTrial>find("from ProductTrial where endsAt > :now" + productFilter,
                                                current).list()
                                        .flatMap(trials -> activeCoupons(only, now)
                                                .map(coupons -> assemble(offers, plans, subs, trials, coupons,
                                                        now))))));
    }

    private static Uni<Map<String, Long>> activeCoupons(String only, Instant now) {
        String sql = "SELECT product, count(*) FROM miot_core.coupon WHERE active"
                + " AND (valid_from IS NULL OR valid_from <= :now)"
                + " AND (valid_until IS NULL OR valid_until > :now)"
                + " AND (max_redemptions IS NULL OR redemptions < max_redemptions)"
                + (only == null ? "" : " AND product = :product") + " GROUP BY product";
        return Panache.getSession().flatMap(session -> {
            var query = session.<Object[]>createNativeQuery(sql, Object[].class).setParameter("now", now);
            if (only != null) {
                query.setParameter("product", only);
            }
            return query.getResultList();
        }).map(rows -> {
            Map<String, Long> out = new HashMap<>();
            for (Object[] row : rows) {
                out.put((String) row[0], ((Number) row[1]).longValue());
            }
            return out;
        });
    }

    private static Map<String, ProductStats> assemble(List<ProductOffer> offers, List<ProductPlan> plans,
            List<ProductSubscription> subs, List<ProductTrial> trials, Map<String, Long> coupons, Instant now) {
        Map<String, Long> offerCount = offers.stream()
                .collect(Collectors.groupingBy(ProductOffer::product, Collectors.counting()));
        Map<String, Map<Long, ProductPlan>> planOf = plans.stream().collect(Collectors.groupingBy(
                p -> p.id.product, Collectors.toMap(p -> p.id.organizationId, Function.identity())));
        Map<String, Map<Long, List<ProductSubscription>>> subsOf = subs.stream().collect(Collectors.groupingBy(
                s -> s.product, Collectors.groupingBy(s -> s.organizationId)));
        Map<String, Map<Long, ProductTrial>> trialOf = trials.stream().collect(Collectors.groupingBy(
                t -> t.product, Collectors.toMap(t -> t.organizationId, Function.identity())));
        Map<String, List<ProductSubscription>> subsByProduct = subs.stream()
                .collect(Collectors.groupingBy(s -> s.product));
        Set<String> products = new HashSet<>(offerCount.keySet());
        products.addAll(planOf.keySet());
        products.addAll(subsOf.keySet());
        products.addAll(trialOf.keySet());
        products.addAll(coupons.keySet());
        Map<String, ProductStats> out = new HashMap<>();
        for (String product : products) {
            Map<Long, ProductPlan> pl = planOf.getOrDefault(product, Map.of());
            Map<Long, List<ProductSubscription>> su = subsOf.getOrDefault(product, Map.of());
            Map<Long, ProductTrial> tr = trialOf.getOrDefault(product, Map.of());
            Set<Long> orgs = new HashSet<>(pl.keySet());
            orgs.addAll(su.keySet());
            orgs.addAll(tr.keySet());
            long withPlan = orgs.stream().filter(id -> ProductPlans.choose(pl.get(id),
                    ProductSubscription.granting(su.getOrDefault(id, List.of()), now), tr.get(id), now).status()
                    != ProductPlans.Status.NONE).count();
            List<ProductSubscription> own = subsByProduct.getOrDefault(product, List.of());
            long active = own.stream().filter(s -> s.status == ProductSubscription.Status.ACTIVE).count();
            out.put(product, new ProductStats(offerCount.getOrDefault(product, 0L), withPlan, active,
                    coupons.getOrDefault(product, 0L), monthlyRecurring(own)));
        }
        return out;
    }
}
