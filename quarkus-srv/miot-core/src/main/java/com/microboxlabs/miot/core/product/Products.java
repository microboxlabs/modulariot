package com.microboxlabs.miot.core.product;

import com.microboxlabs.miot.core.iam.model.IamAuditEvent;
import com.microboxlabs.miot.core.model.PgConstraints;
import com.microboxlabs.miot.core.product.ProductDefinitions.FeatureDefinition;
import com.microboxlabs.miot.core.product.ProductDefinitions.LimitDefinition;
import io.quarkus.hibernate.reactive.panache.Panache;
import io.smallrye.mutiny.Uni;
import jakarta.enterprise.context.ApplicationScoped;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

/** The products the platform sells. Platform owners create, rename and archive them. */
@ApplicationScoped
public class Products {

    public static final String AUDIT_CREATED = "product.created";
    public static final String AUDIT_UPDATED = "product.updated";

    private static final Pattern CODE = Pattern.compile("[a-z][a-z0-9-]{1,31}");
    private static final int MAX_NAME = 80;
    private static final int MAX_DESCRIPTION = 500;

    public record ProductView(String code, String name, String description, Product.Status status,
            List<LimitDefinition> limitDefinitions, List<FeatureDefinition> featureDefinitions, ProductStats stats,
            Instant createdAt, String createdBy, Instant updatedAt, String updatedBy) {
    }

    /** Definitions default to none. */
    public record CreateRequest(String code, String name, String description,
            List<LimitDefinition> limitDefinitions, List<FeatureDefinition> featureDefinitions) {
    }

    /**
     * {@code status} is ACTIVE or ARCHIVED; null keeps it. A null definitions list keeps the definitions; a given one
     * replaces them and reshapes every offer of the product.
     */
    public record UpdateRequest(String name, String description, String status,
            List<LimitDefinition> limitDefinitions, List<FeatureDefinition> featureDefinitions,
            Instant expectedUpdatedAt) {
    }

    public Uni<List<ProductView>> list() {
        return Panache.withSession(() -> Product.listOrdered().flatMap(rows -> ProductStats.of(null, Instant.now())
                .map(stats -> rows.stream().map(p -> view(p, stats.getOrDefault(p.code, ProductStats.EMPTY)))
                        .toList())));
    }

    public Uni<ProductView> create(CreateRequest body, String actor) {
        if (body == null) {
            throw ProductRefused.badRequest("A body is required");
        }
        String code = body.code() == null ? "" : body.code().trim().toLowerCase(Locale.ROOT);
        if (!CODE.matcher(code).matches()) {
            throw ProductRefused.badRequest("code is 2 to 32 lower-case letters, digits and hyphens, from a letter");
        }
        String name = name(body.name());
        String description = description(body.description());
        List<LimitDefinition> limits = ProductDefinitions.validLimits(body.limitDefinitions());
        List<FeatureDefinition> features = ProductDefinitions.validFeatures(body.featureDefinitions());
        return Panache.withTransaction(() -> Product.byCode(code).flatMap(existing -> {
            if (existing != null) {
                throw productExists();
            }
            Instant now = Instant.now().truncatedTo(ChronoUnit.MICROS);
            Product row = new Product();
            row.code = code;
            row.name = name;
            row.description = description;
            row.status = Product.Status.ACTIVE;
            row.limitDefinitions = ProductDefinitions.toJson(limits);
            row.featureDefinitions = ProductDefinitions.toJson(features);
            row.createdBy = actor;
            row.createdAt = now;
            row.updatedBy = actor;
            row.updatedAt = now;
            return row.<Product>persist().call(saved -> audit(actor, AUDIT_CREATED, saved));
        })).onFailure(e -> PgConstraints.isUniqueViolation(e, "product_pkey")).transform(e -> productExists())
                .map(p -> view(p, ProductStats.EMPTY));
    }

    private static ProductRefused productExists() {
        return ProductRefused.conflict("product_exists", "The product already exists");
    }

    public Uni<ProductView> update(String code, UpdateRequest body, String actor) {
        if (body == null) {
            throw ProductRefused.badRequest("A body is required");
        }
        String name = name(body.name());
        String description = description(body.description());
        Product.Status status = status(body.status());
        List<LimitDefinition> limits = ProductDefinitions.validLimits(body.limitDefinitions());
        List<FeatureDefinition> features = ProductDefinitions.validFeatures(body.featureDefinitions());
        return Panache.withTransaction(() -> Product.lockByCode(code).flatMap(row -> {
            if (row == null) {
                throw ProductRefused.notFound("product_not_found", "Unknown product: " + code);
            }
            checkVersion(row, body.expectedUpdatedAt());
            row.name = name;
            row.description = description;
            if (status != null) {
                row.status = status;
            }
            row.updatedBy = actor;
            row.updatedAt = Instant.now().truncatedTo(ChronoUnit.MICROS);
            return updateDefinitions(row, body, limits, features, actor)
                    .flatMap(v -> audit(actor, AUDIT_UPDATED, row))
                    .flatMap(v -> ProductStats.of(code, Instant.now()))
                    .map(stats -> view(row, stats.getOrDefault(code, ProductStats.EMPTY)));
        }));
    }

    private static void checkVersion(Product row, Instant expectedUpdatedAt) {
        if (expectedUpdatedAt != null && !expectedUpdatedAt.equals(row.updatedAt)) {
            throw ProductRefused.conflict("product_changed", "The product changed. Reload it and retry your edit.");
        }
    }

    private static Uni<Void> updateDefinitions(Product row, UpdateRequest body, List<LimitDefinition> limits,
            List<FeatureDefinition> features, String actor) {
        List<String> limitKeys = ProductDefinitions.limitKeys(row);
        List<String> featureKeys = ProductDefinitions.featureKeys(row);
        if (body.limitDefinitions() != null) {
            row.limitDefinitions = ProductDefinitions.toJson(limits);
        }
        if (body.featureDefinitions() != null) {
            row.featureDefinitions = ProductDefinitions.toJson(features);
        }
        List<String> newLimitKeys = ProductDefinitions.limitKeys(row);
        List<String> newFeatureKeys = ProductDefinitions.featureKeys(row);
        return newLimitKeys.equals(limitKeys) && newFeatureKeys.equals(featureKeys)
                ? Uni.createFrom().voidItem()
                : ProductOffers.reshape(row.code, newLimitKeys, newFeatureKeys, actor);
    }

    private static Uni<Void> audit(String actor, String action, Product row) {
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("name", row.name);
        detail.put("status", row.status.name());
        detail.put("limitKeys", ProductDefinitions.limitKeys(row));
        detail.put("featureKeys", ProductDefinitions.featureKeys(row));
        return IamAuditEvent.of(null, actor, action, row.code, detail).persist().replaceWithVoid();
    }

    private static String name(String value) {
        String name = value == null ? "" : value.trim();
        if (name.isEmpty() || name.length() > MAX_NAME) {
            throw ProductRefused.badRequest("name is required, at most " + MAX_NAME + " characters");
        }
        return name;
    }

    private static String description(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        if (value.trim().length() > MAX_DESCRIPTION) {
            throw ProductRefused.badRequest("description is at most " + MAX_DESCRIPTION + " characters");
        }
        return value.trim();
    }

    private static Product.Status status(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        try {
            return Product.Status.valueOf(value.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw ProductRefused.badRequest("status is ACTIVE or ARCHIVED");
        }
    }

    private static ProductView view(Product p, ProductStats stats) {
        return new ProductView(p.code, p.name, p.description, p.status, ProductDefinitions.limits(p),
                ProductDefinitions.features(p), stats, p.createdAt, p.createdBy, p.updatedAt, p.updatedBy);
    }
}
