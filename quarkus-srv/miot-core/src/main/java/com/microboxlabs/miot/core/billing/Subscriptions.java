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
import org.eclipse.microprofile.config.inject.ConfigProperty;
import org.jboss.logging.Logger;

/** An organization owner's subscription to a product: checkout, read and cancel. */
@ApplicationScoped
public class Subscriptions {

    public static final String AUDIT_CHECKOUT = "subscription.checkout";
    public static final String AUDIT_CANCELED = "subscription.canceled";
    public static final String AUDIT_CANCELED_BY_PLATFORM = "subscription.canceled-by-platform";
    static final int MAX_REASON = 500;

    private static final Logger LOG = Logger.getLogger(Subscriptions.class);
    private static final int MAX_EMAIL = 320;

    /** {@code period} is MONTHLY (default) or ANNUAL. {@code payerEmail} defaults to the caller's email. */
    public record CheckoutRequest(String offer, String period, String promoCode, String payerEmail) {
    }

    public record CheckoutView(String url) {
    }

    public record SubscriptionView(UUID id, String product, Status status, ProductPlans.OfferRef offer,
            Period period, String currency, long amount, long listAmount, String payerEmail, Instant validUntil,
            Long introPrice, int introChargesLeft, Instant introUntil, String checkoutUrl, Instant createdAt,
            Instant activatedAt, Instant canceledAt) {
    }

    private final BillingProvider provider;
    private final PromotionCodes promos;
    private final Duration pendingTtl;
    private final Clock clock;

    @Inject
    public Subscriptions(BillingProvider provider, PromotionCodes promos,
            @ConfigProperty(name = "miot.billing.pending-ttl", defaultValue = "P2D") Duration pendingTtl) {
        this(provider, promos, pendingTtl, Clock.systemUTC());
    }

    Subscriptions(BillingProvider provider, PromotionCodes promos, Duration pendingTtl, Clock clock) {
        this.provider = provider;
        this.promos = promos;
        this.pendingTtl = pendingTtl;
        this.clock = clock;
    }

    /** A validated checkout request. {@code code} is the normalized discount code or null. */
    private record Order(String product, String offerCode, Period period, String payer, String code,
            String actor) {
    }

    /** What checkout resolved inside its transaction. */
    private record Context(Organization org, ProductOffer offer, ProductPrice price, ProductSubscription live,
            PromotionCode known) {
    }

    /**
     * Creates the subscription PENDING and its counterpart at the provider; answers the provider's checkout URL.
     * A repeated request with the same offer, period, payer and code answers the same URL.
     */
    public Uni<CheckoutView> checkout(String slug, String product, CheckoutRequest body, String actorEmail) {
        Order order;
        try {
            order = order(product, body, actorEmail);
        } catch (ProductRefused e) {
            return Uni.createFrom().failure(e);
        }
        return Panache.withTransaction(() -> context(slug, order).flatMap(ctx -> start(order, ctx, true)))
                .flatMap(view -> view != null ? Uni.createFrom().item(view)
                        : Panache.withTransaction(() -> context(slug, order).flatMap(ctx -> start(order, ctx, false))));
    }

    /** Locks the organization and its live subscription. Needs a transaction. */
    private Uni<Context> context(String slug, Order order) {
        return ProductOffers.lockOnSaleForSelection(order.product())
                .flatMap(p -> ProductOffers.requireSelectable(order.product(), order.offerCode()))
                .flatMap(offer -> ProductOffers.salePrice(offer, order.period(), provider.name())
                        .flatMap(price -> ProductOffers.organization(slug)
                                .flatMap(ProductPlans::lockedTopLevel)
                                .flatMap(org -> ProductSubscription.lockLive(org.id, order.product())
                                        .flatMap(live -> (order.code() == null
                                                ? Uni.createFrom().<PromotionCode>nullItem()
                                                : PromotionCode.findByCode(order.code()))
                                                .map(known -> new Context(org, offer, price, live, known))))));
    }

    private Order order(String product, CheckoutRequest body, String actorEmail) {
        if (!provider.configured()) {
            throw unavailable();
        }
        if (body == null || body.offer() == null || body.offer().isBlank()) {
            throw ProductRefused.badRequest("offer is required");
        }
        Period period = period(body.period());
        String code = PromotionCodes.normalize(body.promoCode());
        if (code != null && period != Period.MONTHLY) {
            throw PromotionCodes.invalidCode();
        }
        return new Order(product, body.offer(), period, payerEmail(body.payerEmail(), actorEmail), code, actorEmail);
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

    /**
     * Answers the checkout URL. A PENDING checkout with other values is canceled in its own transaction first, and
     * the answer is null: the caller starts again in a new transaction.
     */
    private Uni<CheckoutView> start(Order order, Context ctx, boolean mayReplace) {
        ProductSubscription live = ctx.live();
        if (live != null && (live.status != Status.PENDING || !mayReplace) && !sameCheckout(live, order, ctx)) {
            throw ProductRefused.conflict("subscription_exists", "The organization already has a subscription");
        }
        if (sameCheckout(live, order, ctx)) {
            if (ctx.known() != null && !ctx.known().matchesEmail(order.actor())) {
                throw PromotionCodes.invalidCode();
            }
            return Uni.createFrom().item(new CheckoutView(live.checkoutUrl));
        }
        if (live != null) {
            return cancelLive(live).replaceWith((CheckoutView) null);
        }
        return usable(order, ctx)
                .flatMap(u -> newSubscription(order, ctx, u).<ProductSubscription>persist()
                        .call(saved -> Panache.flush())
                        .call(saved -> u == null ? Uni.createFrom().voidItem()
                                : promos.take(u, ctx.org().id, saved.id, saved.offer, null, order.actor())))
                .flatMap(sub -> provider.create(new BillingProvider.NewSubscription(sub.id.toString(),
                                reason(ctx.offer(), order.period()), sub.payerEmail, sub.currentAmount, sub.currency,
                                order.period().months, sub.id.toString()))
                        .onFailure(BillingProviderException.class).transform(Subscriptions::refused)
                        .flatMap(created -> {
                            sub.externalId = created.externalId();
                            sub.checkoutUrl = created.checkoutUrl();
                            sub.providerStatus = "pending";
                            return audit(ctx.org(), order.actor(), AUDIT_CHECKOUT, sub, null)
                                    .replaceWith(new CheckoutView(sub.checkoutUrl));
                        }));
    }

    private static boolean sameCheckout(ProductSubscription live, Order order, Context ctx) {
        if (live == null || live.status != Status.PENDING || live.checkoutUrl == null) {
            return false;
        }
        boolean sameCode = order.code() == null
                ? live.promotionCodeId == null
                : ctx.known() != null && ctx.known().id.equals(live.promotionCodeId);
        return sameCode && live.offer.equals(ctx.offer().code()) && live.period == order.period()
                && live.payerEmail.equals(order.payer());
    }

    /** The order's code when the organization may use it on the offer, or null without a code. */
    private Uni<PromotionCodes.Usable> usable(Order order, Context ctx) {
        if (order.code() == null) {
            return Uni.createFrom().nullItem();
        }
        return promos.usable(ctx.org().id, order.product(), order.code(), ctx.offer().code(), order.actor())
                .invoke(u -> {
                    if (introAmount(u, ctx.price()) == Discount.NOT_APPLICABLE) {
                        throw PromotionCodes.invalidCode();
                    }
                });
    }

    private static long introAmount(PromotionCodes.Usable u, ProductPrice price) {
        return Discount.introAmount(u.coupon(), price.amount, price.currency);
    }

    private ProductSubscription newSubscription(Order order, Context ctx, PromotionCodes.Usable u) {
        Instant now = clock.instant();
        ProductSubscription sub = new ProductSubscription();
        sub.id = UUID.randomUUID();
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
        sub.createdBy = order.actor();
        sub.createdAt = now;
        sub.updatedAt = now;
        return sub;
    }

    private static String reason(ProductOffer offer, Period period) {
        return offer.name + (period == Period.ANNUAL ? " (anual)" : " (mensual)");
    }

    private Uni<ProductSubscription> cancelLive(ProductSubscription sub) {
        return cancelRemote(sub).flatMap(v -> cancelLocal(sub));
    }

    /** A refused cancel counts as done when the provider already shows the subscription canceled. */
    private Uni<Void> cancelRemote(ProductSubscription sub) {
        if (sub.externalId == null) {
            return Uni.createFrom().voidItem();
        }
        return provider.cancel(sub.externalId)
                .onFailure(e -> e instanceof BillingProviderException p && p.rejected())
                .recoverWithUni(e -> provider.subscription(sub.externalId).flatMap(remote ->
                        remote.state() == BillingProvider.SubscriptionState.CANCELED
                                ? Uni.createFrom().voidItem() : Uni.createFrom().<Void>failure(e)))
                .onFailure(BillingProviderException.class).transform(Subscriptions::refused);
    }

    @Scheduled(every = "${miot.billing.pending-expiry.every:1h}", delayed = "5m",
            concurrentExecution = Scheduled.ConcurrentExecution.SKIP)
    Uni<Void> scheduledExpiry() {
        if (!provider.configured()) {
            return Uni.createFrom().voidItem();
        }
        return expireStale().replaceWithVoid();
    }

    /** Cancels checkouts left PENDING longer than {@code miot.billing.pending-ttl}; answers how many. */
    public Uni<Integer> expireStale() {
        Instant cutoff = clock.instant().minus(pendingTtl);
        return Panache.withSession(() -> ProductSubscription.findPendingBefore(cutoff)).flatMap(rows -> {
            Uni<Integer> chain = Uni.createFrom().item(0);
            for (ProductSubscription row : rows) {
                chain = chain.flatMap(n -> Panache.withTransaction(() -> ProductSubscription.lockById(row.id)
                                .flatMap(sub -> sub == null || sub.status != Status.PENDING
                                        ? Uni.createFrom().item(n)
                                        : cancelLive(sub).replaceWith(n + 1)))
                        .onFailure().recoverWithItem(e -> {
                            LOG.warnf("Expiring checkout %s failed: %s", row.id, e.getMessage());
                            return n;
                        }));
            }
            return chain;
        });
    }

    /** Marks the subscription CANCELED; a PENDING one gives back its code redemption. Flushes. */
    private Uni<ProductSubscription> cancelLocal(ProductSubscription sub) {
        return PromotionCodes.release(sub).map(n -> {
            Instant now = clock.instant();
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

    private static Uni<ProductSubscription> required(ProductSubscription sub) {
        if (sub == null) {
            throw ProductRefused.notFound("subscription_not_found", "The organization has no subscription");
        }
        return Uni.createFrom().item(sub);
    }

    private static Uni<SubscriptionView> view(ProductSubscription s) {
        return ProductOffer.byCode(s.product, s.offer).map(offer -> new SubscriptionView(s.id, s.product, s.status,
                new ProductPlans.OfferRef(s.offer, offer == null ? s.offer : offer.name), s.period, s.currency,
                s.currentAmount, s.listAmount, s.payerEmail, s.paidUntil, s.introPrice, s.introChargesLeft,
                s.introUntil, s.status == Status.PENDING ? s.checkoutUrl : null, s.createdAt, s.activatedAt,
                s.canceledAt));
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

    private static Period period(String value) {
        if (value == null || value.isBlank()) {
            return Period.MONTHLY;
        }
        try {
            return Period.valueOf(value.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw ProductRefused.badRequest("period is MONTHLY or ANNUAL");
        }
    }

    private static String payerEmail(String given, String actorEmail) {
        String email = given == null || given.isBlank() ? actorEmail : given.trim();
        if (!looksLikeEmail(email)) {
            throw ProductRefused.badRequest("payerEmail must be an email address");
        }
        return email.toLowerCase(Locale.ROOT);
    }
}
