package com.microboxlabs.miot.core.product;

import com.microboxlabs.miot.core.iam.model.IamAuditEvent;
import com.microboxlabs.miot.core.model.Organization;
import com.microboxlabs.miot.core.product.ProductPlan.Source;
import com.microboxlabs.miot.core.product.ProductPlan.Tier;
import io.quarkus.hibernate.reactive.panache.Panache;
import io.smallrye.mutiny.Uni;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.persistence.LockModeType;
import java.time.Clock;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.NoSuchElementException;

/**
 * Reads and sets an organization's product plan. Errors: {@link NoSuchElementException} for an unknown organization
 * or product, {@link IllegalArgumentException} for a bad request, {@link IllegalStateException} for a sub-account.
 */
@ApplicationScoped
public class ProductPlans {

    public static final String AUDIT_ACTION = "product-plan.updated";

    /** {@code validUntil} is ISO-8601; null means no end. {@code source} defaults to {@code MANUAL}. */
    public record SetPlanRequest(String tier, String source, String validUntil) {
    }

    public record PlanView(String product, Tier tier, Source source, Instant validUntil, TramaTiers.Limits limits,
            TramaTiers.Features features) {
    }

    private final TramaTiers trama;
    private final Clock clock;

    @Inject
    public ProductPlans(TramaTiers trama) {
        this(trama, Clock.systemUTC());
    }

    ProductPlans(TramaTiers trama, Clock clock) {
        this.trama = trama;
        this.clock = clock;
    }

    /** The plan in force; a sub-account answers its parent's. */
    public Uni<PlanView> current(String slug, String product) {
        String code = product(product);
        return Panache.withSession(() -> organization(slug)
                .flatMap(org -> ProductPlan.find(rootId(org), code))
                .map(row -> view(code, row)));
    }

    /** Sets the plan of a top-level organization and writes the audit event {@value #AUDIT_ACTION}. */
    public Uni<PlanView> set(String slug, String product, SetPlanRequest body, String actor) {
        String code = product(product);
        Tier tier = parse(Tier.class, body == null ? null : body.tier(), "tier", null);
        Source source = parse(Source.class, body.source(), "source", Source.MANUAL);
        Instant validUntil = validUntil(body.validUntil());
        return Panache.withTransaction(() -> organization(slug)
                .flatMap(org -> {
                    if (org.parent != null) {
                        throw new IllegalStateException("Set the plan on the parent organization");
                    }
                    return Organization.<Organization>findById(org.id, LockModeType.PESSIMISTIC_WRITE);
                })
                .flatMap(org -> ProductPlan.find(org.id, code).flatMap(existing -> {
                    ProductPlan row = existing != null ? existing : new ProductPlan();
                    Map<String, Object> detail = new LinkedHashMap<>();
                    detail.put("product", code);
                    detail.put("previousTier", existing == null ? null : existing.tier.name());
                    detail.put("tier", tier.name());
                    detail.put("source", source.name());
                    detail.put("validUntil", validUntil == null ? null : validUntil.toString());
                    row.id = new ProductPlan.Key(org.id, code);
                    row.tier = tier;
                    row.source = source;
                    row.validUntil = validUntil;
                    row.updatedBy = actor;
                    row.updatedAt = clock.instant();
                    return row.<ProductPlan>persist()
                            .call(saved -> IamAuditEvent.of(org.id, actor, AUDIT_ACTION, org.slug, detail).persist())
                            .call(saved -> Panache.flush());
                }))
                .map(row -> view(code, row)));
    }

    private PlanView view(String product, ProductPlan row) {
        boolean inForce = row != null && (row.validUntil == null || row.validUntil.isAfter(clock.instant()));
        Tier tier = inForce ? row.tier : Tier.FREE;
        TramaTiers.Definition definition = trama.of(tier);
        return new PlanView(product, tier, inForce ? row.source : Source.DEFAULT, inForce ? row.validUntil : null,
                definition.limits(), definition.features());
    }

    private static Uni<Organization> organization(String slug) {
        return Organization.findBySlug(slug).map(org -> {
            if (org == null) {
                throw new NoSuchElementException("Organization not found: " + slug);
            }
            return org;
        });
    }

    private static Long rootId(Organization org) {
        return org.parent == null ? org.id : org.parent.id;
    }

    private static String product(String product) {
        if (!TramaTiers.PRODUCT.equals(product)) {
            throw new NoSuchElementException("Unknown product: " + product);
        }
        return product;
    }

    private static <E extends Enum<E>> E parse(Class<E> type, String value, String field, E fallback) {
        if (value == null || value.isBlank()) {
            if (fallback == null) {
                throw new IllegalArgumentException(field + " is required");
            }
            return fallback;
        }
        try {
            return Enum.valueOf(type, value.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("Unknown " + field + ": " + value);
        }
    }

    private Instant validUntil(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        Instant parsed;
        try {
            parsed = Instant.parse(value.trim());
        } catch (DateTimeParseException e) {
            throw new IllegalArgumentException("validUntil must be an ISO-8601 instant");
        }
        if (!parsed.isAfter(clock.instant())) {
            throw new IllegalArgumentException("validUntil must be in the future");
        }
        return parsed;
    }
}
