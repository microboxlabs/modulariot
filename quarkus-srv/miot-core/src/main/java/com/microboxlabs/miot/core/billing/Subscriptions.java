package com.microboxlabs.miot.core.billing;

import com.microboxlabs.miot.core.iam.model.IamAuditEvent;
import com.microboxlabs.miot.core.model.Organization;
import com.microboxlabs.miot.core.product.ProductOffer;
import com.microboxlabs.miot.core.product.ProductOffers;
import com.microboxlabs.miot.core.product.ProductPrice;
import com.microboxlabs.miot.core.product.ProductPlans;
import com.microboxlabs.miot.core.product.ProductRefused;
import com.microboxlabs.miot.core.product.ProductSubscription;
import com.microboxlabs.miot.core.product.ProductSubscription.Period;
import com.microboxlabs.miot.core.product.ProductSubscription.Status;
import io.quarkus.hibernate.reactive.panache.Panache;
import io.quarkus.scheduler.Scheduled;
import io.smallrye.mutiny.Uni;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.function.Supplier;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import org.jboss.logging.Logger;

/** An organization's subscription to a product: create on a card, read and cancel. */
@ApplicationScoped
public class Subscriptions {

    public static final String AUDIT_CHECKOUT = "subscription.checkout";
    public static final String AUDIT_CANCELED = "subscription.canceled";
    public static final String AUDIT_CANCELED_BY_PLATFORM = "subscription.canceled-by-platform";
    public static final String AUDIT_REPLACED = "subscription.replaced";
    static final int MAX_REASON = 500;

    private static final Logger LOG = Logger.getLogger(Subscriptions.class);
    private static final int MAX_EMAIL = 320;

    public record SubscriptionView(UUID id, String product, Status status, ProductPlans.OfferRef offer,
            Period period, String currency, long amount, long listAmount, String payerEmail, Instant validUntil,
            Long introPrice, int introChargesLeft, Instant introUntil, Instant createdAt, Instant activatedAt,
            Instant canceledAt, ScheduledChange scheduledChange) {
    }

    /** A downgrade waiting for the charge at {@code effectiveAt}. */
    public record ScheduledChange(ProductPlans.OfferRef offer, long amount, Instant effectiveAt) {
    }

    private final BillingProvider provider;
    private final PromotionCodes promos;
    private final MinimumCharges minimum;
    private final PlanChanges changes;
    private final Duration firstChargeGrace;
    private final Duration pendingTtl;
    private final Clock clock;

    @Inject
    public Subscriptions(BillingProvider provider, PromotionCodes promos, MinimumCharges minimum, PlanChanges changes,
            @ConfigProperty(name = "miot.billing.first-charge-grace", defaultValue = "P3D") Duration firstChargeGrace,
            @ConfigProperty(name = "miot.billing.pending-ttl", defaultValue = "P2D") Duration pendingTtl) {
        this(provider, promos, minimum, changes, firstChargeGrace, pendingTtl, Clock.systemUTC());
    }

    Subscriptions(BillingProvider provider, PromotionCodes promos, MinimumCharges minimum, PlanChanges changes,
            Duration firstChargeGrace, Duration pendingTtl, Clock clock) {
        this.provider = provider;
        this.promos = promos;
        this.minimum = minimum;
        this.changes = changes;
        this.firstChargeGrace = firstChargeGrace;
        this.pendingTtl = pendingTtl;
        this.clock = clock;
    }

    /** A validated order. {@code code} is the normalized discount code or null. */
    record Order(String product, String offerCode, Period period, String payer, String code, String actor) {
    }

    /**
     * What an order resolved inside its transaction; {@code usable} is null without a code, {@code replaced} null
     * unless the order is an upgrade of the live subscription.
     */
    record Context(Organization org, ProductOffer offer, ProductPrice price, PromotionCodes.Usable usable,
            ProductSubscription replaced, long credit, long firstAmount) {
    }

    /**
     * Validates an order. {@code period} is MONTHLY (default) or ANNUAL; a discount code is for MONTHLY only. 503
     * {@code billing_unavailable} without provider credentials.
     */
    Order order(String product, String offer, String period, String promoCode, String payer, String actor) {
        if (!provider.configured()) {
            throw unavailable();
        }
        if (offer == null || offer.isBlank()) {
            throw ProductRefused.badRequest("offer is required");
        }
        Period p = period(period);
        String code = PromotionCodes.normalize(promoCode);
        if (code != null && p != Period.MONTHLY) {
            throw PromotionCodes.invalidCode();
        }
        return new Order(product, offer, p, payerEmail(payer), code, actor);
    }

    /**
     * Locks the product against archival, the organization and its live subscription. With a live subscription an
     * order opening a session ({@code session} null) is an upgrade: 409 {@code change_not_upgrade} otherwise, and
     * the refusals of {@link PlanChanges#requireChangeable}. Paying a session needs the subscription it was opened
     * against: 409 {@code subscription_exists} or {@code session_outdated}. 422 for an offer not sold online, a code
     * it may not use, or a first or list amount below {@link MinimumCharges}. Needs a transaction.
     */
    Uni<Context> context(Supplier<Uni<Organization>> organization, Order order, CheckoutSession session) {
        return ProductOffers.lockOnSaleForSelection(order.product())
                .flatMap(p -> ProductOffers.requireSelectable(order.product(), order.offerCode()))
                .flatMap(offer -> ProductOffers.salePrice(offer, order.period(), provider.name())
                        .flatMap(price -> organization.get()
                                .flatMap(ProductPlans::lockedTopLevel)
                                .flatMap(org -> ProductSubscription.lockLive(org.id, order.product())
                                        .flatMap(live -> resolve(order, org, offer, price, live, session))
                                        .map(this::chargeable))));
    }

    private Uni<Context> resolve(Order order, Organization org, ProductOffer offer, ProductPrice price,
            ProductSubscription live, CheckoutSession session) {
        if (session != null && live != null && live.id.equals(session.subscriptionId)) {
            throw CheckoutSessions.pending();
        }
        if (session != null && session.replacesSubscriptionId != null) {
            return Uni.createFrom().item(paidChange(org, offer, price, live, session));
        }
        if (live == null) {
            return usable(order, org, price).map(u -> new Context(org, offer, price, u, null, 0,
                    u == null ? price.amount : introAmount(u, price)));
        }
        if (session != null) {
            throw ProductRefused.conflict("subscription_exists", "The organization already has a subscription");
        }
        return openedChange(order, org, offer, price, live);
    }

    /** Paying an upgrade session: the live subscription must still be the one it was opened against. */
    private Context paidChange(Organization org, ProductOffer offer, ProductPrice price, ProductSubscription live,
            CheckoutSession session) {
        if (live == null || !live.id.equals(session.replacesSubscriptionId) || live.status != Status.ACTIVE
                || live.replacedBy != null) {
            throw CheckoutSessions.outdated();
        }
        long credit = session.credit == null ? 0 : session.credit;
        return new Context(org, offer, price, null, live, credit, changes.firstAmount(price, credit));
    }

    private Uni<Context> openedChange(Order order, Organization org, ProductOffer offer, ProductPrice price,
            ProductSubscription live) {
        PlanChanges.requireChangeable(live, offer, order.period());
        if (!PlanChanges.upgrade(live, order.period(), price.amount)) {
            throw ProductRefused.conflict("change_not_upgrade", "A downgrade is scheduled with subscription/change");
        }
        if (order.code() != null) {
            throw PromotionCodes.invalidCode();
        }
        return changes.credit(live).map(credit -> new Context(org, offer, price, null, live, credit,
                changes.firstAmount(price, credit)));
    }

    private Context chargeable(Context ctx) {
        minimum.require(ctx.firstAmount(), ctx.price().currency);
        minimum.require(ctx.price().amount, ctx.price().currency);
        return ctx;
    }

    Uni<ProductSubscription> reserve(Order order, Context ctx, UUID id) {
        PromotionCodes.Usable u = ctx.usable();
        Uni<Void> replacing = Uni.createFrom().voidItem();
        if (ctx.replaced() != null) {
            ctx.replaced().replacedBy = id;
            // Hibernate inserts before it updates: the replaced row must leave the live index first.
            replacing = Panache.flush();
        }
        return replacing.flatMap(v -> newSubscription(order, ctx, id).<ProductSubscription>persist())
                .call(saved -> Panache.flush())
                .call(saved -> u == null ? Uni.createFrom().voidItem()
                        : promos.take(u, ctx.org().id, saved.id, saved.offer, null, order.actor()));
    }

    Uni<Void> activate(ProductSubscription sub, BillingProvider.CreatedSubscription remote) {
        Instant now = clock.instant();
        sub.externalId = remote.externalId();
        sub.providerStatus = remote.rawStatus();
        sub.status = Status.ACTIVE;
        sub.paidUntil = now.plus(firstChargeGrace);
        sub.updatedAt = now;
        return Organization.byId(sub.organizationId)
                .flatMap(org -> audit(org, sub.createdBy, AUDIT_CHECKOUT, sub, null));
    }

    /**
     * Ends the subscription {@code by} replaced: CANCELED, access and schedule end now, and its provider
     * subscription queued for cancellation. Needs a transaction.
     */
    Uni<Void> replace(UUID replacedId, ProductSubscription by) {
        return ProductSubscription.lockById(replacedId).flatMap(old -> {
            if (old == null) {
                return Uni.createFrom().voidItem();
            }
            Instant now = clock.instant();
            old.replacedBy = by.id;
            old.clearScheduledChange();
            if (old.status != Status.CANCELED) {
                old.status = Status.CANCELED;
                old.canceledAt = now;
                old.canceledBy = by.createdBy;
            }
            if (old.paidUntil != null && old.paidUntil.isAfter(now)) {
                old.paidUntil = now;
            }
            old.updatedAt = now;
            return BillingNotice.queue(provider.name(), BillingNotice.REPLACED, old.id.toString())
                    .flatMap(n -> Organization.byId(old.organizationId))
                    .flatMap(org -> audit(org, by.createdBy, AUDIT_REPLACED, old, null));
        });
    }

    /** Cancels the provider subscription of a replaced subscription; done when the provider shows it canceled. */
    Uni<Void> cancelReplaced(UUID id) {
        return Panache.withSession(() -> ProductSubscription.byId(id)).flatMap(old ->
                old == null || old.replacedBy == null || old.externalId == null ? Uni.createFrom().voidItem()
                        : cancelAtProvider(old));
    }

    /** {@link #cancelReplaced} at once; on failure the queued notice retries it. */
    Uni<Void> cancelReplacedNow(UUID id) {
        return cancelReplaced(id)
                .call(v -> Panache.withTransaction(() -> BillingNotice.markDone(provider.name(), BillingNotice.REPLACED,
                        id.toString(), clock.instant())))
                .onFailure().recoverWithItem(e -> {
                    LOG.errorf("Could not cancel the provider subscription of replaced subscription %s; retry queued:"
                            + " %s", id, e.getMessage());
                    return null;
                });
    }

    public Uni<SubscriptionView> current(String slug, String product) {
        return Panache.withSession(() -> ProductOffers.requireProduct(product)
                .flatMap(p -> ProductOffers.organization(slug))
                .map(ProductPlans::topLevel)
                .flatMap(org -> ProductSubscription.findLive(org.id, product)
                        .flatMap(live -> live != null ? Uni.createFrom().item(live)
                                : ProductSubscription.findLatest(org.id, product)))
                .flatMap(Subscriptions::required)
                .flatMap(Subscriptions::view));
    }

    /** Cancels the live subscription; access stays until the end of the paid period. */
    public Uni<SubscriptionView> cancel(String slug, String product, String actor) {
        return Panache.withTransaction(() -> ProductOffers.requireProduct(product)
                .flatMap(p -> ProductOffers.organization(slug))
                .flatMap(ProductPlans::lockedTopLevel)
                .flatMap(org -> ProductSubscription.lockLive(org.id, product)
                        .flatMap(Subscriptions::required)
                        .flatMap(sub -> {
                            sub.canceledBy = actor;
                            return cancelLive(sub).call(canceled -> audit(org, actor, AUDIT_CANCELED, canceled,
                                    null));
                        })))
                .flatMap(sub -> Panache.withSession(() -> view(sub)));
    }

    /**
     * A platform owner cancels a live subscription at the provider, with a reason. Access stays until the end of
     * the paid period. 404 {@code subscription_not_found} when it is not a live subscription of the product.
     */
    public Uni<SubscriptionView> cancelAsPlatform(String product, String id, String reason, String actor) {
        String why = reason == null ? "" : reason.trim();
        if (why.isEmpty() || why.length() > MAX_REASON) {
            return Uni.createFrom().failure(ProductRefused.badRequest("reason is required, at most " + MAX_REASON
                    + " characters"));
        }
        UUID subscriptionId;
        try {
            subscriptionId = UUID.fromString(id);
        } catch (IllegalArgumentException | NullPointerException e) {
            return Uni.createFrom().failure(notFound());
        }
        return Panache.withTransaction(() -> ProductOffers.requireProduct(product)
                .flatMap(p -> ProductSubscription.lockById(subscriptionId))
                .flatMap(sub -> {
                    if (sub == null || !sub.product.equals(product) || !sub.live()) {
                        throw notFound();
                    }
                    sub.canceledBy = actor;
                    sub.cancelReason = why;
                    return Organization.byId(sub.organizationId).flatMap(org -> cancelLive(sub)
                            .call(canceled -> audit(org, actor, AUDIT_CANCELED_BY_PLATFORM, canceled, why)));
                }))
                .flatMap(sub -> Panache.withSession(() -> view(sub)));
    }

    private static ProductRefused notFound() {
        return ProductRefused.notFound("subscription_not_found", "No such live subscription");
    }

    private Uni<PromotionCodes.Usable> usable(Order order, Organization org, ProductPrice price) {
        if (order.code() == null) {
            return Uni.createFrom().nullItem();
        }
        return promos.usable(org.id, order.product(), order.code(), order.offerCode(), order.actor())
                .invoke(u -> {
                    if (introAmount(u, price) == Discount.NOT_APPLICABLE) {
                        throw PromotionCodes.invalidCode();
                    }
                });
    }

    private static long introAmount(PromotionCodes.Usable u, ProductPrice price) {
        return Discount.introAmount(u.coupon(), price.amount, price.currency);
    }

    private ProductSubscription newSubscription(Order order, Context ctx, UUID id) {
        PromotionCodes.Usable u = ctx.usable();
        Instant now = clock.instant();
        ProductSubscription sub = new ProductSubscription();
        sub.id = id;
        sub.organizationId = ctx.org().id;
        sub.product = order.product();
        sub.offer = ctx.offer().code();
        sub.period = order.period();
        sub.status = Status.PENDING;
        sub.provider = provider.name();
        sub.currency = ctx.price().currency;
        sub.listAmount = ctx.price().amount;
        sub.currentAmount = ctx.price().amount;
        sub.payerEmail = order.payer();
        if (u != null) {
            long intro = introAmount(u, ctx.price());
            sub.currentAmount = intro;
            sub.promotionCodeId = u.code().id;
            sub.introPrice = intro;
            sub.introMonths = u.coupon().months;
            sub.introChargesLeft = u.coupon().months;
        }
        if (ctx.replaced() != null && ctx.firstAmount() != ctx.price().amount) {
            sub.currentAmount = ctx.firstAmount();
            sub.introPrice = ctx.firstAmount();
            sub.introMonths = order.period().months;
            sub.introChargesLeft = 1;
        }
        sub.createdBy = order.actor();
        sub.createdAt = now;
        sub.updatedAt = now;
        return sub;
    }

    static String reason(ProductOffer offer, Period period) {
        return offer.name + (period == Period.ANNUAL ? " (anual)" : " (mensual)");
    }

    private Uni<ProductSubscription> cancelLive(ProductSubscription sub) {
        return cancelRemote(sub).flatMap(v -> cancelLocal(sub));
    }

    private Uni<Void> cancelRemote(ProductSubscription sub) {
        if (sub.externalId == null) {
            return Uni.createFrom().failure(CheckoutSessions.pending());
        }
        return cancelAtProvider(sub).onFailure(BillingProviderException.class).transform(Subscriptions::refused);
    }

    /** A refused cancel counts as done when the provider already shows the subscription canceled. */
    private Uni<Void> cancelAtProvider(ProductSubscription sub) {
        return provider.cancel(sub.externalId)
                .onFailure(e -> e instanceof BillingProviderException p && p.rejected())
                .recoverWithUni(e -> provider.subscription(sub.externalId).flatMap(remote ->
                        remote.state() == BillingProvider.SubscriptionState.CANCELED
                                ? Uni.createFrom().voidItem() : Uni.createFrom().<Void>failure(e)));
    }

    @Scheduled(every = "${miot.billing.pending-expiry.every:1h}", delayed = "5m",
            concurrentExecution = Scheduled.ConcurrentExecution.SKIP)
    Uni<Void> scheduledExpiry() {
        return provider.configured() ? expireStale().replaceWithVoid() : Uni.createFrom().voidItem();
    }

    Uni<Integer> expireStale() {
        Instant cutoff = clock.instant().minus(pendingTtl);
        return Panache.withSession(() -> ProductSubscription.findLegacyPendingBefore(cutoff)).flatMap(rows -> {
            Uni<Integer> chain = Uni.createFrom().item(0);
            for (ProductSubscription row : rows) {
                chain = chain.flatMap(n -> Panache.withTransaction(() -> ProductSubscription.lockById(row.id)
                                .flatMap(sub -> sub == null || sub.status != Status.PENDING
                                        ? Uni.createFrom().item(n)
                                        : cancelLive(sub).replaceWith(n + 1)))
                        .onFailure().recoverWithItem(e -> {
                            LOG.warnf("Expiring checkout %s failed", row.id);
                            return n;
                        }));
            }
            return chain;
        });
    }

    /**
     * Marks the subscription CANCELED; one without an approved charge gives back its code redemption and its access.
     * Flushes.
     */
    private Uni<ProductSubscription> cancelLocal(ProductSubscription sub) {
        return PromotionCodes.releaseAfterCancellation(sub, provider).map(n -> {
            Instant now = clock.instant();
            sub.endProvisionalAccess(now);
            sub.clearScheduledChange();
            sub.status = Status.CANCELED;
            sub.canceledAt = now;
            sub.updatedAt = now;
            return sub;
        }).call(s -> Panache.flush());
    }

    static ProductRefused refused(Throwable e) {
        BillingProviderException p = (BillingProviderException) e;
        return p.rejected()
                ? new ProductRefused(422, "billing_provider_rejected", p.getMessage())
                : new ProductRefused(502, "billing_provider_error", p.getMessage());
    }

    static ProductRefused unavailable() {
        return new ProductRefused(503, "billing_unavailable", "Payments are not configured");
    }

    static Uni<ProductSubscription> required(ProductSubscription sub) {
        if (sub == null) {
            throw ProductRefused.notFound("subscription_not_found", "The organization has no subscription");
        }
        return Uni.createFrom().item(sub);
    }

    static Uni<SubscriptionView> view(ProductSubscription s) {
        return ProductOffer.byCode(s.product, s.offer).flatMap(offer -> (s.scheduledOffer == null
                ? Uni.createFrom().<ProductOffer>nullItem() : ProductOffer.byCode(s.product, s.scheduledOffer))
                .map(next -> new SubscriptionView(s.id, s.product, s.status, offerRef(s.offer, offer), s.period,
                        s.currency, s.currentAmount, s.listAmount, s.payerEmail, s.paidUntil, s.introPrice,
                        s.introChargesLeft, s.introUntil, s.createdAt, s.activatedAt, s.canceledAt,
                        s.scheduledOffer == null ? null : new ScheduledChange(offerRef(s.scheduledOffer, next),
                                s.scheduledAmount, s.paidUntil))));
    }

    static ProductPlans.OfferRef offerRef(String code, ProductOffer offer) {
        return new ProductPlans.OfferRef(code, offer == null ? code : offer.name);
    }

    private static Uni<Void> audit(Organization org, String actor, String action, ProductSubscription sub,
            String reason) {
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("product", sub.product);
        detail.put("subscription", sub.id.toString());
        detail.put("offer", sub.offer);
        detail.put("period", sub.period.name());
        detail.put("amount", sub.currentAmount);
        detail.put("promotionCodeId", sub.promotionCodeId);
        if (reason != null) {
            detail.put("reason", reason);
        }
        return IamAuditEvent.of(org.id, actor, action, org.slug, detail).persist().replaceWithVoid();
    }

    static boolean looksLikeEmail(String email) {
        if (email == null || email.length() > MAX_EMAIL || email.chars().anyMatch(Character::isWhitespace)) {
            return false;
        }
        int at = email.indexOf('@');
        int dot = email.lastIndexOf('.');
        return at > 0 && at <= 64 && at == email.lastIndexOf('@') && dot > at + 1 && dot < email.length() - 1;
    }

    static Period period(String value) {
        if (value == null || value.isBlank()) {
            return Period.MONTHLY;
        }
        try {
            return Period.valueOf(value.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw ProductRefused.badRequest("period is MONTHLY or ANNUAL");
        }
    }

    private static String payerEmail(String given) {
        String email = given == null ? null : given.trim();
        if (!looksLikeEmail(email)) {
            throw ProductRefused.badRequest("payerEmail must be an email address");
        }
        return email.toLowerCase(Locale.ROOT);
    }
}
