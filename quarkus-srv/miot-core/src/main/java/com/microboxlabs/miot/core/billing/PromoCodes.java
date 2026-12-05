package com.microboxlabs.miot.core.billing;

import com.microboxlabs.miot.core.iam.model.IamAuditEvent;
import com.microboxlabs.miot.core.product.ProductOffer;
import com.microboxlabs.miot.core.product.ProductOffers;
import com.microboxlabs.miot.core.product.ProductRefused;
import io.quarkus.hibernate.reactive.panache.Panache;
import io.smallrye.mutiny.Uni;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * The platform's first discount code endpoints, kept with their request and response shapes. A discount code is an
 * INTRO_PRICE coupon with one promotion code of the same text; the list shows the codes of INTRO_PRICE coupons.
 */
@ApplicationScoped
@SuppressWarnings("java:S3252") // Reactive Panache generates static methods per entity.
public class PromoCodes {

    public static final String AUDIT_CREATED = "promo-code.created";
    public static final String AUDIT_DEACTIVATED = "promo-code.deactivated";

    private static final int MAX_INTRO_MONTHS = 24;

    public record CreateRequest(String code, List<String> offers, Long introPrice, Integer introMonths,
            Integer maxRedemptions, String validFrom, String validUntil) {
    }

    public record PromoView(String code, String product, List<String> offers, long introPrice, int introMonths,
            Integer maxRedemptions, int redemptions, Instant validFrom, Instant validUntil, boolean active,
            Instant createdAt) {
    }

    private final MinimumCharges minimum;

    @Inject
    public PromoCodes(MinimumCharges minimum) {
        this.minimum = minimum;
    }

    public Uni<PromoView> create(String product, CreateRequest body, String actor) {
        if (body == null) {
            throw ProductRefused.badRequest("A body is required");
        }
        String code = PromotionCodes.normalize(body.code());
        if (code == null || !PromotionCodes.CODE.matcher(code).matches()) {
            throw ProductRefused.badRequest("code is 3 to 40 letters, digits, hyphens or underscores");
        }
        if (body.introPrice() == null || body.introPrice() <= 0) {
            throw ProductRefused.badRequest("introPrice must be a positive whole amount");
        }
        if (body.introMonths() == null || body.introMonths() < 1 || body.introMonths() > MAX_INTRO_MONTHS) {
            throw ProductRefused.badRequest("introMonths must be between 1 and " + MAX_INTRO_MONTHS);
        }
        Integer max = Coupons.maxRedemptions(body.maxRedemptions());
        if (body.offers() == null || body.offers().isEmpty()) {
            throw ProductRefused.badRequest("offers must name at least one offer");
        }
        Instant from = Coupons.instant(body.validFrom(), "validFrom");
        Instant until = Coupons.window(from, Coupons.instant(body.validUntil(), "validUntil"));
        return Panache.withTransaction(() -> ProductOffers.lockForSelection(product)
                .flatMap(p -> soldOffers(product, body.offers()))
                .flatMap(offers -> PromotionCode.findByCode(code).flatMap(existing -> {
                    if (existing != null) {
                        throw PromotionCode.codeExists();
                    }
                    minimum.require(body.introPrice(), offers.get(0).currency);
                    Instant now = Instant.now();
                    Coupon coupon = new Coupon();
                    coupon.product = product;
                    coupon.name = code;
                    coupon.type = Coupon.Type.INTRO_PRICE;
                    coupon.value = body.introPrice();
                    coupon.currency = offers.get(0).currency;
                    coupon.months = body.introMonths();
                    coupon.offers = Coupons.toJson(offers.stream().map(ProductOffer::code).toList());
                    coupon.validFrom = from;
                    coupon.validUntil = until;
                    coupon.maxRedemptions = max;
                    coupon.active = true;
                    coupon.createdBy = actor;
                    coupon.createdAt = now;
                    coupon.updatedBy = actor;
                    coupon.updatedAt = now;
                    return coupon.<Coupon>persist().call(saved -> Panache.flush()).flatMap(saved -> {
                        PromotionCode row = Coupons.newCode(saved, code, max, null, actor);
                        return row.<PromotionCode>persist().call(c -> Panache.flush())
                                .call(c -> audit(actor, AUDIT_CREATED, c, saved))
                                .map(c -> view(c, saved));
                    });
                }))).onFailure(PromotionCode::duplicateCode).transform(e -> PromotionCode.codeExists());
    }

    public Uni<List<PromoView>> list(String product) {
        return Panache.withSession(() -> ProductOffers.requireProduct(product)
                .flatMap(p -> Coupon.ofProduct(product))
                .flatMap(coupons -> {
                    Map<Long, Coupon> intro = coupons.stream().filter(c -> c.type == Coupon.Type.INTRO_PRICE)
                            .collect(Collectors.toMap(c -> c.id, Function.identity()));
                    if (intro.isEmpty()) {
                        return Uni.createFrom().item(List.<PromoView>of());
                    }
                    return PromotionCode.ofCoupons(List.copyOf(intro.keySet())).map(codes -> codes.stream()
                            .map(c -> view(c, intro.get(c.couponId))).toList());
                }));
    }

    public Uni<PromoView> deactivate(String product, String code, String actor) {
        String normalized = PromotionCodes.normalize(code);
        return Panache.withTransaction(() -> PromotionCode.lockByCode(normalized)
                .flatMap(row -> (row == null ? Uni.createFrom().<Coupon>nullItem()
                        : Coupon.<Coupon>findById(row.couponId)).flatMap(coupon -> {
                            if (row == null || coupon == null || coupon.type != Coupon.Type.INTRO_PRICE
                                    || !coupon.product.equals(product)) {
                                throw ProductRefused.notFound("promo_code_not_found", "Unknown code");
                            }
                            row.active = false;
                            row.updatedBy = actor;
                            row.updatedAt = Instant.now();
                            return audit(actor, AUDIT_DEACTIVATED, row, coupon).replaceWith(view(row, coupon));
                        })));
    }

    private static Uni<List<ProductOffer>> soldOffers(String product, List<String> requested) {
        Uni<List<ProductOffer>> chain = Uni.createFrom().item(new ArrayList<>());
        for (String code : requested) {
            chain = chain.flatMap(found -> ProductOffers.requireSelectable(product, code).map(offer -> {
                if (!offer.purchasable) {
                    throw ProductRefused.badRequest("Offer " + offer.code() + " is not sold online");
                }
                if (found.stream().noneMatch(o -> o.code().equals(offer.code()))) {
                    found.add(offer);
                }
                return found;
            }));
        }
        return chain;
    }

    private static Uni<Void> audit(String actor, String action, PromotionCode code, Coupon coupon) {
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("product", coupon.product);
        detail.put("introPrice", coupon.value);
        detail.put("introMonths", coupon.months);
        detail.put("maxRedemptions", code.maxRedemptions);
        return IamAuditEvent.of(null, actor, action, code.code, detail).persist().replaceWithVoid();
    }

    private static PromoView view(PromotionCode c, Coupon coupon) {
        Instant until = c.expiresAt;
        if (coupon.validUntil != null && (until == null || coupon.validUntil.isBefore(until))) {
            until = coupon.validUntil;
        }
        return new PromoView(c.code, coupon.product, Coupons.offers(coupon), coupon.value, coupon.months,
                c.maxRedemptions, c.redemptions, coupon.validFrom, until, c.active && coupon.active, c.createdAt);
    }
}
