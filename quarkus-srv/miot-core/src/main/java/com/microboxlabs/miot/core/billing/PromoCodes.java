package com.microboxlabs.miot.core.billing;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.microboxlabs.miot.core.iam.FixedWindowLimiter;
import com.microboxlabs.miot.core.iam.model.IamAuditEvent;
import com.microboxlabs.miot.core.product.ProductOffers;
import com.microboxlabs.miot.core.product.ProductPlans;
import com.microboxlabs.miot.core.product.ProductRefused;
import com.microboxlabs.miot.core.product.ProductSubscription;
import io.quarkus.hibernate.reactive.panache.Panache;
import io.smallrye.mutiny.Uni;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;
import org.eclipse.microprofile.config.inject.ConfigProperty;

/**
 * Discount codes. Platform owners create and deactivate them. An organization's owner checks one before paying;
 * an unknown, expired, used-up or inactive code all answer the same {@code promo_code_invalid}, and each
 * organization has a limited number of checks per window.
 */
@ApplicationScoped
public class PromoCodes {

    public static final String INVALID_CODE = "promo_code_invalid";
    public static final String AUDIT_CREATED = "promo-code.created";
    public static final String AUDIT_DEACTIVATED = "promo-code.deactivated";

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final Pattern CODE = Pattern.compile("[A-Z0-9_-]{3,40}");

    public record CreateRequest(String code, List<String> offers, Long introPrice, Integer introMonths,
            Integer maxRedemptions, String validFrom, String validUntil) {
    }

    public record PromoView(String code, String product, List<String> offers, long introPrice, int introMonths,
            Integer maxRedemptions, int redemptions, Instant validFrom, Instant validUntil, boolean active,
            Instant createdAt) {
    }

    /** What an organization learns about a valid code. */
    public record Check(String code, List<String> offers, long introPrice, int introMonths) {
    }

    private final FixedWindowLimiter limiter;
    private final Clock clock;

    @Inject
    public PromoCodes(@ConfigProperty(name = "miot.billing.promo.rate-limit", defaultValue = "10") int limit,
            @ConfigProperty(name = "miot.billing.promo.rate-window", defaultValue = "PT1H") Duration window) {
        this(limit, window, Clock.systemUTC());
    }

    PromoCodes(int limit, Duration window, Clock clock) {
        this.limiter = new FixedWindowLimiter(limit, window, clock);
        this.clock = clock;
    }

    private record Window(String code, Instant from, Instant until) {
    }

    public Uni<PromoView> create(String product, CreateRequest body, String actor) {
        Window window = validate(body);
        String code = window.code();
        Instant from = window.from();
        Instant until = window.until();
        return Panache.withTransaction(() -> ProductOffers.requireProduct(product)
                .flatMap(p -> offers(product, body.offers()))
                .flatMap(offers -> PromoCode.findByCode(code).flatMap(existing -> {
                    if (existing != null) {
                        throw ProductRefused.conflict("promo_code_exists", "The code already exists");
                    }
                    PromoCode row = new PromoCode();
                    row.code = code;
                    row.product = product;
                    row.offers = toJson(offers);
                    row.introPrice = body.introPrice();
                    row.introMonths = body.introMonths();
                    row.maxRedemptions = body.maxRedemptions();
                    row.validFrom = from;
                    row.validUntil = until;
                    row.active = true;
                    row.createdBy = actor;
                    row.createdAt = clock.instant();
                    return row.<PromoCode>persist().call(saved -> audit(actor, AUDIT_CREATED, saved));
                })))
                .map(PromoCodes::view);
    }

    private static Window validate(CreateRequest body) {
        if (body == null) {
            throw ProductRefused.badRequest("A body is required");
        }
        String code = normalize(body.code());
        if (code == null || !CODE.matcher(code).matches()) {
            throw ProductRefused.badRequest("code is 3 to 40 letters, digits, hyphens or underscores");
        }
        if (body.introPrice() == null || body.introPrice() <= 0) {
            throw ProductRefused.badRequest("introPrice must be a positive whole amount");
        }
        if (body.introMonths() == null || body.introMonths() < 1 || body.introMonths() > 24) {
            throw ProductRefused.badRequest("introMonths must be between 1 and 24");
        }
        if (body.maxRedemptions() != null && body.maxRedemptions() < 1) {
            throw ProductRefused.badRequest("maxRedemptions must be positive, or null for no cap");
        }
        if (body.offers() == null || body.offers().isEmpty()) {
            throw ProductRefused.badRequest("offers must name at least one offer");
        }
        Instant from = instant(body.validFrom(), "validFrom");
        Instant until = instant(body.validUntil(), "validUntil");
        if (from != null && until != null && !until.isAfter(from)) {
            throw ProductRefused.badRequest("validUntil must be after validFrom");
        }
        return new Window(code, from, until);
    }

    public Uni<List<PromoView>> list(String product) {
        return Panache.withSession(() -> ProductOffers.requireProduct(product)
                .flatMap(p -> PromoCode.ofProduct(product))
                .map(rows -> rows.stream().map(PromoCodes::view).toList()));
    }

    public Uni<PromoView> deactivate(String product, String code, String actor) {
        String normalized = normalize(code);
        return Panache.withTransaction(() -> PromoCode.findByCode(normalized).flatMap(row -> {
            if (row == null || !row.product.equals(product)) {
                throw ProductRefused.notFound("promo_code_not_found", "Unknown code");
            }
            row.active = false;
            return audit(actor, AUDIT_DEACTIVATED, row).replaceWith(row);
        })).map(PromoCodes::view);
    }

    /** An owner checks a code for the organization before paying. Counts against the organization's limit. */
    public Uni<Check> check(String slug, String product, String code, String offer) {
        return Panache.withSession(() -> ProductOffers.requireProduct(product)
                .flatMap(p -> ProductOffers.organization(slug))
                .map(ProductPlans::topLevel)
                .flatMap(org -> usable(org.id, product, code, offer)))
                .map(promo -> new Check(promo.code, offers(promo), promo.introPrice, promo.introMonths));
    }

    /**
     * The code when the organization may use it on the offer (any of its offers when {@code offer} is null), else
     * 422 {@value #INVALID_CODE}. Counts one attempt against the organization's limit: 429 {@code too_many_attempts}.
     * Needs a session.
     */
    public Uni<PromoCode> usable(Long organizationId, String product, String code, String offer) {
        if (!limiter.tryAcquire(String.valueOf(organizationId))) {
            return Uni.createFrom().failure(new ProductRefused(429, "too_many_attempts",
                    "Too many code checks; try again later"));
        }
        String normalized = normalize(code);
        if (normalized == null || !CODE.matcher(normalized).matches()) {
            return Uni.createFrom().failure(invalidCode());
        }
        Instant now = clock.instant();
        return PromoCode.findByCode(normalized).flatMap(promo -> {
            if (promo == null || !inForce(promo, product, offer, now)) {
                throw invalidCode();
            }
            return ProductSubscription.usedPromo(organizationId, promo.id).map(used -> {
                if (Boolean.TRUE.equals(used)) {
                    throw invalidCode();
                }
                return promo;
            });
        });
    }

    public static ProductRefused invalidCode() {
        return new ProductRefused(422, INVALID_CODE, "The code is not valid");
    }

    static boolean inForce(PromoCode promo, String product, String offer, Instant now) {
        return promo.active && promo.product.equals(product)
                && (offer == null || offers(promo).contains(offer.trim().toUpperCase(Locale.ROOT)))
                && (promo.validFrom == null || !promo.validFrom.isAfter(now))
                && (promo.validUntil == null || promo.validUntil.isAfter(now))
                && (promo.maxRedemptions == null || promo.redemptions < promo.maxRedemptions);
    }

    static List<String> offers(PromoCode promo) {
        try {
            return JSON.readValue(promo.offers, new TypeReference<List<String>>() {
            });
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Stored promo offers are not a JSON array", e);
        }
    }

    private static Uni<List<String>> offers(String product, List<String> requested) {
        Uni<List<String>> chain = Uni.createFrom().item(new ArrayList<>());
        for (String code : requested) {
            chain = chain.flatMap(found -> ProductOffers.require(product, code).map(offer -> {
                if (!offer.purchasable) {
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

    private static Uni<Void> audit(String actor, String action, PromoCode row) {
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("product", row.product);
        detail.put("introPrice", row.introPrice);
        detail.put("introMonths", row.introMonths);
        detail.put("maxRedemptions", row.maxRedemptions);
        return IamAuditEvent.of(null, actor, action, row.code, detail).persist().replaceWithVoid();
    }

    private static PromoView view(PromoCode p) {
        return new PromoView(p.code, p.product, offers(p), p.introPrice, p.introMonths, p.maxRedemptions,
                p.redemptions, p.validFrom, p.validUntil, p.active, p.createdAt);
    }

    static String normalize(String code) {
        return code == null || code.isBlank() ? null : code.trim().toUpperCase(Locale.ROOT);
    }

    private static Instant instant(String value, String field) {
        if (value == null || value.isBlank()) {
            return null;
        }
        try {
            return Instant.parse(value.trim());
        } catch (DateTimeParseException e) {
            throw ProductRefused.badRequest(field + " must be an ISO-8601 instant");
        }
    }

    private static String toJson(Object value) {
        try {
            return JSON.writeValueAsString(value);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }
}
