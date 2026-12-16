package com.microboxlabs.miot.core.billing;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.microboxlabs.miot.core.iam.FixedWindowLimiter;
import com.microboxlabs.miot.core.iam.model.IamAuditEvent;
import com.microboxlabs.miot.core.model.Organization;
import com.microboxlabs.miot.core.product.ProductOffer;
import com.microboxlabs.miot.core.product.ProductOffers;
import com.microboxlabs.miot.core.product.ProductPlan;
import com.microboxlabs.miot.core.product.ProductPlans;
import com.microboxlabs.miot.core.product.ProductRefused;
import com.microboxlabs.miot.core.product.ProductSubscription;
import com.microboxlabs.miot.core.product.ProductSubscription.Period;
import io.quarkus.hibernate.reactive.panache.Panache;
import io.smallrye.mutiny.Uni;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import org.eclipse.microprofile.config.inject.ConfigProperty;

/**
 * Checking and redeeming promotion codes. An unknown, expired, used-up, inactive or restricted code, and a code the
 * organization's coupon was already redeemed with, all answer the same 422 {@value #INVALID_CODE}. Each organization
 * has a limited number of checks per window.
 */
@ApplicationScoped
@SuppressWarnings("java:S3252") // Reactive Panache generates static methods per entity.
public class PromotionCodes {

    public static final String INVALID_CODE = "promo_code_invalid";
    public static final String AUDIT_REDEEMED = "promotion-code.redeemed";

    static final Pattern CODE = Pattern.compile("[A-Z0-9_-]{3,40}");

    /**
     * What an organization learns about a valid code. {@code introPrice} is the amount of the first
     * {@code introMonths} monthly charges; null when it depends on an offer that was not given. {@code type} is
     * absent for an introductory price; a COURTESY code has {@code introPrice} 0.
     */
    public record Check(String code, List<String> offers, Long introPrice, int introMonths,
            @JsonInclude(JsonInclude.Include.NON_NULL) Coupon.Type type) {
    }

    /** {@code offer} is optional when the coupon names one offer. */
    public record RedeemRequest(String code, String offer) {
    }

    /** A code the organization may redeem, and its coupon. */
    public record Usable(PromotionCode code, Coupon coupon) {
    }

    private final FixedWindowLimiter limiter;
    private final ProductPlans plans;
    private final BillingProvider provider;
    private final MinimumCharges minimum;
    private final Clock clock;

    @Inject
    public PromotionCodes(@ConfigProperty(name = "miot.billing.promo.rate-limit", defaultValue = "10") int limit,
            @ConfigProperty(name = "miot.billing.promo.rate-window", defaultValue = "PT1H") Duration window,
            ProductPlans plans, BillingProvider provider, MinimumCharges minimum) {
        this(limit, window, plans, provider, minimum, Clock.systemUTC());
    }

    PromotionCodes(int limit, Duration window, ProductPlans plans, BillingProvider provider, MinimumCharges minimum,
            Clock clock) {
        this.limiter = new FixedWindowLimiter(limit, window, clock);
        this.plans = plans;
        this.provider = provider;
        this.minimum = minimum;
        this.clock = clock;
    }

    /**
     * An owner checks a code for the organization before paying. Counts against the organization's limit. 422
     * {@value MinimumCharges#BELOW_MINIMUM} when the discounted amount is known and below the minimum charge.
     */
    public Uni<Check> check(String slug, String product, String code, String offer, String email) {
        return Panache.withSession(() -> ProductOffers.requireOnSale(product)
                .flatMap(p -> ProductOffers.organization(slug))
                .map(ProductPlans::topLevel)
                .flatMap(org -> usable(org.id, product, code, offer, email))
                .flatMap(u -> {
                    Coupon c = u.coupon();
                    if (c.type == Coupon.Type.INTRO_PRICE) {
                        minimum.require(c.value, c.currency);
                    }
                    if (offer == null || c.type == Coupon.Type.COURTESY || c.type == Coupon.Type.INTRO_PRICE) {
                        return Uni.createFrom().item(check(u, null));
                    }
                    return ProductOffers.require(product, offer)
                            .flatMap(o -> ProductOffers.salePrice(o, Period.MONTHLY, provider.name())
                                    .onFailure(ProductRefused.class).transform(e -> invalidCode()))
                            .map(price -> {
                                long amount = Discount.introAmount(c, price.amount, price.currency);
                                if (amount == Discount.NOT_APPLICABLE) {
                                    throw invalidCode();
                                }
                                minimum.require(amount, price.currency);
                                return check(u, amount);
                            });
                }));
    }

    private static Check check(Usable u, Long amount) {
        Coupon c = u.coupon();
        Long introPrice = switch (c.type) {
            case INTRO_PRICE -> c.value;
            case COURTESY -> 0L;
            default -> amount;
        };
        return new Check(u.code().code, Coupons.offers(c), introPrice, c.months,
                c.type == Coupon.Type.INTRO_PRICE ? null : c.type);
    }

    /**
     * The code and its coupon when the organization may redeem it on the offer (any of the coupon's offers when
     * {@code offer} is null); else 422 {@value #INVALID_CODE}. {@code email} is the caller's, for codes limited to
     * an e-mail. Counts one attempt against the organization's limit: 429 {@code too_many_attempts}. Needs a session.
     */
    public Uni<Usable> usable(Long organizationId, String product, String code, String offer, String email) {
        if (!limiter.tryAcquire(String.valueOf(organizationId))) {
            return Uni.createFrom().failure(new ProductRefused(429, "too_many_attempts",
                    "Too many code checks; try again later"));
        }
        String normalized = normalize(code);
        if (normalized == null || !CODE.matcher(normalized).matches()) {
            return Uni.createFrom().failure(invalidCode());
        }
        Instant now = clock.instant();
        return PromotionCode.findByCode(normalized).flatMap(promo -> promo == null
                ? Uni.createFrom().<Usable>failure(invalidCode())
                : Coupon.<Coupon>findById(promo.couponId).flatMap(coupon -> {
                    if (!redeemable(coupon, promo, product, offer, organizationId, email, now)) {
                        throw invalidCode();
                    }
                    return PromotionRedemption.exists(organizationId, coupon.id).map(used -> {
                        if (Boolean.TRUE.equals(used)) {
                            throw invalidCode();
                        }
                        return new Usable(promo, coupon);
                    });
                }));
    }

    /** Every rule of a code and its coupon except the one redemption per organization and coupon. */
    public static boolean redeemable(Coupon coupon, PromotionCode code, String product, String offer,
            Long organizationId, String email, Instant now) {
        return coupon != null && code.active && coupon.active && coupon.product.equals(product)
                && (offer == null || Coupons.offers(coupon).contains(offer.trim().toUpperCase(Locale.ROOT)))
                && inWindow(coupon, code, now)
                && belowLimit(coupon.redemptions, coupon.maxRedemptions)
                && belowLimit(code.redemptions, code.maxRedemptions)
                && (code.organizationId == null || code.organizationId.equals(organizationId))
                && code.matchesEmail(email);
    }

    private static boolean inWindow(Coupon coupon, PromotionCode code, Instant now) {
        return (coupon.validFrom == null || !coupon.validFrom.isAfter(now))
                && (coupon.validUntil == null || coupon.validUntil.isAfter(now))
                && (code.expiresAt == null || code.expiresAt.isAfter(now));
    }

    private static boolean belowLimit(int redemptions, Integer maximum) {
        return maximum == null || redemptions < maximum;
    }

    /**
     * Takes one redemption of the code and its coupon and records it for the organization; 422 {@value #INVALID_CODE}
     * when another caller took the last one. Needs a transaction with the organization locked.
     */
    Uni<PromotionRedemption> take(Usable u, Long organizationId, UUID subscriptionId, String offer,
            Instant planValidUntil, String actor) {
        Instant now = clock.instant();
        return PromotionCode.take(u.code().id, now)
                .flatMap(code -> Boolean.TRUE.equals(code) ? Coupon.take(u.coupon().id, now)
                        : Uni.createFrom().item(false))
                .flatMap(taken -> {
                    if (!Boolean.TRUE.equals(taken)) {
                        throw invalidCode();
                    }
                    PromotionRedemption row = new PromotionRedemption();
                    row.promotionCodeId = u.code().id;
                    row.couponId = u.coupon().id;
                    row.organizationId = organizationId;
                    row.subscriptionId = subscriptionId;
                    row.offer = offer;
                    row.planValidUntil = planValidUntil;
                    row.redeemedBy = actor;
                    row.redeemedAt = now;
                    return row.<PromotionRedemption>persist().call(saved -> Panache.flush());
                });
    }

    /**
     * Gives back the redemption a subscription took at checkout, when it is canceled before any approved charge.
     * Needs a transaction.
     */
    static Uni<Void> release(ProductSubscription sub) {
        if (!sub.provisional() || sub.promotionCodeId == null) {
            return Uni.createFrom().voidItem();
        }
        return PromotionRedemption.<PromotionRedemption>find("subscriptionId", sub.id).firstResult()
                .flatMap(r -> r == null ? Uni.createFrom().voidItem()
                        : PromotionCode.release(r.promotionCodeId)
                                .flatMap(n -> Coupon.release(r.couponId))
                                .flatMap(n -> PromotionRedemption.deleteOfSubscription(sub.id))
                                .replaceWithVoid());
    }

    static Uni<Void> releaseAfterCancellation(ProductSubscription sub, BillingProvider provider) {
        if (!sub.provisional() || sub.promotionCodeId == null) {
            return Uni.createFrom().voidItem();
        }
        return provider.canReleaseRedemption(sub.externalId)
                .onFailure(BillingProviderException.class).recoverWithItem(false)
                .flatMap(canRelease -> Boolean.TRUE.equals(canRelease) ? release(sub) : Uni.createFrom().voidItem());
    }

    /**
     * Redeems a COURTESY code: the organization gets the coupon's offer as a platform plan (source PROMO) for the
     * coupon's months, with no provider subscription. A PROMO plan in force is extended. 409
     * {@code subscription_exists} while a subscription is live, 409 {@code plan_exists} while a MANUAL
     * plan is in force. Any other code answers {@value #INVALID_CODE}: discount codes are redeemed at checkout.
     */
    public Uni<ProductPlans.PlanView> redeem(String slug, String product, RedeemRequest body, String actor) {
        if (body == null || normalize(body.code()) == null) {
            return Uni.createFrom().failure(invalidCode());
        }
        return Panache.withTransaction(() -> ProductOffers.lockOnSaleForSelection(product)
                .flatMap(p -> ProductOffers.organization(slug))
                .flatMap(ProductPlans::lockedTopLevel)
                .flatMap(org -> usable(org.id, product, body.code(), body.offer(), actor)
                        .flatMap(u -> courtesy(org, product, u, body.offer(), actor))
                        .flatMap(saved -> plans.effective(org.id, product))));
    }

    private Uni<ProductPlan> courtesy(Organization org, String product, Usable u, String requestedOffer,
            String actor) {
        Coupon coupon = u.coupon();
        if (coupon.type != Coupon.Type.COURTESY) {
            throw invalidCode();
        }
        List<String> offers = Coupons.offers(coupon);
        if (requestedOffer == null && offers.size() > 1) {
            throw ProductRefused.badRequest("offer is required: the code grants one of " + offers);
        }
        String offerCode = requestedOffer == null ? offers.get(0) : requestedOffer.trim().toUpperCase(Locale.ROOT);
        Instant now = clock.instant();
        return ProductSubscription.findLive(org.id, product).flatMap(live -> {
            if (live != null) {
                throw ProductRefused.conflict("subscription_exists", "The organization already has a subscription");
            }
            return ProductPlan.find(org.id, product);
        }).flatMap(existing -> {
            boolean inForce = ProductPlans.inForce(existing, now);
            if (inForce && existing.source == ProductPlan.Source.MANUAL) {
                throw ProductRefused.conflict("plan_exists", "The organization already has a platform plan");
            }
            Instant from = inForce && existing.validUntil != null && existing.offer.equals(offerCode)
                    ? existing.validUntil : now;
            Instant until = from.atOffset(ZoneOffset.UTC).plusMonths(coupon.months).toInstant();
            return ProductOffers.requireSelectable(product, offerCode)
                    .flatMap(offer -> take(u, org.id, null, offer.code(), until, actor)
                            .flatMap(r -> plans.save(org, product, existing, offer.code(), ProductPlan.Source.PROMO,
                                    until, actor))
                            .call(saved -> audit(org, actor, u, offer, until)));
        });
    }

    private static Uni<Void> audit(Organization org, String actor, Usable u, ProductOffer offer, Instant until) {
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("product", u.coupon().product);
        detail.put("code", u.code().code);
        detail.put("coupon", u.coupon().id);
        detail.put("type", u.coupon().type.name());
        detail.put("offer", offer.code());
        detail.put("validUntil", until.toString());
        return IamAuditEvent.of(org.id, actor, AUDIT_REDEEMED, org.slug, detail).persist().replaceWithVoid();
    }

    public static ProductRefused invalidCode() {
        return new ProductRefused(422, INVALID_CODE, "The code is not valid");
    }

    static String normalize(String code) {
        return code == null || code.isBlank() ? null : code.trim().toUpperCase(Locale.ROOT);
    }
}
