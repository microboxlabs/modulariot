package com.microboxlabs.miot.core.billing;

import com.microboxlabs.miot.core.billing.BillingProvider.ProviderException;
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
import io.smallrye.mutiny.Uni;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.time.Clock;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.regex.Pattern;

/** An organization owner's subscription to a product: checkout, read and cancel. */
@ApplicationScoped
public class Subscriptions {

    public static final String AUDIT_CHECKOUT = "subscription.checkout";
    public static final String AUDIT_CANCELED = "subscription.canceled";

    private static final Pattern EMAIL = Pattern.compile("[^@\\s]{1,64}@[^@\\s]+\\.[^@\\s]+");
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
    private final Clock clock;

    @Inject
    public Subscriptions(BillingProvider provider, PromoCodes promos) {
        this(provider, promos, Clock.systemUTC());
    }

    Subscriptions(BillingProvider provider, PromoCodes promos, Clock clock) {
        this.provider = provider;
        this.promos = promos;
        this.clock = clock;
    }

    /**
     * Creates the subscription PENDING and its counterpart at the provider; answers the provider's checkout URL.
     * A repeated request with the same offer, period, payer and code answers the same URL.
     */
    public Uni<CheckoutView> checkout(String slug, String product, CheckoutRequest body, String actorEmail) {
        if (!provider.configured()) {
            return Uni.createFrom().failure(unavailable());
        }
        if (body == null || body.offer() == null || body.offer().isBlank()) {
            return Uni.createFrom().failure(ProductRefused.badRequest("offer is required"));
        }
        Period period;
        String payer;
        try {
            period = period(body.period());
            payer = payerEmail(body.payerEmail(), actorEmail);
        } catch (ProductRefused e) {
            return Uni.createFrom().failure(e);
        }
        String code = PromoCodes.normalize(body.promoCode());
        if (code != null && period != Period.MONTHLY) {
            return Uni.createFrom().failure(PromoCodes.invalid());
        }
        return Panache.withTransaction(() -> ProductOffers.requireProduct(product)
                .flatMap(p -> ProductOffers.require(product, body.offer()))
                .flatMap(offer -> {
                    Long price = period == Period.ANNUAL ? offer.annualPrice : offer.monthlyPrice;
                    if (!offer.purchasable || price == null) {
                        throw new ProductRefused(422, "offer_not_purchasable",
                                "This offer is not sold online for this period");
                    }
                    return ProductOffers.organization(slug)
                            .flatMap(ProductPlans::lockedTopLevel)
                            .flatMap(org -> ProductSubscription.findLive(org.id, product)
                                    .flatMap(live -> (code == null ? Uni.createFrom().<PromoCode>nullItem()
                                            : PromoCode.findByCode(code))
                                            .flatMap(known -> start(org, offer, period, price, payer, code, known,
                                                    live, actorEmail))));
                }));
    }

    public Uni<SubscriptionView> current(String slug, String product) {
        return Panache.withSession(() -> ProductOffers.requireProduct(product)
                .flatMap(p -> ProductOffers.organization(slug))
                .flatMap(org -> ProductSubscription.findLive(ProductOffers.rootId(org), product)
                        .flatMap(live -> live != null ? Uni.createFrom().item(live)
                                : ProductSubscription.findLatest(ProductOffers.rootId(org), product)))
                .flatMap(Subscriptions::required)
                .flatMap(Subscriptions::view));
    }

    /** Cancels the live subscription; access stays until the end of the paid period. */
    public Uni<SubscriptionView> cancel(String slug, String product, String actor) {
        return Panache.withTransaction(() -> ProductOffers.requireProduct(product)
                .flatMap(p -> ProductOffers.organization(slug))
                .flatMap(ProductPlans::lockedTopLevel)
                .flatMap(org -> ProductSubscription.findLive(org.id, product)
                        .flatMap(Subscriptions::required)
                        .flatMap(sub -> cancelLive(sub)
                                .call(canceled -> audit(org, actor, AUDIT_CANCELED, canceled)))))
                .flatMap(sub -> Panache.withSession(() -> view(sub)));
    }

    private Uni<CheckoutView> start(Organization org, ProductOffer offer, Period period, long price, String payer,
            String code, PromoCode known, ProductSubscription live, String actor) {
        if (live != null && live.status != Status.PENDING) {
            throw ProductRefused.conflict("subscription_exists", "The organization already has a subscription");
        }
        if (live != null && live.checkoutUrl != null && live.offer.equals(offer.code()) && live.period == period
                && live.payerEmail.equals(payer)
                && Objects.equals(live.promoCodeId, known == null ? null : known.id)
                && (code == null) == (known == null)) {
            return Uni.createFrom().item(new CheckoutView(live.checkoutUrl));
        }
        Uni<PromoCode> promo = code == null ? Uni.createFrom().nullItem()
                : Uni.createFrom().deferred(() -> promos.usable(org.id, offer.product(), code, offer.code()))
                        .call(p -> PromoCode.redeem(p.id, clock.instant()).invoke(taken -> {
                            if (!Boolean.TRUE.equals(taken)) {
                                throw PromoCodes.invalid();
                            }
                        }));
        Uni<Void> replaced = live == null ? Uni.createFrom().voidItem() : cancelLocal(live).replaceWithVoid();
        return replaced.flatMap(v -> promo).flatMap(p -> {
            Instant now = clock.instant();
            ProductSubscription sub = new ProductSubscription();
            sub.id = UUID.randomUUID();
            sub.organizationId = org.id;
            sub.product = offer.product();
            sub.offer = offer.code();
            sub.period = period;
            sub.status = Status.PENDING;
            sub.provider = provider.name();
            sub.currency = offer.currency;
            sub.listAmount = price;
            sub.currentAmount = p == null ? price : p.introPrice;
            sub.payerEmail = payer;
            sub.promoCodeId = p == null ? null : p.id;
            sub.introPrice = p == null ? null : p.introPrice;
            sub.introMonths = p == null ? null : p.introMonths;
            sub.introChargesLeft = p == null ? 0 : p.introMonths;
            sub.createdBy = actor;
            sub.createdAt = now;
            sub.updatedAt = now;
            String reason = offer.name + (period == Period.ANNUAL ? " (anual)" : " (mensual)");
            return sub.<ProductSubscription>persist()
                    .call(saved -> Panache.flush())
                    .flatMap(saved -> provider.create(new BillingProvider.NewSubscription(sub.id.toString(), reason,
                                    payer, sub.currentAmount, sub.currency, period.months, sub.id.toString()))
                            .onFailure(ProviderException.class).transform(Subscriptions::refused))
                    .flatMap(created -> {
                        sub.externalId = created.externalId();
                        sub.checkoutUrl = created.checkoutUrl();
                        sub.providerStatus = "pending";
                        return audit(org, actor, AUDIT_CHECKOUT, sub).replaceWith(new CheckoutView(sub.checkoutUrl));
                    })
                    .call(view -> live == null ? Uni.createFrom().voidItem() : cancelRemote(live));
        });
    }

    private Uni<ProductSubscription> cancelLive(ProductSubscription sub) {
        return cancelRemote(sub).flatMap(v -> cancelLocal(sub));
    }

    private Uni<Void> cancelRemote(ProductSubscription sub) {
        return sub.externalId == null ? Uni.createFrom().voidItem()
                : provider.cancel(sub.externalId).onFailure(ProviderException.class).transform(Subscriptions::refused);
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
        ProviderException p = (ProviderException) e;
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
        if (email == null || email.length() > MAX_EMAIL || !EMAIL.matcher(email).matches()) {
            throw ProductRefused.badRequest("payerEmail must be an email address");
        }
        return email.toLowerCase(Locale.ROOT);
    }
}
