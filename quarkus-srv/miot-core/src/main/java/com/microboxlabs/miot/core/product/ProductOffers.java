package com.microboxlabs.miot.core.product;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.microboxlabs.miot.core.iam.model.IamAuditEvent;
import com.microboxlabs.miot.core.model.Organization;
import io.quarkus.hibernate.reactive.panache.Panache;
import io.smallrye.mutiny.Uni;
import jakarta.enterprise.context.ApplicationScoped;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

/** The offers catalog: what each product sells, at what price, with which limits and features. */
@ApplicationScoped
public class ProductOffers {

    public static final String AUDIT_ACTION = "product-offer.updated";
    public static final List<String> LIMIT_KEYS = List.of("members", "sharedBoards", "invitedReaders",
            "minRefreshSeconds");
    public static final List<String> FEATURE_KEYS = List.of("platformConnection", "teams", "earlyAccess", "saml",
            "emailSupport", "prioritySupport", "invoice");

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final Pattern PRODUCT = Pattern.compile("[a-z][a-z0-9-]{1,31}");
    private static final Pattern CODE = Pattern.compile("[A-Z][A-Z0-9_]{0,31}");
    private static final int MAX_NAME = 80;

    public record OfferView(String code, String name, String currency, Long monthlyPrice, Long annualPrice,
            Map<String, Integer> limits, Map<String, Boolean> features, int sortOrder, boolean visible,
            boolean purchasable) {
    }

    /** Every limit and feature key is required; a null limit is unlimited. */
    public record OfferRequest(String name, Long monthlyPrice, Long annualPrice, Map<String, Object> limits,
            Map<String, Object> features, Integer sortOrder, Boolean visible, Boolean purchasable) {
    }

    /** The visible offers of the product, in display order. */
    public Uni<List<OfferView>> visible(String product) {
        return Panache.withSession(() -> requireProduct(product)
                .flatMap(ignored -> ProductOffer.ofProduct(product))
                .map(rows -> rows.stream().filter(o -> o.visible).map(ProductOffers::view).toList()));
    }

    /** Creates or replaces an offer and writes the audit event {@value #AUDIT_ACTION}. */
    public Uni<OfferView> put(String product, String code, OfferRequest body, String actor) {
        if (product == null || !PRODUCT.matcher(product).matches()) {
            throw ProductRefused.badRequest("product must be lower-case letters, digits and hyphens");
        }
        if (code == null || !CODE.matcher(code).matches()) {
            throw ProductRefused.badRequest("code must be upper-case letters, digits and underscores");
        }
        Validated v = validate(body);
        return Panache.withTransaction(() -> ProductOffer.byCode(product, code).flatMap(existing -> {
            ProductOffer row = existing != null ? existing : new ProductOffer();
            row.id = new ProductOffer.Key(product, code);
            row.name = v.name();
            row.monthlyPrice = body.monthlyPrice();
            row.annualPrice = body.annualPrice();
            row.limits = toJson(v.limits());
            row.features = toJson(v.features());
            row.sortOrder = body.sortOrder() == null ? 0 : body.sortOrder();
            row.visible = body.visible() == null || body.visible();
            row.purchasable = Boolean.TRUE.equals(body.purchasable());
            row.updatedBy = actor;
            row.updatedAt = Instant.now();
            Map<String, Object> detail = new LinkedHashMap<>();
            detail.put("product", product);
            detail.put("code", code);
            detail.put("monthlyPrice", row.monthlyPrice);
            detail.put("annualPrice", row.annualPrice);
            detail.put("purchasable", row.purchasable);
            return row.<ProductOffer>persist()
                    .call(saved -> IamAuditEvent.of(null, actor, AUDIT_ACTION, product + "/" + code, detail)
                            .persist());
        })).map(ProductOffers::view);
    }

    /** The offer, or 404 {@code offer_not_found}. Needs a session. */
    public static Uni<ProductOffer> require(String product, String code) {
        String normalized = code == null ? "" : code.trim().toUpperCase(Locale.ROOT);
        return ProductOffer.byCode(product, normalized).map(offer -> {
            if (offer == null) {
                throw ProductRefused.notFound("offer_not_found", "Unknown offer: " + code);
            }
            return offer;
        });
    }

    /** 404 {@code product_not_found} when the catalog has no offer of the product. Needs a session. */
    public static Uni<String> requireProduct(String product) {
        return ProductOffer.countOfProduct(product).map(count -> {
            if (count == 0) {
                throw ProductRefused.notFound("product_not_found", "Unknown product: " + product);
            }
            return product;
        });
    }

    /** 404 {@code organization_not_found}. Needs a session. */
    public static Uni<Organization> organization(String slug) {
        return Organization.findBySlug(slug).map(org -> {
            if (org == null) {
                throw ProductRefused.notFound("organization_not_found", "Organization not found: " + slug);
            }
            return org;
        });
    }

    public static Long rootId(Organization org) {
        return org.parent == null ? org.id : org.parent.id;
    }

    public static OfferView view(ProductOffer o) {
        return new OfferView(o.code(), o.name, o.currency, o.monthlyPrice, o.annualPrice, limitsOf(o),
                featuresOf(o), o.sortOrder, o.visible, o.purchasable);
    }

    public static Map<String, Integer> limitsOf(ProductOffer o) {
        Map<String, Integer> stored = read(o.limits, new TypeReference<>() {
        });
        Map<String, Integer> out = new LinkedHashMap<>();
        LIMIT_KEYS.forEach(k -> out.put(k, stored.get(k)));
        return out;
    }

    public static Map<String, Boolean> featuresOf(ProductOffer o) {
        Map<String, Boolean> stored = read(o.features, new TypeReference<>() {
        });
        Map<String, Boolean> out = new LinkedHashMap<>();
        FEATURE_KEYS.forEach(k -> out.put(k, Boolean.TRUE.equals(stored.get(k))));
        return out;
    }

    private record Validated(String name, Map<String, Integer> limits, Map<String, Boolean> features) {
    }

    private static Validated validate(OfferRequest body) {
        if (body == null) {
            throw ProductRefused.badRequest("A body is required");
        }
        String name = body.name() == null ? "" : body.name().trim();
        if (name.isEmpty() || name.length() > MAX_NAME) {
            throw ProductRefused.badRequest("name is required, at most " + MAX_NAME + " characters");
        }
        if (!positiveOrNull(body.monthlyPrice()) || !positiveOrNull(body.annualPrice())) {
            throw ProductRefused.badRequest("Prices are positive whole pesos, or null");
        }
        if (Boolean.TRUE.equals(body.purchasable()) && body.monthlyPrice() == null) {
            throw ProductRefused.badRequest("A purchasable offer needs monthlyPrice");
        }
        return new Validated(name, validLimits(body.limits()), validFeatures(body.features()));
    }

    private static boolean positiveOrNull(Long price) {
        return price == null || price > 0;
    }

    private static Map<String, Integer> validLimits(Map<String, Object> limits) {
        requireKeys(limits, LIMIT_KEYS, "limits");
        Map<String, Integer> out = new LinkedHashMap<>();
        for (String key : LIMIT_KEYS) {
            Object value = limits.get(key);
            if (value != null && !(value instanceof Integer n && n >= 0)) {
                throw ProductRefused.badRequest("limits." + key + " must be a non-negative integer or null");
            }
            out.put(key, (Integer) value);
        }
        return out;
    }

    private static Map<String, Boolean> validFeatures(Map<String, Object> features) {
        requireKeys(features, FEATURE_KEYS, "features");
        Map<String, Boolean> out = new LinkedHashMap<>();
        for (String key : FEATURE_KEYS) {
            if (!(features.get(key) instanceof Boolean b)) {
                throw ProductRefused.badRequest("features." + key + " must be true or false");
            }
            out.put(key, b);
        }
        return out;
    }

    private static void requireKeys(Map<String, Object> given, List<String> known, String field) {
        if (given == null) {
            throw ProductRefused.badRequest(field + " is required with keys " + known);
        }
        for (String key : given.keySet()) {
            if (!known.contains(key)) {
                throw ProductRefused.badRequest("Unknown " + field + " key: " + key);
            }
        }
        for (String key : known) {
            if (!given.containsKey(key)) {
                throw ProductRefused.badRequest(field + "." + key + " is required");
            }
        }
    }

    private static <T> Map<String, T> read(String json, TypeReference<Map<String, T>> type) {
        try {
            Map<String, T> map = JSON.readValue(json == null ? "{}" : json, type);
            return map == null ? Map.of() : map;
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Stored offer JSON is not an object", e);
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
