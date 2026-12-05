package com.microboxlabs.miot.core.product;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.microboxlabs.miot.core.iam.model.IamAuditEvent;
import com.microboxlabs.miot.core.model.Organization;
import com.microboxlabs.miot.core.model.PgConstraints;
import com.microboxlabs.miot.core.product.ProductSubscription.Period;
import io.quarkus.hibernate.reactive.panache.Panache;
import io.smallrye.mutiny.Uni;
import jakarta.enterprise.context.ApplicationScoped;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Pattern;

/**
 * The offers catalog: what each product sells, with which limits and features, and its prices. The public view
 * takes {@code currency}, {@code monthlyPrice} and {@code annualPrice} from the active prices in the offer's
 * currency. Writes also copy those prices to the offer's price columns, which the previous application version reads.
 */
@ApplicationScoped
public class ProductOffers {

    public static final String AUDIT_ACTION = "product-offer.updated";
    public static final String AUDIT_PRICES = "product-price.updated";
    public static final String AUDIT_CREATED = "product-offer.created";
    public static final String AUDIT_ARCHIVED = "product-offer.archived";
    public static final String AUDIT_UNARCHIVED = "product-offer.unarchived";
    public static final Set<String> PROVIDERS = Set.of("MERCADOPAGO");

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final Pattern PRODUCT = Pattern.compile("[a-z][a-z0-9-]{1,31}");
    private static final Pattern CODE = Pattern.compile("[A-Z][A-Z0-9_]{0,31}");
    private static final String PRODUCT_FIELD = "product";
    private static final int MAX_NAME = 80;
    private static final int MAX_DESCRIPTION = 280;

    public record OfferView(String code, String name, String description, String currency, Long monthlyPrice, Long annualPrice,
            Map<String, Integer> limits, Map<String, Boolean> features, int sortOrder, boolean visible,
            boolean purchasable) {
    }

    /**
     * Every limit and feature key the product defines is required; a null limit is unlimited. Prices are in the
     * offer's currency. A null {@code description} keeps the stored one; a blank one clears it.
     */
    public record OfferRequest(String name, String description, Long monthlyPrice, Long annualPrice, Map<String, Object> limits,
            Map<String, Object> features, Integer sortOrder, Boolean visible, Boolean purchasable) {
    }

    /** {@link OfferRequest} with the new offer's code; {@code currency} defaults to CLP. */
    public record CreateOfferRequest(String code, String name, String description, String currency, Long monthlyPrice, Long annualPrice,
            Map<String, Object> limits, Map<String, Object> features, Integer sortOrder, Boolean visible,
            Boolean purchasable) {
    }

    public record PriceView(Long id, String offer, String currency, Period period, long amount,
            List<String> providers, boolean active, Instant createdAt, String createdBy, Instant updatedAt) {
    }

    /** {@code providers} defaults to every provider. */
    public record PriceInput(String currency, String period, Long amount, List<String> providers) {
    }

    /** The offer's active prices after the call: each (currency, period) given at most once. */
    public record PricesRequest(List<PriceInput> prices) {
    }

    /** An offer as platform owners see it, with its active prices. */
    public record PlatformOfferView(String code, String name, String description, String currency, Long monthlyPrice, Long annualPrice,
            Map<String, Integer> limits, Map<String, Boolean> features, int sortOrder, boolean visible,
            boolean purchasable, boolean archived, List<PriceView> prices, Instant updatedAt, String updatedBy) {
    }

    private record PriceKey(String currency, Period period) {
    }

    private record Desired(long amount, List<String> providers) {
    }

    /** The visible offers of a product on sale, in display order. */
    public Uni<List<OfferView>> visible(String product) {
        return Panache.withSession(() -> requireOnSale(product).flatMap(p -> Product.byCode(product))
                .flatMap(p -> ProductOffer.ofProduct(product)
                        .flatMap(rows -> ProductPrice.activeOfProduct(product).map(prices -> rows.stream()
                                .filter(o -> o.visible && !o.archived)
                                .map(o -> view(o, pricesOf(prices, o.code()), p)).toList()))));
    }

    /** Every offer of the product, hidden and archived ones too, with their active prices. */
    public Uni<List<PlatformOfferView>> listForPlatform(String product) {
        return Panache.withSession(() -> requireProductRow(product)
                .flatMap(p -> ProductOffer.ofProduct(product)
                        .flatMap(rows -> ProductPrice.activeOfProduct(product).map(prices -> rows.stream()
                                .map(o -> platformView(o, pricesOf(prices, o.code()), p)).toList()))));
    }

    /** Every price of the offer, inactive ones too, active first. */
    public Uni<List<PriceView>> prices(String product, String code) {
        return Panache.withSession(() -> requireProduct(product)
                .flatMap(p -> require(product, code))
                .flatMap(offer -> ProductPrice.ofOffer(product, offer.code()))
                .map(rows -> rows.stream().map(ProductOffers::priceView).toList()));
    }

    /**
     * Replaces the offer's active prices with the ones given. A price whose amount or providers change becomes a new
     * row and the old row stays, inactive. Writes the audit event {@value #AUDIT_PRICES}.
     */
    public Uni<List<PriceView>> putPrices(String product, String code, PricesRequest body, String actor) {
        Map<PriceKey, Desired> desired = validPrices(body);
        return Panache.withTransaction(() -> lockProduct(product)
                .flatMap(p -> require(product, code))
                .flatMap(offer -> {
                    if (offer.purchasable && !desired.containsKey(new PriceKey(offer.currency, Period.MONTHLY))) {
                        throw ProductRefused.badRequest("A purchasable offer needs a MONTHLY price in "
                                + offer.currency);
                    }
                    return sync(offer, desired, null, actor)
                            .call(active -> mirror(offer, active, actor))
                            .call(active -> IamAuditEvent.of(null, actor, AUDIT_PRICES, product + "/" + offer.code(),
                                    priceDetail(product, offer.code(), active)).persist());
                }))
                .map(rows -> rows.stream().map(ProductOffers::priceView).toList());
    }

    /**
     * The active price of the offer in its currency for the period, sold through {@code provider}; else 422
     * {@code offer_not_purchasable}. Needs a session.
     */
    public static Uni<ProductPrice> salePrice(ProductOffer offer, Period period, String provider) {
        return ProductPrice.findActive(offer.product(), offer.code(), offer.currency, period).map(price -> {
            if (!offer.purchasable || price == null
                    || !providersOf(price).contains(provider.toUpperCase(Locale.ROOT))) {
                throw new ProductRefused(422, "offer_not_purchasable", "This offer is not sold online for this period");
            }
            return price;
        });
    }

    /**
     * Creates or replaces an offer and its MONTHLY and ANNUAL prices in the offer's currency, and writes the audit
     * event {@value #AUDIT_ACTION}. Both null prices preserve all prices. With either price set, a null price
     * deactivates that period. Visibility or purchase on an archived offer returns 409 {@code offer_archived}.
     */
    public Uni<PlatformOfferView> put(String product, String code, OfferRequest body, String actor) {
        checkCodes(product, code);
        checkBody(body);
        return Panache.withTransaction(() -> lockProduct(product)
                .flatMap(p -> ProductOffer.byCode(product, code).flatMap(existing -> {
                    ProductOffer row = existing != null ? existing : newOffer(product, code, "CLP");
                    return write(row, p, body, actor, AUDIT_ACTION);
                })));
    }

    /**
     * Creates an offer like {@link #put}; 409 {@code offer_exists} when the product has one with that code. Writes
     * the audit event {@value #AUDIT_CREATED}.
     */
    public Uni<PlatformOfferView> create(String product, CreateOfferRequest body, String actor) {
        if (body == null) {
            throw ProductRefused.badRequest("A body is required");
        }
        String code = body.code() == null ? "" : body.code().trim().toUpperCase(Locale.ROOT);
        checkCodes(product, code);
        String currency = body.currency() == null || body.currency().isBlank() ? "CLP"
                : Currencies.require(body.currency(), "currency");
        OfferRequest offer = new OfferRequest(body.name(), body.description(), body.monthlyPrice(), body.annualPrice(), body.limits(),
                body.features(), body.sortOrder(), body.visible(), body.purchasable());
        checkBody(offer);
        return Panache.withTransaction(() -> lockProduct(product)
                .flatMap(p -> ProductOffer.byCode(product, code).flatMap(existing -> {
                    if (existing != null) {
                        throw offerExists();
                    }
                    return write(newOffer(product, code, currency), p, offer, actor, AUDIT_CREATED);
                })))
                .onFailure(e -> PgConstraints.isUniqueViolation(e, "product_offer_pkey"))
                .transform(e -> offerExists());
    }

    /** Archives or restores an offer, and writes {@value #AUDIT_ARCHIVED} or {@value #AUDIT_UNARCHIVED}. */
    public Uni<PlatformOfferView> archive(String product, String code, boolean archived, String actor) {
        return Panache.withTransaction(() -> lockProduct(product)
                .flatMap(p -> require(product, code).flatMap(row -> {
                    row.archived = archived;
                    if (archived) {
                        row.visible = false;
                        row.purchasable = false;
                    }
                    row.updatedBy = actor;
                    row.updatedAt = Instant.now();
                    Map<String, Object> detail = new LinkedHashMap<>();
                    detail.put(PRODUCT_FIELD, product);
                    detail.put("code", row.code());
                    return Panache.flush()
                            .call(v -> IamAuditEvent.of(null, actor, archived ? AUDIT_ARCHIVED : AUDIT_UNARCHIVED,
                                    product + "/" + row.code(), detail).persist())
                            .flatMap(v -> platformViewOf(row, p));
                })));
    }

    private static ProductRefused offerExists() {
        return ProductRefused.conflict("offer_exists", "The offer already exists");
    }

    private static void checkCodes(String product, String code) {
        if (product == null || !PRODUCT.matcher(product).matches()) {
            throw ProductRefused.badRequest("product must be lower-case letters, digits and hyphens");
        }
        if (code == null || !CODE.matcher(code).matches()) {
            throw ProductRefused.badRequest("code must be upper-case letters, digits and underscores");
        }
    }

    private static ProductOffer newOffer(String product, String code, String currency) {
        ProductOffer row = new ProductOffer();
        row.id = new ProductOffer.Key(product, code);
        row.currency = currency;
        return row;
    }

    /**
     * Without {@code monthlyPrice} and {@code annualPrice} the offer's prices stay as they are. With either, they
     * replace the offer's prices in its own currency only. Needs a transaction with the product locked.
     */
    private static Uni<PlatformOfferView> write(ProductOffer row, Product product, OfferRequest body, String actor,
            String action) {
        Map<String, Integer> limits = validLimits(body.limits(), ProductDefinitions.limitKeys(product));
        Map<String, Boolean> features = validFeatures(body.features(), ProductDefinitions.featureKeys(product));
        if (row.archived && (Boolean.TRUE.equals(body.visible()) || Boolean.TRUE.equals(body.purchasable()))) {
            throw offerArchived();
        }
        boolean pricesGiven = body.monthlyPrice() != null || body.annualPrice() != null;
        if (pricesGiven) {
            row.monthlyPrice = body.monthlyPrice();
            row.annualPrice = body.annualPrice();
        }
        if (Boolean.TRUE.equals(body.purchasable()) && row.monthlyPrice == null) {
            throw ProductRefused.badRequest("A purchasable offer needs a monthly price in " + row.currency);
        }
        row.name = body.name().trim();
        if (body.description() != null) {
            row.description = body.description().isBlank() ? null : body.description().trim();
        }
        row.limits = toJson(limits);
        row.features = toJson(features);
        row.sortOrder = body.sortOrder() == null ? 0 : body.sortOrder();
        row.visible = !row.archived && (body.visible() == null || body.visible());
        row.purchasable = Boolean.TRUE.equals(body.purchasable());
        row.updatedBy = actor;
        row.updatedAt = Instant.now();
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put(PRODUCT_FIELD, row.product());
        detail.put("code", row.code());
        detail.put("monthlyPrice", row.monthlyPrice);
        detail.put("annualPrice", row.annualPrice);
        detail.put("purchasable", row.purchasable);
        return row.<ProductOffer>persist()
                .call(saved -> Panache.flush())
                .call(saved -> pricesGiven ? sync(saved, offerPrices(saved), saved.currency, actor)
                        : Uni.createFrom().voidItem())
                .call(saved -> IamAuditEvent.of(null, actor, action, saved.product() + "/" + saved.code(), detail)
                        .persist())
                .flatMap(saved -> platformViewOf(saved, product));
    }

    private static Uni<PlatformOfferView> platformViewOf(ProductOffer offer, Product product) {
        return ProductPrice.activeOfProduct(offer.product())
                .map(prices -> platformView(offer, pricesOf(prices, offer.code()), product));
    }

    private static ProductRefused offerArchived() {
        return ProductRefused.conflict("offer_archived", "The offer is archived");
    }

    /**
     * The offer when it may be chosen for a new subscription, plan, trial or coupon; 409 {@code offer_archived} when
     * archived, unless it is in {@code kept}. Lock the product before taking other locks in the transaction.
     */
    public static Uni<ProductOffer> requireSelectable(String product, String code, Collection<String> kept) {
        return require(product, code).map(offer -> {
            if (offer.archived && !kept.contains(offer.code())) {
                throw offerArchived();
            }
            return offer;
        });
    }

    public static Uni<ProductOffer> requireSelectable(String product, String code) {
        return requireSelectable(product, code, Set.of());
    }

    /**
     * Applies a change of the product's keys to every offer: a removed key is dropped, an added limit is unlimited
     * and an added feature is false. Needs a transaction with the product locked.
     */
    static Uni<Void> reshape(String product, List<String> limitKeys, List<String> featureKeys, String actor) {
        return ProductOffer.ofProduct(product).flatMap(rows -> {
            Instant now = Instant.now();
            for (ProductOffer row : rows) {
                Map<String, Integer> limits = read(row.limits, new TypeReference<>() {
                });
                Map<String, Boolean> features = read(row.features, new TypeReference<>() {
                });
                Map<String, Integer> newLimits = new LinkedHashMap<>();
                limitKeys.forEach(k -> newLimits.put(k, limits.get(k)));
                Map<String, Boolean> newFeatures = new LinkedHashMap<>();
                featureKeys.forEach(k -> newFeatures.put(k, Boolean.TRUE.equals(features.get(k))));
                if (!newLimits.equals(limits) || !newFeatures.equals(features)) {
                    row.limits = toJson(newLimits);
                    row.features = toJson(newFeatures);
                    row.updatedBy = actor;
                    row.updatedAt = now;
                }
            }
            return Panache.flush();
        });
    }

    private static Map<PriceKey, Desired> offerPrices(ProductOffer offer) {
        Map<PriceKey, Desired> desired = new LinkedHashMap<>();
        List<String> providers = allProviders();
        if (offer.monthlyPrice != null) {
            desired.put(new PriceKey(offer.currency, Period.MONTHLY), new Desired(offer.monthlyPrice, providers));
        }
        if (offer.annualPrice != null) {
            desired.put(new PriceKey(offer.currency, Period.ANNUAL), new Desired(offer.annualPrice, providers));
        }
        return desired;
    }

    /**
     * Makes the offer's active prices those desired, within {@code currency}, or in every currency when null. With a
     * {@code currency}, a price of the same amount keeps its providers. Answers the offer's active prices. Needs a
     * transaction.
     */
    private static Uni<List<ProductPrice>> sync(ProductOffer offer, Map<PriceKey, Desired> desired, String currency,
            String actor) {
        Instant now = Instant.now();
        return ProductPrice.ofOffer(offer.product(), offer.code()).flatMap(rows -> {
            Set<PriceKey> kept = new LinkedHashSet<>();
            List<ProductPrice> active = new ArrayList<>();
            for (ProductPrice row : rows) {
                if (!row.active) {
                    continue;
                }
                PriceKey key = new PriceKey(row.currency, row.period);
                if (keepPrice(row, desired.get(key), currency)) {
                    kept.add(key);
                    active.add(row);
                } else {
                    row.active = false;
                    row.updatedBy = actor;
                    row.updatedAt = now;
                }
            }
            Uni<Void> chain = Panache.flush();
            for (Map.Entry<PriceKey, Desired> e : desired.entrySet()) {
                if (!kept.contains(e.getKey())) {
                    ProductPrice row = newPrice(offer, e.getKey(), e.getValue(), actor, now);
                    active.add(row);
                    chain = chain.call(v -> row.persist());
                }
            }
            return chain.call(v -> Panache.flush()).replaceWith(active);
        });
    }

    private static boolean keepPrice(ProductPrice row, Desired wanted, String currency) {
        if (currency != null && !currency.equals(row.currency)) {
            return true;
        }
        return wanted != null && wanted.amount() == row.amount
                && (currency != null || wanted.providers().equals(providersOf(row)));
    }

    private static ProductPrice newPrice(ProductOffer offer, PriceKey key, Desired want, String actor, Instant now) {
        ProductPrice row = new ProductPrice();
        row.product = offer.product();
        row.offer = offer.code();
        row.currency = key.currency();
        row.period = key.period();
        row.amount = want.amount();
        row.providers = toJson(want.providers());
        row.active = true;
        row.createdBy = actor;
        row.createdAt = now;
        row.updatedBy = actor;
        row.updatedAt = now;
        return row;
    }

    /** Copies the active prices in the offer's currency to the offer's price columns. Needs a transaction. */
    private static Uni<Void> mirror(ProductOffer offer, List<ProductPrice> active, String actor) {
        offer.monthlyPrice = amountOf(active, offer.currency, Period.MONTHLY);
        offer.annualPrice = amountOf(active, offer.currency, Period.ANNUAL);
        offer.updatedBy = actor;
        offer.updatedAt = Instant.now();
        return Panache.flush();
    }

    private static Long amountOf(List<ProductPrice> prices, String currency, Period period) {
        return prices.stream().filter(p -> p.active && p.currency.equals(currency) && p.period == period)
                .map(p -> p.amount).findFirst().orElse(null);
    }

    private static List<ProductPrice> pricesOf(List<ProductPrice> prices, String offer) {
        return prices.stream().filter(p -> p.offer.equals(offer)).toList();
    }

    private static Map<String, Object> priceDetail(String product, String offer, List<ProductPrice> active) {
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put(PRODUCT_FIELD, product);
        detail.put("offer", offer);
        detail.put("prices", active.stream().map(p -> p.currency + "/" + p.period + "=" + p.amount).toList());
        return detail;
    }

    private static Map<PriceKey, Desired> validPrices(PricesRequest body) {
        if (body == null || body.prices() == null) {
            throw ProductRefused.badRequest("prices is required");
        }
        Map<PriceKey, Desired> out = new LinkedHashMap<>();
        for (PriceInput in : body.prices()) {
            if (in == null) {
                throw ProductRefused.badRequest("A price is required");
            }
            String currency = Currencies.require(in.currency(), "currency");
            Period period = period(in.period());
            if (in.amount() == null || in.amount() <= 0) {
                throw ProductRefused.badRequest("amount must be a positive whole amount");
            }
            if (out.put(new PriceKey(currency, period), new Desired(in.amount(), providers(in.providers()))) != null) {
                throw ProductRefused.badRequest("Each currency and period at most once: " + currency + "/" + period);
            }
        }
        return out;
    }

    private static Period period(String value) {
        try {
            return Period.valueOf(value == null ? "" : value.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw ProductRefused.badRequest("period is MONTHLY or ANNUAL");
        }
    }

    private static List<String> allProviders() {
        return List.copyOf(new TreeSet<>(PROVIDERS));
    }

    private static List<String> providers(List<String> given) {
        if (given == null) {
            return allProviders();
        }
        TreeSet<String> out = new TreeSet<>();
        for (String p : given) {
            String name = p == null ? "" : p.trim().toUpperCase(Locale.ROOT);
            if (!PROVIDERS.contains(name)) {
                throw ProductRefused.badRequest("Unknown provider: " + p + "; known: " + PROVIDERS);
            }
            out.add(name);
        }
        if (out.isEmpty()) {
            throw ProductRefused.badRequest("providers must name at least one provider");
        }
        return List.copyOf(out);
    }

    public static List<String> providersOf(ProductPrice price) {
        try {
            return JSON.readValue(price.providers == null ? "[]" : price.providers, new TypeReference<List<String>>() {
            });
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Stored price providers are not a JSON array", e);
        }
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

    /** 404 {@code product_not_found} when the product does not exist. Needs a session. */
    public static Uni<String> requireProduct(String product) {
        return requireProductRow(product).map(row -> product);
    }

    /** The product, or 404 {@code product_not_found}. Needs a session. */
    public static Uni<Product> requireProductRow(String product) {
        return Product.byCode(product).map(row -> requireProduct(row, product));
    }

    private static Uni<Product> lockProduct(String product) {
        return Product.lockByCode(product).map(row -> requireProduct(row, product));
    }

    /** Locks the product against offer archival before a transaction selects an offer. */
    public static Uni<Product> lockForSelection(String product) {
        return Product.readLockByCode(product).map(row -> requireProduct(row, product));
    }

    public static Uni<String> lockOnSaleForSelection(String product) {
        return Product.readLockByCode(product).map(row -> onSale(row, product));
    }

    private static Product requireProduct(Product row, String product) {
        if (row == null) {
            throw ProductRefused.notFound("product_not_found", "Unknown product: " + product);
        }
        return row;
    }

    /** 404 {@code product_not_found} when the product does not exist or is archived. Needs a session. */
    public static Uni<String> requireOnSale(String product) {
        return Product.byCode(product).map(row -> onSale(row, product));
    }

    private static String onSale(Product row, String product) {
        if (row == null || row.status != Product.Status.ACTIVE) {
            throw ProductRefused.notFound("product_not_found", "Unknown product: " + product);
        }
        return product;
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

    /** {@code active} holds the offer's active prices; {@code product} is the offer's. */
    public static OfferView view(ProductOffer o, List<ProductPrice> active, Product product) {
        return new OfferView(o.code(), o.name, o.description, o.currency, amountOf(active, o.currency, Period.MONTHLY),
                amountOf(active, o.currency, Period.ANNUAL), limitsOf(o, product), featuresOf(o, product), o.sortOrder,
                o.visible, o.purchasable);
    }

    private static PlatformOfferView platformView(ProductOffer o, List<ProductPrice> active, Product product) {
        OfferView v = view(o, active, product);
        return new PlatformOfferView(v.code(), v.name(), v.description(), v.currency(), v.monthlyPrice(), v.annualPrice(), v.limits(),
                v.features(), v.sortOrder(), v.visible(), v.purchasable(), o.archived,
                active.stream().map(ProductOffers::priceView).toList(), o.updatedAt, o.updatedBy);
    }

    static PriceView priceView(ProductPrice p) {
        return new PriceView(p.id, p.offer, p.currency, p.period, p.amount, providersOf(p), p.active, p.createdAt,
                p.createdBy, p.updatedAt);
    }

    /** The offer's limits in the order the product defines them. */
    public static Map<String, Integer> limitsOf(ProductOffer o, Product product) {
        Map<String, Integer> stored = read(o.limits, new TypeReference<>() {
        });
        Map<String, Integer> out = new LinkedHashMap<>();
        ProductDefinitions.limitKeys(product).forEach(k -> out.put(k, stored.get(k)));
        return out;
    }

    /** The offer's features in the order the product defines them. */
    public static Map<String, Boolean> featuresOf(ProductOffer o, Product product) {
        Map<String, Boolean> stored = read(o.features, new TypeReference<>() {
        });
        Map<String, Boolean> out = new LinkedHashMap<>();
        ProductDefinitions.featureKeys(product).forEach(k -> out.put(k, Boolean.TRUE.equals(stored.get(k))));
        return out;
    }

    private static void checkBody(OfferRequest body) {
        if (body == null) {
            throw ProductRefused.badRequest("A body is required");
        }
        String name = body.name() == null ? "" : body.name().trim();
        if (name.isEmpty() || name.length() > MAX_NAME) {
            throw ProductRefused.badRequest("name is required, at most " + MAX_NAME + " characters");
        }
        String rawDescription = body.description() == null ? "" : body.description();
        if (rawDescription.indexOf('\0') >= 0) {
            throw ProductRefused.badRequest("description cannot contain NUL");
        }
        String description = rawDescription.trim();
        if (description.codePointCount(0, description.length()) > MAX_DESCRIPTION) {
            throw ProductRefused.badRequest("description is at most " + MAX_DESCRIPTION + " characters");
        }
        if (!positiveOrNull(body.monthlyPrice()) || !positiveOrNull(body.annualPrice())) {
            throw ProductRefused.badRequest("Prices are positive whole amounts, or null");
        }
    }

    private static boolean positiveOrNull(Long price) {
        return price == null || price > 0;
    }

    private static Map<String, Integer> validLimits(Map<String, Object> limits, List<String> keys) {
        requireKeys(limits, keys, "limits");
        Map<String, Integer> out = new LinkedHashMap<>();
        for (String key : keys) {
            Object value = limits.get(key);
            if (value != null && !(value instanceof Integer n && n >= 0)) {
                throw ProductRefused.badRequest("limits." + key + " must be a non-negative integer or null");
            }
            out.put(key, (Integer) value);
        }
        return out;
    }

    private static Map<String, Boolean> validFeatures(Map<String, Object> features, List<String> keys) {
        requireKeys(features, keys, "features");
        Map<String, Boolean> out = new LinkedHashMap<>();
        for (String key : keys) {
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

    static String toJson(Object value) {
        try {
            return JSON.writeValueAsString(value);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }
}
