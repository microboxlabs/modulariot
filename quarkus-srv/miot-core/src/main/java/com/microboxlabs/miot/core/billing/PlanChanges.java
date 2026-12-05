package com.microboxlabs.miot.core.billing;

import com.microboxlabs.miot.core.iam.model.IamAuditEvent;
import com.microboxlabs.miot.core.model.Organization;
import com.microboxlabs.miot.core.product.ProductOffer;
import com.microboxlabs.miot.core.product.ProductOffers;
import com.microboxlabs.miot.core.product.ProductPlans;
import com.microboxlabs.miot.core.product.ProductPrice;
import com.microboxlabs.miot.core.product.ProductRefused;
import com.microboxlabs.miot.core.product.ProductSubscription;
import com.microboxlabs.miot.core.product.ProductSubscription.Period;
import com.microboxlabs.miot.core.product.ProductSubscription.Status;
import io.quarkus.hibernate.reactive.panache.Panache;
import io.smallrye.mutiny.Uni;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Change of plan. An upgrade is paid now through a checkout session that replaces the subscription; a downgrade
 * changes the provider's amount now and the offer at the next charge.
 */
@ApplicationScoped
public class PlanChanges {

    public static final String AUDIT_SCHEDULED = "subscription.change-scheduled";
    public static final String AUDIT_UNSCHEDULED = "subscription.change-canceled";
    public static final String AUDIT_CHANGED = "subscription.changed";

    public record ChangeRequest(String offer, String period) {
    }

    private final BillingProvider provider;
    private final MinimumCharges minimum;
    private final Clock clock;

    @Inject
    public PlanChanges(BillingProvider provider, MinimumCharges minimum) {
        this(provider, minimum, Clock.systemUTC());
    }

    PlanChanges(BillingProvider provider, MinimumCharges minimum, Clock clock) {
        this.provider = provider;
        this.minimum = minimum;
        this.clock = clock;
    }

    /** MONTHLY to ANNUAL, or a higher list amount in the same period. */
    static boolean upgrade(ProductSubscription current, Period period, long amount) {
        return (current.period == Period.MONTHLY && period == Period.ANNUAL) || amount > current.listAmount;
    }

    /**
     * Refuses a change of {@code current} to {@code offer} at {@code period}: 409 {@code subscription_exists} while a
     * checkout is pending or for the same offer and period, 409 {@code subscription_not_active} unless ACTIVE, 422
     * {@code period_change_unsupported} from ANNUAL to MONTHLY.
     */
    static void requireChangeable(ProductSubscription current, ProductOffer offer, Period period) {
        if (current.status == Status.PENDING) {
            throw exists();
        }
        if (current.status != Status.ACTIVE) {
            throw ProductRefused.conflict("subscription_not_active", "The subscription is not active");
        }
        if (current.offer.equals(offer.code()) && current.period == period) {
            throw exists();
        }
        if (current.period == Period.ANNUAL && period == Period.MONTHLY) {
            throw new ProductRefused(422, "period_change_unsupported", "An annual subscription cannot become monthly");
        }
    }

    private static ProductRefused exists() {
        return ProductRefused.conflict("subscription_exists", "The organization already has a subscription");
    }

    /**
     * The unused part of {@code charged}: {@code charged} times the time left until {@code paidUntil} over the
     * period's length, rounded down, between 0 and {@code charged}.
     */
    static long credit(BigDecimal charged, Instant paidUntil, Period period, Instant now) {
        if (charged == null || charged.signum() <= 0 || paidUntil == null || !paidUntil.isAfter(now)) {
            return 0;
        }
        Instant start = paidUntil.atOffset(ZoneOffset.UTC).minusMonths(period.months).toInstant();
        long length = Duration.between(start, paidUntil).toMillis();
        long unused = Math.min(Duration.between(now, paidUntil).toMillis(), length);
        BigDecimal credit = charged.multiply(BigDecimal.valueOf(unused))
                .divide(BigDecimal.valueOf(length), 0, RoundingMode.FLOOR);
        return Math.max(0, Math.min(credit.longValue(), charged.setScale(0, RoundingMode.FLOOR).longValue()));
    }

    /** The credit for replacing {@code current} now. Needs a session. */
    Uni<Long> credit(ProductSubscription current) {
        Instant now = clock.instant();
        if (current.provisional()) {
            return Uni.createFrom().item(0L);
        }
        return BillingCharge.lastApproved(current.id).map(charge -> charge == null ? 0L
                : credit(charge.amount, current.paidUntil, current.period, now));
    }

    /** What an upgrade charges today: the list amount less the credit, raised to the currency's minimum charge. */
    long firstAmount(ProductPrice price, long credit) {
        return minimum.atLeast(Math.max(0, price.amount - credit), price.currency);
    }

    /**
     * Schedules a downgrade of the live subscription for its next charge and sets the provider's amount now. 409
     * {@code change_requires_payment} for an upgrade.
     */
    public Uni<Subscriptions.SubscriptionView> schedule(String slug, String product, ChangeRequest body,
            String actor) {
        if (!provider.configured()) {
            return Uni.createFrom().failure(Subscriptions.unavailable());
        }
        if (body == null || body.offer() == null || body.offer().isBlank()) {
            return Uni.createFrom().failure(ProductRefused.badRequest("offer is required"));
        }
        return Panache.withTransaction(() -> ProductOffers.lockOnSaleForSelection(product)
                .flatMap(p -> ProductOffers.organization(slug))
                .flatMap(ProductPlans::lockedTopLevel)
                .flatMap(org -> ProductSubscription.lockLive(org.id, product)
                        .flatMap(Subscriptions::required)
                        .flatMap(sub -> {
                            Period period = body.period() == null || body.period().isBlank() ? sub.period
                                    : Subscriptions.period(body.period());
                            return ProductOffers.requireSelectable(product, body.offer())
                                    .flatMap(offer -> ProductOffers.salePrice(offer, period, provider.name())
                                            .flatMap(price -> schedule(org, sub, offer, price, period, actor)));
                        })))
                .flatMap(sub -> Panache.withSession(() -> Subscriptions.view(sub)));
    }

    private Uni<ProductSubscription> schedule(Organization org, ProductSubscription sub, ProductOffer offer,
            ProductPrice price, Period period, String actor) {
        requireChangeable(sub, offer, period);
        if (upgrade(sub, period, price.amount)) {
            throw ProductRefused.conflict("change_requires_payment", "An upgrade is paid through a checkout session");
        }
        minimum.require(price.amount, price.currency);
        return changeAmount(sub, price.amount).map(v -> {
            Instant now = clock.instant();
            sub.scheduledOffer = offer.code();
            sub.scheduledAmount = price.amount;
            sub.scheduledAt = now;
            sub.currentAmount = price.amount;
            sub.introChargesLeft = 0;
            sub.updatedAt = now;
            return sub;
        }).call(s -> audit(org, actor, AUDIT_SCHEDULED, s, Map.of("to", offer.code(), "amount", price.amount)));
    }

    /** Removes the scheduled change and sets the provider's amount back to the list amount. */
    public Uni<Subscriptions.SubscriptionView> unschedule(String slug, String product, String actor) {
        if (!provider.configured()) {
            return Uni.createFrom().failure(Subscriptions.unavailable());
        }
        return Panache.withTransaction(() -> ProductOffers.requireProduct(product)
                .flatMap(p -> ProductOffers.organization(slug))
                .flatMap(ProductPlans::lockedTopLevel)
                .flatMap(org -> ProductSubscription.lockLive(org.id, product)
                        .flatMap(Subscriptions::required)
                        .flatMap(sub -> sub.scheduledOffer == null ? Uni.createFrom().item(sub)
                                : changeAmount(sub, sub.listAmount).map(v -> {
                                    String offer = sub.scheduledOffer;
                                    sub.clearScheduledChange();
                                    sub.currentAmount = sub.listAmount;
                                    sub.updatedAt = clock.instant();
                                    return offer;
                                }).flatMap(offer -> audit(org, actor, AUDIT_UNSCHEDULED, sub,
                                        Map.of("to", offer)).replaceWith(sub)))))
                .flatMap(sub -> Panache.withSession(() -> Subscriptions.view(sub)));
    }

    private Uni<Void> changeAmount(ProductSubscription sub, long amount) {
        if (sub.externalId == null) {
            return Uni.createFrom().failure(CheckoutSessions.pending());
        }
        return provider.changeAmount(sub.externalId, amount, sub.currency)
                .onFailure(BillingProviderException.class).transform(Subscriptions::refused);
    }

    /**
     * Applies the scheduled change when {@code charge} is at the scheduled amount and billed after it was scheduled.
     * Answers the offer it replaced, or null.
     */
    static String applyScheduled(ProductSubscription sub, BillingCharge charge, Instant now) {
        if (sub.scheduledOffer == null || charge.amount == null
                || charge.amount.compareTo(BigDecimal.valueOf(sub.scheduledAmount)) != 0
                || (charge.chargedAt != null && sub.scheduledAt != null && charge.chargedAt.isBefore(sub.scheduledAt))) {
            return null;
        }
        String from = sub.offer;
        sub.offer = sub.scheduledOffer;
        sub.listAmount = sub.scheduledAmount;
        sub.currentAmount = sub.scheduledAmount;
        sub.clearScheduledChange();
        sub.updatedAt = now;
        return from;
    }

    private static Uni<Void> audit(Organization org, String actor, String action, ProductSubscription sub,
            Map<String, Object> extra) {
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("product", sub.product);
        detail.put("subscription", sub.id.toString());
        detail.put("offer", sub.offer);
        detail.put("period", sub.period.name());
        detail.putAll(extra);
        return IamAuditEvent.of(org.id, actor, action, org.slug, detail).persist()
                .replaceWithVoid();
    }
}
