package com.microboxlabs.miot.core.billing;

import com.microboxlabs.miot.core.iam.model.IamAuditEvent;
import com.microboxlabs.miot.core.model.Organization;
import com.microboxlabs.miot.core.product.ProductOffer;
import com.microboxlabs.miot.core.product.ProductOffers;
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
    private final PromoCodes promos;
    private final Duration pendingTtl;
    private final Clock clock;

    @Inject
    public Subscriptions(BillingProvider provider, PromoCodes promos,
            @ConfigProperty(name = "miot.billing.pending-ttl", defaultValue = "P2D") Duration pendingTtl) {
        this(provider, promos, pendingTtl, Clock.systemUTC());
    }

    Subscriptions(BillingProvider provider, PromoCodes promos, Duration pendingTtl, Clock clock) {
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
    private record Context(Organization org, ProductOffer offer, long price, ProductSubscription live,
            PromoCode known) {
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
    private static Uni<Context> context(String slug, Order order) {
        return ProductOffers.requireProduct(order.product())
                .flatMap(p -> ProductOffers.require(order.product(), order.offerCode()))
                .flatMap(offer -> ProductOffers.organization(slug)
                        .flatMap(ProductPlans::lockedTopLevel)
                        .flatMap(org -> ProductSubscription.lockLive(org.id, order.product())
                                .flatMap(live -> (order.code() == null ? Uni.createFrom().<PromoCode>nullItem()
                                        : PromoCode.findByCode(order.code()))
                                        .map(known -> new Context(org, offer, price(offer, order.period()), live,
                                                known)))));
    }

    private Order order(String product, CheckoutRequest body, String actorEmail) {
        if (!provider.configured()) {
            throw unavailable();
        }
        if (body == null || body.offer() == null || body.offer().isBlank()) {
            throw ProductRefused.badRequest("offer is required");
        }
        Period period = period(body.period());
        String code = PromoCodes.normalize(body.promoCode());
        if (code != null && period != Period.MONTHLY) {
            throw PromoCodes.invalidCode();
        }
        return new Order(product, body.offer(), period, payerEmail(body.payerEmail(), actorEmail), code, actorEmail);
    }

    private static long price(ProductOffer offer, Period period) {
        Long price = period == Period.ANNUAL ? offer.annualPrice : offer.monthlyPrice;
        if (!offer.purchasable || price == null) {
            throw new ProductRefused(422, "offer_not_purchasable", "This offer is not sold online for this period");
        }
        return price;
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
                        .flatMap(sub -> cancelLive(sub)
                                .call(canceled -> audit(org, actor, AUDIT_CANCELED, canceled)))))
                .flatMap(sub -> Panache.withSession(() -> view(sub)));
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
            return Uni.createFrom().item(new CheckoutView(live.checkoutUrl));
        }
        if (live != null) {
            return cancelLive(live).replaceWith((CheckoutView) null);
        }
        return redeem(order, ctx)
                .flatMap(promo -> newSubscription(order, ctx, promo).<ProductSubscription>persist())
                .call(saved -> Panache.flush())
                .flatMap(sub -> provider.create(new BillingProvider.NewSubscription(sub.id.toString(),
                                reason(ctx.offer(), order.period()), sub.payerEmail, sub.currentAmount, sub.currency,
                                order.period().months, sub.id.toString()))
                        .onFailure(BillingProviderException.class).transform(Subscriptions::refused)
                        .flatMap(created -> {
                            sub.externalId = created.externalId();
                            sub.checkoutUrl = created.checkoutUrl();
                            sub.providerStatus = "pending";
                            return audit(ctx.org(), order.actor(), AUDIT_CHECKOUT, sub)
                                    .replaceWith(new CheckoutView(sub.checkoutUrl));
                        }));
    }

    private static boolean sameCheckout(ProductSubscription live, Order order, Context ctx) {
        if (live == null || live.status != Status.PENDING || live.checkoutUrl == null) {
            return false;
        }
        boolean sameCode = order.code() == null
                ? live.promoCodeId == null
                : ctx.known() != null && ctx.known().id.equals(live.promoCodeId);
        return sameCode && live.offer.equals(ctx.offer().code()) && live.period == order.period()
                && live.payerEmail.equals(order.payer());
    }

    /** Takes one redemption of the order's code, or answers null without a code. */
    private Uni<PromoCode> redeem(Order order, Context ctx) {
        if (order.code() == null) {
            return Uni.createFrom().nullItem();
        }
        return promos.usable(ctx.org().id, order.product(), order.code(), ctx.offer().code())
                .call(p -> PromoCode.redeem(p.id, clock.instant()).invoke(taken -> {
                    if (!Boolean.TRUE.equals(taken)) {
                        throw PromoCodes.invalidCode();
                    }
                }));
    }

    private ProductSubscription newSubscription(Order order, Context ctx, PromoCode promo) {
        Instant now = clock.instant();
        ProductSubscription sub = new ProductSubscription();
        sub.id = UUID.randomUUID();
        sub.organizationId = ctx.org().id;
        sub.product = order.product();
        sub.offer = ctx.offer().code();
        sub.period = order.period();
        sub.status = Status.PENDING;
        sub.provider = provider.name();
        sub.currency = ctx.offer().currency;
        sub.listAmount = ctx.price();
        sub.currentAmount = ctx.price();
        sub.payerEmail = order.payer();
        if (promo != null) {
            sub.currentAmount = promo.introPrice;
            sub.promoCodeId = promo.id;
            sub.introPrice = promo.introPrice;
            sub.introMonths = promo.introMonths;
            sub.introChargesLeft = promo.introMonths;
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
        Uni<Integer> released = sub.status == Status.PENDING && sub.promoCodeId != null
                ? PromoCode.release(sub.promoCodeId) : Uni.createFrom().item(0);
        return released.map(n -> {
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

    private static Uni<Void> audit(Organization org, String actor, String action, ProductSubscription sub) {
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("product", sub.product);
        detail.put("subscription", sub.id.toString());
        detail.put("offer", sub.offer);
        detail.put("period", sub.period.name());
        detail.put("amount", sub.currentAmount);
        detail.put("promoCodeId", sub.promoCodeId);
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
