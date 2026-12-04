package com.microboxlabs.miot.core.billing;

import com.microboxlabs.miot.core.billing.Coupons.OrganizationRef;
import com.microboxlabs.miot.core.model.Organization;
import com.microboxlabs.miot.core.product.ProductOffer;
import com.microboxlabs.miot.core.product.ProductOffers;
import com.microboxlabs.miot.core.product.ProductPlan;
import com.microboxlabs.miot.core.product.ProductPlans;
import com.microboxlabs.miot.core.product.ProductSubscription;
import com.microboxlabs.miot.core.product.ProductSubscription.Period;
import com.microboxlabs.miot.core.product.ProductTrial;
import io.quarkus.hibernate.reactive.panache.Panache;
import io.smallrye.mutiny.Uni;
import jakarta.enterprise.context.ApplicationScoped;
import java.math.BigDecimal;
import java.math.BigInteger;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * The organizations that have, or had, a product: a platform plan, a subscription or a trial. Each one's plan is
 * resolved by {@link ProductPlans#choose}, the rule the organization's own plan endpoint follows.
 */
@ApplicationScoped
@SuppressWarnings("java:S3252") // Reactive Panache generates static methods per entity.
public class Subscribers {

    private static final BigDecimal MONTHS_PER_YEAR = BigDecimal.valueOf(12);

    public record PlanRef(ProductPlans.Status status, ProductPlans.OfferRef offer, String source,
            Instant validUntil) {
    }

    /** The live subscription, else the latest. {@code amount} is what the provider charges now. */
    public record SubscriptionRef(UUID id, ProductSubscription.Status status, String offer, Period period,
            long amount, long listAmount, String currency, Instant paidUntil, Instant lastChargeAt,
            String promotionCode, Instant createdAt, Instant canceledAt, String canceledBy, String cancelReason) {
    }

    public record SubscriberView(OrganizationRef organization, long members, PlanRef plan,
            SubscriptionRef subscription) {
    }

    public record Amount(String currency, BigInteger amount) {
    }

    public record CouponRedemptions(Long couponId, String name, Coupon.Type type, int redemptions) {
    }

    /**
     * {@code organizations} counts those with a plan in force. {@code monthlyRecurring} sums the ACTIVE
     * subscriptions' current amounts per currency, an annual one as a twelfth.
     */
    public record SummaryView(String product, long organizations, Map<String, Long> byOffer,
            Map<String, Long> bySource, long activeSubscriptions, List<Amount> monthlyRecurring,
            List<CouponRedemptions> redemptionsByCoupon) {
    }

    private record Snapshot(List<SubscriberView> rows, List<ProductSubscription> subscriptions) {
    }

    private final Clock clock;

    public Subscribers() {
        this(Clock.systemUTC());
    }

    Subscribers(Clock clock) {
        this.clock = clock;
    }

    /**
     * Sorted by organization name. {@code status} matches the plan's status, or the subscription's (PENDING for an
     * open checkout); {@code source} the plan's source; {@code text} part of the organization's slug or name.
     */
    public Uni<Page<SubscriberView>> list(String product, String status, String offer, String source, String text,
            Integer page, Integer size) {
        int[] bounds = Page.bounds(page, size);
        String st = upper(status);
        String of = upper(offer);
        String so = upper(source);
        String q = text == null || text.isBlank() ? null : text.trim().toLowerCase(Locale.ROOT);
        return Panache.withSession(() -> ProductOffers.requireProduct(product).flatMap(p -> snapshot(product)))
                .map(s -> Page.of(s.rows().stream()
                        .filter(r -> st == null || st.equals(r.plan().status().name())
                                || (r.subscription() != null && st.equals(r.subscription().status().name())))
                        .filter(r -> of == null || (r.plan().offer() != null && of.equals(r.plan().offer().code())))
                        .filter(r -> so == null || so.equals(r.plan().source()))
                        .filter(r -> q == null || r.organization().slug().toLowerCase(Locale.ROOT).contains(q)
                                || r.organization().name().toLowerCase(Locale.ROOT).contains(q))
                        .toList(), bounds[0], bounds[1]));
    }

    public Uni<SummaryView> summary(String product) {
        return Panache.withSession(() -> ProductOffers.requireProduct(product)
                .flatMap(p -> snapshot(product))
                .flatMap(s -> Coupon.ofProduct(product).map(coupons -> summary(product, s, coupons))));
    }

    private static SummaryView summary(String product, Snapshot s, List<Coupon> coupons) {
        List<SubscriberView> withPlan = s.rows().stream()
                .filter(r -> r.plan().status() != ProductPlans.Status.NONE).toList();
        Map<String, Long> byOffer = withPlan.stream().collect(Collectors.groupingBy(r -> r.plan().offer().code(),
                TreeMap::new, Collectors.counting()));
        Map<String, Long> bySource = withPlan.stream().collect(Collectors.groupingBy(r -> r.plan().source(),
                TreeMap::new, Collectors.counting()));
        List<ProductSubscription> active = s.subscriptions().stream()
                .filter(sub -> sub.status == ProductSubscription.Status.ACTIVE).toList();
        Map<String, BigDecimal> annualized = new TreeMap<>();
        for (ProductSubscription sub : active) {
            BigDecimal amount = BigDecimal.valueOf(sub.currentAmount);
            annualized.merge(sub.currency, sub.period == Period.ANNUAL ? amount : amount.multiply(MONTHS_PER_YEAR),
                    BigDecimal::add);
        }
        List<Amount> recurring = annualized.entrySet().stream().map(e -> new Amount(e.getKey(),
                e.getValue().divide(MONTHS_PER_YEAR, 0, RoundingMode.HALF_UP).toBigIntegerExact())).toList();
        return new SummaryView(product, withPlan.size(), byOffer, bySource, active.size(),
                recurring, coupons.stream().map(c -> new CouponRedemptions(c.id, c.name, c.type, c.redemptions))
                        .toList());
    }

    /** Every organization with a plan, subscription or trial of the product. Needs a session. */
    private Uni<Snapshot> snapshot(String product) {
        Instant now = clock.instant();
        return ProductPlan.<ProductPlan>find("id.product", product).list()
                .flatMap(plans -> ProductSubscription.ofProduct(product)
                        .flatMap(subs -> ProductTrial.<ProductTrial>find("product", product).list()
                                .flatMap(trials -> ProductOffer.ofProduct(product)
                                        .flatMap(offers -> assemble(plans, subs, trials, offers, now)))));
    }

    private static Uni<Snapshot> assemble(List<ProductPlan> plans, List<ProductSubscription> subs,
            List<ProductTrial> trials, List<ProductOffer> offers, Instant now) {
        Map<Long, ProductPlan> planOf = plans.stream().collect(Collectors.toMap(p -> p.id.organizationId,
                Function.identity()));
        Map<Long, List<ProductSubscription>> subsOf = subs.stream()
                .collect(Collectors.groupingBy(sub -> sub.organizationId));
        Map<Long, ProductTrial> trialOf = trials.stream().collect(Collectors.toMap(t -> t.organizationId,
                Function.identity()));
        Map<String, ProductOffer> offerOf = offers.stream().collect(Collectors.toMap(ProductOffer::code,
                Function.identity()));
        Set<Long> ids = new LinkedHashSet<>(planOf.keySet());
        ids.addAll(subsOf.keySet());
        ids.addAll(trialOf.keySet());
        List<Long> orgIds = List.copyOf(ids);
        List<Long> codeIds = subs.stream().map(sub -> sub.promotionCodeId).filter(Objects::nonNull).distinct()
                .toList();
        return Coupons.organizations(orgIds).flatMap(orgs -> members(orgIds).flatMap(members -> codes(codeIds)
                .map(codes -> {
                    List<SubscriberView> rows = new ArrayList<>();
                    for (Long id : orgIds) {
                        Organization org = orgs.get(id);
                        if (org == null) {
                            continue;
                        }
                        List<ProductSubscription> own = subsOf.getOrDefault(id, List.of());
                        ProductPlans.Choice choice = ProductPlans.choose(planOf.get(id),
                                ProductSubscription.granting(own, now), trialOf.get(id), now);
                        rows.add(new SubscriberView(Coupons.orgRef(org), members.getOrDefault(id, 0L),
                                plan(choice, offerOf), subscription(own, codes)));
                    }
                    rows.sort(Comparator.comparing((SubscriberView r) -> r.organization().name(),
                            String.CASE_INSENSITIVE_ORDER).thenComparing(r -> r.organization().slug()));
                    return new Snapshot(rows, subs);
                })));
    }

    private static PlanRef plan(ProductPlans.Choice choice, Map<String, ProductOffer> offers) {
        if (choice.offer() == null) {
            return new PlanRef(choice.status(), null, null, null);
        }
        ProductOffer offer = offers.get(choice.offer());
        return new PlanRef(choice.status(), new ProductPlans.OfferRef(choice.offer(), offer == null ? choice.offer()
                : offer.name), choice.source(), choice.dates().validUntil());
    }

    private static SubscriptionRef subscription(List<ProductSubscription> own, Map<Long, String> codes) {
        ProductSubscription s = own.stream().filter(ProductSubscription::live).findFirst()
                .orElse(own.isEmpty() ? null : own.get(0));
        if (s == null) {
            return null;
        }
        return new SubscriptionRef(s.id, s.status, s.offer, s.period, s.currentAmount, s.listAmount, s.currency,
                s.paidUntil, s.lastChargeAt, s.promotionCodeId == null ? null : codes.get(s.promotionCodeId),
                s.createdAt, s.canceledAt, s.canceledBy, s.cancelReason);
    }

    private static Uni<Map<Long, String>> codes(List<Long> ids) {
        if (ids.isEmpty()) {
            return Uni.createFrom().item(Map.of());
        }
        return PromotionCode.<PromotionCode>find("id in ?1", ids).list()
                .map(list -> list.stream().collect(Collectors.toMap(c -> c.id, c -> c.code)));
    }

    /** Active members per organization. Needs a session. */
    private static Uni<Map<Long, Long>> members(List<Long> ids) {
        if (ids.isEmpty()) {
            return Uni.createFrom().item(Map.of());
        }
        return Panache.getSession().flatMap(session -> session.<Object[]>createNativeQuery(
                        "SELECT organization_id, count(*) FROM miot_iam.iam_membership"
                                + " WHERE status = 'ACTIVE' AND organization_id IN (:ids) GROUP BY organization_id",
                        Object[].class)
                .setParameter("ids", ids)
                .getResultList())
                .map(rows -> {
                    Map<Long, Long> out = new HashMap<>();
                    for (Object[] row : rows) {
                        out.put(((Number) row[0]).longValue(), ((Number) row[1]).longValue());
                    }
                    return out;
                });
    }

    private static String upper(String value) {
        return value == null || value.isBlank() ? null : value.trim().toUpperCase(Locale.ROOT);
    }
}
