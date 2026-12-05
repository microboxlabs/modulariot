package com.microboxlabs.miot.core.billing;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.microboxlabs.miot.core.iam.model.IamAuditEvent;
import com.microboxlabs.miot.core.model.Organization;
import com.microboxlabs.miot.core.product.Currencies;
import com.microboxlabs.miot.core.product.ProductOffers;
import com.microboxlabs.miot.core.product.ProductPlans;
import com.microboxlabs.miot.core.product.ProductRefused;
import io.quarkus.hibernate.reactive.panache.Panache;
import io.quarkus.panache.common.Parameters;
import io.smallrye.mutiny.Uni;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/** Platform owners manage a product's coupons, their promotion codes, and read the redemptions. */
@ApplicationScoped
@SuppressWarnings("java:S3252") // Reactive Panache generates static methods per entity.
public class Coupons {

    public static final String AUDIT_COUPON_CREATED = "coupon.created";
    public static final String AUDIT_COUPON_UPDATED = "coupon.updated";
    public static final String AUDIT_COUPON_DEACTIVATED = "coupon.deactivated";
    public static final String AUDIT_CODE_CREATED = "promotion-code.created";
    public static final String AUDIT_CODES_GENERATED = "promotion-code.generated";
    public static final String AUDIT_CODE_DEACTIVATED = "promotion-code.deactivated";

    public static final int MAX_BATCH = 500;
    static final int MAX_MONTHS = 36;

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final Pattern PREFIX = Pattern.compile("[A-Z0-9]{1,20}");
    private static final String ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final int RANDOM_LENGTH = 10;
    private static final int MAX_NAME = 80;
    private static final String PRODUCT = "product";
    private static final String COUPON = "coupon";
    private static final String EXPIRES_AT = "expiresAt";

    private final SecureRandom random = new SecureRandom();
    private final MinimumCharges minimum;

    @Inject
    public Coupons(MinimumCharges minimum) {
        this.minimum = minimum;
    }

    /** {@code value} and {@code currency} as {@link Coupon} describes them. */
    public record CouponRequest(String name, String type, Long value, String currency, Integer months,
            List<String> offers, String validFrom, String validUntil, Integer maxRedemptions) {
    }

    /** The type, value, currency and months of a coupon do not change. */
    public record CouponUpdate(String name, List<String> offers, String validFrom, String validUntil,
            Integer maxRedemptions) {
    }

    public record CouponView(Long id, String product, String name, Coupon.Type type, Long value, String currency,
            int months, List<String> offers, Instant validFrom, Instant validUntil, Integer maxRedemptions,
            int redemptions, boolean active, Instant createdAt, String createdBy, Instant updatedAt,
            String updatedBy) {
    }

    /**
     * {@code code} is generated when null. {@code organization} (a slug) or {@code email} limits who may redeem it.
     */
    public record CodeRequest(Long coupon, String code, Integer maxRedemptions, String organization, String email,
            String expiresAt) {
    }

    /** {@code count} single-use codes, each {@code prefix-XXXXXXXXXX} or just the random part. */
    public record BatchRequest(Long coupon, Integer count, String prefix, String expiresAt) {
    }

    public record CouponRef(Long id, String name, Coupon.Type type) {
    }

    public record OrganizationRef(String slug, String name) {
    }

    public record CodeView(Long id, String code, CouponRef coupon, Integer maxRedemptions, int redemptions,
            OrganizationRef organization, String email, Instant expiresAt, boolean active, Instant createdAt,
            String createdBy) {
    }

    public record BatchView(CouponRef coupon, List<CodeView> codes) {
    }

    public record RedemptionView(Long id, String code, CouponRef coupon, OrganizationRef organization,
            UUID subscriptionId, String offer, Instant planValidUntil, String redeemedBy, Instant redeemedAt) {
    }

    public Uni<List<CouponView>> list(String product) {
        return Panache.withSession(() -> ProductOffers.requireProduct(product)
                .flatMap(p -> Coupon.ofProduct(product)))
                .map(rows -> rows.stream().map(Coupons::view).toList());
    }

    public Uni<CouponView> create(String product, CouponRequest body, String actor) {
        if (body == null) {
            throw ProductRefused.badRequest("A body is required");
        }
        Coupon.Type type = type(body.type());
        String name = name(body.name());
        Long value = value(type, body.value());
        String currency = currency(type, body.currency());
        int months = months(body.months());
        Instant from = instant(body.validFrom(), "validFrom");
        Instant until = window(from, instant(body.validUntil(), "validUntil"));
        Integer max = maxRedemptions(body.maxRedemptions());
        return Panache.withTransaction(() -> ProductOffers.lockForSelection(product)
                .flatMap(p -> offers(product, body.offers(), type != Coupon.Type.COURTESY, List.of()))
                .flatMap(offers -> {
                    if (type == Coupon.Type.INTRO_PRICE) {
                        minimum.require(value, currency);
                    }
                    Instant now = Instant.now();
                    Coupon row = new Coupon();
                    row.product = product;
                    row.name = name;
                    row.type = type;
                    row.value = value;
                    row.currency = currency;
                    row.months = months;
                    row.offers = toJson(offers);
                    row.validFrom = from;
                    row.validUntil = until;
                    row.maxRedemptions = max;
                    row.active = true;
                    row.createdBy = actor;
                    row.createdAt = now;
                    row.updatedBy = actor;
                    row.updatedAt = now;
                    return row.<Coupon>persist().call(saved -> Panache.flush())
                            .call(saved -> audit(actor, AUDIT_COUPON_CREATED, saved));
                }))
                .map(Coupons::view);
    }

    public Uni<CouponView> update(String product, Long id, CouponUpdate body, String actor) {
        if (body == null) {
            throw ProductRefused.badRequest("A body is required");
        }
        String name = name(body.name());
        Instant from = instant(body.validFrom(), "validFrom");
        Instant until = window(from, instant(body.validUntil(), "validUntil"));
        Integer max = maxRedemptions(body.maxRedemptions());
        return Panache.withTransaction(() -> ProductOffers.lockForSelection(product)
                .flatMap(p -> lockCoupon(product, id))
                .flatMap(row -> offers(product, body.offers(), row.type != Coupon.Type.COURTESY, offers(row))
                        .map(offers -> {
                            if (max != null && max < row.redemptions) {
                                throw ProductRefused.badRequest("maxRedemptions is below the " + row.redemptions
                                        + " redemptions already taken");
                            }
                            row.name = name;
                            row.offers = toJson(offers);
                            row.validFrom = from;
                            row.validUntil = until;
                            row.maxRedemptions = max;
                            row.updatedBy = actor;
                            row.updatedAt = Instant.now();
                            return row;
                        }))
                .call(row -> audit(actor, AUDIT_COUPON_UPDATED, row)))
                .map(Coupons::view);
    }

    /** Stops every code of the coupon from being redeemed again. Redemptions already taken stay. */
    public Uni<CouponView> deactivate(String product, Long id, String actor) {
        return Panache.withTransaction(() -> lockCoupon(product, id).call(row -> {
            row.active = false;
            row.updatedBy = actor;
            row.updatedAt = Instant.now();
            return audit(actor, AUDIT_COUPON_DEACTIVATED, row);
        })).map(Coupons::view);
    }

    /** The product's codes, newest first. {@code text} matches part of the code, without case. */
    public Uni<Page<CodeView>> codes(String product, Long coupon, Boolean active, String text, Integer page,
            Integer size) {
        int[] bounds = Page.bounds(page, size);
        StringBuilder where = new StringBuilder("couponId in (select c.id from Coupon c where c.product = :product)");
        Parameters params = Parameters.with(PRODUCT, product);
        if (coupon != null) {
            where.append(" and couponId = :coupon");
            params.and(COUPON, coupon);
        }
        if (active != null) {
            where.append(" and active = :active");
            params.and("active", active);
        }
        String q = PromotionCodes.normalize(text);
        if (q != null) {
            where.append(" and locate(:text, code) > 0");
            params.and("text", q);
        }
        String query = where.toString();
        return Panache.withSession(() -> ProductOffers.requireProduct(product)
                .flatMap(p -> PromotionCode.count(query, params))
                .flatMap(total -> PromotionCode.<PromotionCode>find(query + " order by createdAt desc, id desc",
                                params).page(bounds[0], bounds[1]).list()
                        .flatMap(Coupons::codeViews)
                        .map(items -> new Page<>(items, total, bounds[0], bounds[1]))));
    }

    public Uni<CodeView> createCode(String product, CodeRequest body, String actor) {
        if (body == null || body.coupon() == null) {
            throw ProductRefused.badRequest("coupon is required");
        }
        String given = validateCode(body);
        String email = email(body.email());
        Integer max = maxRedemptions(body.maxRedemptions());
        Instant expires = instant(body.expiresAt(), EXPIRES_AT);
        return Panache.withTransaction(() -> requireActiveCoupon(product, body.coupon())
                .flatMap(coupon -> restrictedTo(body.organization()).flatMap(org -> availableCode(given)
                        .flatMap(code -> {
                            PromotionCode row = newCode(coupon, code, max, expires, actor);
                            row.organizationId = org == null ? null : org.id;
                            row.email = email;
                            return row.<PromotionCode>persist().call(saved -> Panache.flush())
                                    .call(saved -> auditCode(actor, AUDIT_CODE_CREATED, saved, coupon));
                        })))
                .flatMap(saved -> codeViews(List.of(saved)).map(List::getFirst)))
                .onFailure(e -> given == null && PromotionCode.duplicateCode(e)).retry().atMost(2)
                .onFailure(PromotionCode::duplicateCode).transform(e -> PromotionCode.codeExists());
    }

    private static String validateCode(CodeRequest body) {
        String given = PromotionCodes.normalize(body.code());
        if (given != null && !PromotionCodes.CODE.matcher(given).matches()) {
            throw ProductRefused.badRequest("code is 3 to 40 letters, digits, hyphens or underscores");
        }
        if (body.organization() != null && body.email() != null) {
            throw ProductRefused.badRequest("Limit a code to an organization or to an e-mail, not both");
        }
        return given;
    }

    private Uni<String> availableCode(String given) {
        if (given == null) {
            return fresh(null, 1).map(List::getFirst);
        }
        return PromotionCode.findByCode(given).map(existing -> {
            if (existing != null) {
                throw PromotionCode.codeExists();
            }
            return given;
        });
    }

    public Uni<BatchView> generate(String product, BatchRequest body, String actor) {
        if (body == null || body.coupon() == null) {
            throw ProductRefused.badRequest("coupon is required");
        }
        if (body.count() == null || body.count() < 1 || body.count() > MAX_BATCH) {
            throw ProductRefused.badRequest("count is 1 to " + MAX_BATCH);
        }
        String prefix = PromotionCodes.normalize(body.prefix());
        if (prefix != null && !PREFIX.matcher(prefix).matches()) {
            throw ProductRefused.badRequest("prefix is 1 to 20 letters and digits");
        }
        Instant expires = instant(body.expiresAt(), EXPIRES_AT);
        return Panache.withTransaction(() -> requireActiveCoupon(product, body.coupon())
                .flatMap(coupon -> fresh(prefix, body.count()).flatMap(codes -> {
                    List<PromotionCode> rows = codes.stream()
                            .map(code -> newCode(coupon, code, 1, expires, actor)).toList();
                    Map<String, Object> detail = new LinkedHashMap<>();
                    detail.put(PRODUCT, product);
                    detail.put(COUPON, coupon.id);
                    detail.put("count", rows.size());
                    detail.put(EXPIRES_AT, expires == null ? null : expires.toString());
                    return PromotionCode.persist(rows).call(v -> Panache.flush())
                            .call(v -> IamAuditEvent.of(null, actor, AUDIT_CODES_GENERATED, product + "/coupon/"
                                    + coupon.id, detail).persist())
                            .flatMap(v -> codeViews(rows))
                            .map(views -> new BatchView(ref(coupon), views));
                }))).onFailure(PromotionCode::duplicateCode).retry().atMost(2)
                .onFailure(PromotionCode::duplicateCode).transform(e -> PromotionCode.codeExists());
    }

    public Uni<CodeView> deactivateCode(String product, String code, String actor) {
        String normalized = PromotionCodes.normalize(code);
        return Panache.withTransaction(() -> PromotionCode.lockByCode(normalized)
                .flatMap(row -> (row == null ? Uni.createFrom().<Coupon>nullItem()
                        : Coupon.<Coupon>findById(row.couponId)).flatMap(coupon -> {
                            if (row == null || coupon == null || !coupon.product.equals(product)) {
                                throw ProductRefused.notFound("promo_code_not_found", "Unknown code");
                            }
                            row.active = false;
                            row.updatedBy = actor;
                            row.updatedAt = Instant.now();
                            return auditCode(actor, AUDIT_CODE_DEACTIVATED, row, coupon).replaceWith(row);
                        }))
                .flatMap(row -> codeViews(List.of(row)).map(views -> views.get(0))));
    }

    /** The product's redemptions, newest first. {@code text} matches part of the code. */
    public Uni<Page<RedemptionView>> redemptions(String product, Long coupon, String text, String organization,
            Integer page, Integer size) {
        int[] bounds = Page.bounds(page, size);
        StringBuilder where = new StringBuilder("couponId in (select c.id from Coupon c where c.product = :product)");
        Parameters params = Parameters.with(PRODUCT, product);
        if (coupon != null) {
            where.append(" and couponId = :coupon");
            params.and(COUPON, coupon);
        }
        String q = PromotionCodes.normalize(text);
        if (q != null) {
            where.append(" and promotionCodeId in (select p.id from PromotionCode p where locate(:text, p.code) > 0)");
            params.and("text", q);
        }
        if (organization != null && !organization.isBlank()) {
            where.append(" and organizationId in (select o.id from Organization o where o.slug = :org)");
            params.and("org", organization.trim());
        }
        String query = where.toString();
        return Panache.withSession(() -> ProductOffers.requireProduct(product)
                .flatMap(p -> PromotionRedemption.count(query, params))
                .flatMap(total -> PromotionRedemption.<PromotionRedemption>find(
                                query + " order by redeemedAt desc, id desc", params)
                        .page(bounds[0], bounds[1]).list()
                        .flatMap(Coupons::redemptionViews)
                        .map(items -> new Page<>(items, total, bounds[0], bounds[1]))));
    }

    /** The coupon of the product, or 404 {@code coupon_not_found}. Needs a session. */
    static Uni<Coupon> requireCoupon(String product, Long id) {
        return ProductOffers.requireProduct(product).flatMap(p -> Coupon.ofProduct(product, id))
                .map(row -> requireCoupon(row, id));
    }

    private static Uni<Coupon> lockCoupon(String product, Long id) {
        return ProductOffers.requireProduct(product).flatMap(p -> Coupon.lockOfProduct(product, id))
                .map(row -> requireCoupon(row, id));
    }

    private static Coupon requireCoupon(Coupon row, Long id) {
        if (row == null) {
            throw ProductRefused.notFound("coupon_not_found", "Unknown coupon: " + id);
        }
        return row;
    }

    private static Uni<Coupon> requireActiveCoupon(String product, Long id) {
        return requireCoupon(product, id).map(row -> {
            if (!row.active) {
                throw ProductRefused.badRequest("The coupon is inactive");
            }
            return row;
        });
    }

    static PromotionCode newCode(Coupon coupon, String code, Integer max, Instant expires, String actor) {
        Instant now = Instant.now();
        PromotionCode row = new PromotionCode();
        row.couponId = coupon.id;
        row.code = code;
        row.maxRedemptions = max;
        row.expiresAt = expires;
        row.active = true;
        row.createdBy = actor;
        row.createdAt = now;
        row.updatedBy = actor;
        row.updatedAt = now;
        return row;
    }

    /** {@code count} codes not in use. Needs a session. */
    private Uni<List<String>> fresh(String prefix, int count) {
        return fresh(prefix, count, new HashSet<>());
    }

    /** Adds {@code count} codes not in use to {@code chosen}, and answers {@code chosen}. */
    private Uni<List<String>> fresh(String prefix, int count, Set<String> chosen) {
        Set<String> wanted = new HashSet<>();
        while (wanted.size() < count) {
            String code = random(prefix);
            if (!chosen.contains(code)) {
                wanted.add(code);
            }
        }
        return PromotionCode.<PromotionCode>find("code in ?1", List.copyOf(wanted)).list().flatMap(taken -> {
            taken.forEach(t -> wanted.remove(t.code));
            chosen.addAll(wanted);
            return taken.isEmpty() ? Uni.createFrom().item(List.copyOf(chosen))
                    : fresh(prefix, taken.size(), chosen);
        });
    }

    private String random(String prefix) {
        StringBuilder out = new StringBuilder(prefix == null ? "" : prefix + "-");
        for (int i = 0; i < RANDOM_LENGTH; i++) {
            out.append(ALPHABET.charAt(random.nextInt(ALPHABET.length())));
        }
        return out.toString();
    }

    private static Uni<Organization> restrictedTo(String slug) {
        if (slug == null || slug.isBlank()) {
            return Uni.createFrom().nullItem();
        }
        return ProductOffers.organization(slug.trim()).map(ProductPlans::topLevel);
    }

    /**
     * The offers named, each of the product; sold online when {@code sold}; not archived unless in {@code kept}.
     * Needs a session.
     */
    private static Uni<List<String>> offers(String product, List<String> requested, boolean sold,
            List<String> kept) {
        if (requested == null || requested.isEmpty()) {
            throw ProductRefused.badRequest("offers must name at least one offer");
        }
        Uni<List<String>> chain = Uni.createFrom().item(new ArrayList<>());
        for (String code : requested) {
            chain = chain.flatMap(found -> ProductOffers.requireSelectable(product, code, kept).map(offer -> {
                if (sold && !offer.purchasable && !kept.contains(offer.code())) {
                    throw ProductRefused.badRequest("Offer " + offer.code() + " is not sold online");
                }
                if (!found.contains(offer.code())) {
                    found.add(offer.code());
                }
                return found;
            }));
        }
        return chain;
    }

    public static List<String> offers(Coupon coupon) {
        try {
            return JSON.readValue(coupon.offers, new TypeReference<List<String>>() {
            });
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Stored coupon offers are not a JSON array", e);
        }
    }

    private static Uni<List<CodeView>> codeViews(List<PromotionCode> rows) {
        List<Long> couponIds = rows.stream().map(r -> r.couponId).distinct().toList();
        List<Long> orgIds = rows.stream().map(r -> r.organizationId).filter(Objects::nonNull).distinct().toList();
        return coupons(couponIds).flatMap(coupons -> organizations(orgIds).map(orgs -> rows.stream()
                .map(r -> new CodeView(r.id, r.code, ref(coupons.get(r.couponId)), r.maxRedemptions, r.redemptions,
                        r.organizationId == null ? null : orgRef(orgs.get(r.organizationId)), r.email, r.expiresAt, r.active, r.createdAt, r.createdBy))
                .toList()));
    }

    private static Uni<List<RedemptionView>> redemptionViews(List<PromotionRedemption> rows) {
        List<Long> couponIds = rows.stream().map(r -> r.couponId).distinct().toList();
        List<Long> codeIds = rows.stream().map(r -> r.promotionCodeId).distinct().toList();
        List<Long> orgIds = rows.stream().map(r -> r.organizationId).distinct().toList();
        return coupons(couponIds).flatMap(coupons -> codes(codeIds).flatMap(codes -> organizations(orgIds)
                .map(orgs -> rows.stream().map(r -> new RedemptionView(r.id, codes.get(r.promotionCodeId),
                        ref(coupons.get(r.couponId)), orgRef(orgs.get(r.organizationId)), r.subscriptionId, r.offer,
                        r.planValidUntil, r.redeemedBy, r.redeemedAt)).toList())));
    }

    private static Uni<Map<Long, Coupon>> coupons(List<Long> ids) {
        if (ids.isEmpty()) {
            return Uni.createFrom().item(Map.of());
        }
        return Coupon.<Coupon>find("id in ?1", ids).list()
                .map(list -> list.stream().collect(Collectors.toMap(c -> c.id, Function.identity())));
    }

    private static Uni<Map<Long, String>> codes(List<Long> ids) {
        if (ids.isEmpty()) {
            return Uni.createFrom().item(Map.of());
        }
        return PromotionCode.<PromotionCode>find("id in ?1", ids).list()
                .map(list -> list.stream().collect(Collectors.toMap(c -> c.id, c -> c.code)));
    }

    static Uni<Map<Long, Organization>> organizations(List<Long> ids) {
        if (ids.isEmpty()) {
            return Uni.createFrom().item(Map.of());
        }
        return Organization.findByIds(ids)
                .map(list -> list.stream().collect(Collectors.toMap(o -> o.id, Function.identity())));
    }

    static CouponRef ref(Coupon c) {
        return c == null ? null : new CouponRef(c.id, c.name, c.type);
    }

    static OrganizationRef orgRef(Organization o) {
        return o == null ? null : new OrganizationRef(o.slug, o.name);
    }

    static CouponView view(Coupon c) {
        return new CouponView(c.id, c.product, c.name, c.type, c.value, c.currency, c.months, offers(c), c.validFrom,
                c.validUntil, c.maxRedemptions, c.redemptions, c.active, c.createdAt, c.createdBy, c.updatedAt,
                c.updatedBy);
    }

    private static Uni<Void> audit(String actor, String action, Coupon c) {
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put(PRODUCT, c.product);
        detail.put("name", c.name);
        detail.put("type", c.type.name());
        detail.put("value", c.value);
        detail.put("months", c.months);
        detail.put("maxRedemptions", c.maxRedemptions);
        return IamAuditEvent.of(null, actor, action, c.product + "/coupon/" + c.id, detail).persist()
                .replaceWithVoid();
    }

    static Uni<Void> auditCode(String actor, String action, PromotionCode code, Coupon coupon) {
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put(PRODUCT, coupon.product);
        detail.put(COUPON, coupon.id);
        detail.put("maxRedemptions", code.maxRedemptions);
        detail.put("organizationId", code.organizationId);
        detail.put("restrictedToEmail", code.email != null);
        return IamAuditEvent.of(null, actor, action, code.code, detail).persist().replaceWithVoid();
    }

    private static Coupon.Type type(String value) {
        try {
            return Coupon.Type.valueOf(value == null ? "" : value.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw ProductRefused.badRequest("type is INTRO_PRICE, PERCENT_OFF, AMOUNT_OFF or COURTESY");
        }
    }

    private static Long value(Coupon.Type type, Long value) {
        String error = switch (type) {
            case COURTESY -> value == null ? null : "A COURTESY coupon has no value";
            case PERCENT_OFF -> value != null && value >= 1 && value <= 99 ? null
                    : "A PERCENT_OFF value is 1 to 99; use COURTESY for free access";
            case INTRO_PRICE, AMOUNT_OFF -> value != null && value > 0 ? null : "value must be a positive whole amount";
        };
        if (error != null) {
            throw ProductRefused.badRequest(error);
        }
        return value;
    }

    private static String currency(Coupon.Type type, String value) {
        if (type == Coupon.Type.COURTESY || type == Coupon.Type.PERCENT_OFF) {
            if (value != null && !value.isBlank()) {
                throw ProductRefused.badRequest("Only INTRO_PRICE and AMOUNT_OFF coupons have a currency");
            }
            return null;
        }
        return Currencies.require(value, "currency");
    }

    private static int months(Integer months) {
        if (months == null || months < 1 || months > MAX_MONTHS) {
            throw ProductRefused.badRequest("months must be between 1 and " + MAX_MONTHS);
        }
        return months;
    }

    private static String name(String value) {
        String name = value == null ? "" : value.trim();
        if (name.isEmpty() || name.length() > MAX_NAME) {
            throw ProductRefused.badRequest("name is required, at most " + MAX_NAME + " characters");
        }
        return name;
    }

    static Integer maxRedemptions(Integer max) {
        if (max != null && max < 1) {
            throw ProductRefused.badRequest("maxRedemptions must be positive, or null for no cap");
        }
        return max;
    }

    private static String email(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        String email = value.trim().toLowerCase(Locale.ROOT);
        if (!Subscriptions.looksLikeEmail(email)) {
            throw ProductRefused.badRequest("email must be an email address");
        }
        return email;
    }

    static Instant window(Instant from, Instant until) {
        if (from != null && until != null && !until.isAfter(from)) {
            throw ProductRefused.badRequest("validUntil must be after validFrom");
        }
        return until;
    }

    static Instant instant(String value, String field) {
        if (value == null || value.isBlank()) {
            return null;
        }
        try {
            return Instant.parse(value.trim());
        } catch (DateTimeParseException e) {
            throw ProductRefused.badRequest(field + " must be an ISO-8601 instant");
        }
    }

    static String toJson(Object value) {
        try {
            return JSON.writeValueAsString(value);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }
}
