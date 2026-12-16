package com.microboxlabs.miot.core.product;

import com.microboxlabs.miot.core.iam.model.IamAuditEvent;
import com.microboxlabs.miot.core.model.Organization;
import com.microboxlabs.miot.core.product.ProductPlan.Source;
import io.quarkus.hibernate.reactive.panache.Panache;
import io.smallrye.mutiny.Uni;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.time.Clock;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * The plan in force for an organization. Precedence: a platform owner's plan in force, then a subscription that
 * gives access, then a trial in force, else {@code NONE}. A sub-account answers its parent's plan.
 */
@ApplicationScoped
public class ProductPlans {

    public static final String AUDIT_ACTION = "product-plan.updated";
    public static final String SOURCE_SUBSCRIPTION = "SUBSCRIPTION";
    public static final String SOURCE_TRIAL = "TRIAL";

    public enum Status { NONE, TRIAL, ACTIVE, PAST_DUE, CANCELED }

    public record OfferRef(String code, String name) {
    }

    /** {@code offer}, {@code limits}, {@code features} and {@code source} are null when the status is NONE. */
    public record PlanView(String product, Status status, OfferRef offer, Map<String, Integer> limits,
            Map<String, Boolean> features, Instant validUntil, Instant trialEndsAt, Instant introUntil,
            Long introPrice, String source) {
    }

    /** {@code validUntil} is ISO-8601; null means no end. {@code source} defaults to {@code MANUAL}. */
    public record SetPlanRequest(String offer, String source, String validUntil) {
    }

    private final Clock clock;

    @Inject
    public ProductPlans() {
        this(Clock.systemUTC());
    }

    ProductPlans(Clock clock) {
        this.clock = clock;
    }

    public Uni<PlanView> current(String slug, String product) {
        return Panache.withSession(() -> ProductOffers.requireProduct(product)
                .flatMap(p -> ProductOffers.organization(slug))
                .flatMap(org -> effective(ProductOffers.rootId(org), product)));
    }

    /** The plan in force for a top-level organization. Needs a session. */
    public Uni<PlanView> effective(Long organizationId, String product) {
        Instant now = clock.instant();
        return ProductPlan.find(organizationId, product)
                .flatMap(manual -> inForce(manual, now) ? Uni.createFrom().item(choose(manual, null, null, now))
                        : subscriptionOrTrial(organizationId, product, now))
                .flatMap(choice -> choice.offer() == null ? Uni.createFrom().item(none(product))
                        : Product.byCode(product).flatMap(p -> ProductOffer.byCode(product, choice.offer())
                                .map(offer -> view(p, choice, offer))));
    }

    private static Uni<Choice> subscriptionOrTrial(Long organizationId, String product, Instant now) {
        return ProductSubscription.findGranting(organizationId, product, now)
                .flatMap(sub -> sub != null ? Uni.createFrom().item(choose(null, sub, null, now))
                        : ProductTrial.find(organizationId, product).map(trial -> choose(null, null, trial, now)));
    }

    /** What the plan in force is made of; {@code offer} is null with {@code NONE}. */
    public record Choice(Status status, String offer, Dates dates, String source) {
    }

    /**
     * The plan in force from an organization's platform plan, its subscription giving access
     * ({@link ProductSubscription#granting}) and its trial, any of them null.
     */
    public static Choice choose(ProductPlan manual, ProductSubscription granting, ProductTrial trial, Instant now) {
        if (inForce(manual, now)) {
            return new Choice(Status.ACTIVE, manual.offer, new Dates(manual.validUntil, null, null, null),
                    manual.source.name());
        }
        if (granting != null) {
            boolean intro = granting.introUntil != null && granting.introUntil.isAfter(now);
            return new Choice(Status.valueOf(granting.status.name()), granting.offer, new Dates(granting.paidUntil,
                    null, intro ? granting.introUntil : null, intro ? granting.introPrice : null), SOURCE_SUBSCRIPTION);
        }
        if (trial != null && trial.endsAt.isAfter(now)) {
            return new Choice(Status.TRIAL, trial.offer, new Dates(trial.endsAt, trial.endsAt, null, null),
                    SOURCE_TRIAL);
        }
        return new Choice(Status.NONE, null, null, null);
    }

    public static boolean inForce(ProductPlan manual, Instant now) {
        return manual != null && (manual.validUntil == null || manual.validUntil.isAfter(now));
    }

    private static PlanView none(String product) {
        return new PlanView(product, Status.NONE, null, null, null, null, null, null, null, null);
    }

    /** Sets the plan of a top-level organization and writes the audit event {@value #AUDIT_ACTION}. */
    public Uni<PlanView> set(String slug, String product, SetPlanRequest body, String actor) {
        if (body == null || body.offer() == null || body.offer().isBlank()) {
            throw ProductRefused.badRequest("offer is required");
        }
        Source source = source(body.source());
        Instant validUntil = validUntil(body.validUntil());
        return Panache.withTransaction(() -> ProductOffers.lockForSelection(product)
                .flatMap(p -> ProductOffers.organization(slug))
                .flatMap(ProductPlans::lockedTopLevel)
                .flatMap(org -> ProductPlan.find(org.id, product)
                        .flatMap(existing -> ProductOffers.requireSelectable(product, body.offer(),
                                        inForce(existing, clock.instant()) ? Set.of(existing.offer) : Set.of())
                                .flatMap(offer -> save(org, product, existing, offer.code(), source, validUntil,
                                        actor)))
                        .flatMap(saved -> effective(org.id, product))));
    }

    /** 409 {@code not_top_level} for a sub-account. */
    public static Organization topLevel(Organization org) {
        if (org.parent != null) {
            throw ProductRefused.conflict("not_top_level", "Use the parent organization");
        }
        return org;
    }

    /** 409 {@code not_top_level} for a sub-account; locks the organization row. Needs a transaction. */
    public static Uni<Organization> lockedTopLevel(Organization org) {
        return Organization.lockById(topLevel(org).id);
    }

    /**
     * Writes the organization's platform plan and the audit event {@value #AUDIT_ACTION}. Needs a transaction with
     * the organization locked.
     */
    public Uni<ProductPlan> save(Organization org, String product, ProductPlan existing, String offer,
            Source source, Instant validUntil, String actor) {
        ProductPlan row = existing != null ? existing : new ProductPlan();
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("product", product);
        detail.put("previousOffer", existing == null ? null : existing.offer);
        detail.put("offer", offer);
        detail.put("source", source.name());
        detail.put("validUntil", validUntil == null ? null : validUntil.toString());
        row.id = new ProductPlan.Key(org.id, product);
        row.offer = offer;
        row.source = source;
        row.validUntil = validUntil;
        row.updatedBy = actor;
        row.updatedAt = clock.instant();
        return row.<ProductPlan>persist()
                .call(saved -> IamAuditEvent.of(org.id, actor, AUDIT_ACTION, org.slug, detail).persist())
                .call(saved -> Panache.flush());
    }

    public record Dates(Instant validUntil, Instant trialEndsAt, Instant introUntil, Long introPrice) {
    }

    /** {@code offer} is the choice's offer; null when it was removed. */
    public static PlanView view(Product product, Choice choice, ProductOffer offer) {
        return new PlanView(product.code, choice.status(), new OfferRef(choice.offer(), offer == null
                ? choice.offer() : offer.name), offer == null ? null : ProductOffers.limitsOf(offer, product),
                offer == null ? null : ProductOffers.featuresOf(offer, product), choice.dates().validUntil(),
                choice.dates().trialEndsAt(), choice.dates().introUntil(), choice.dates().introPrice(),
                choice.source());
    }

    private static Source source(String value) {
        if (value == null || value.isBlank()) {
            return Source.MANUAL;
        }
        try {
            return Source.valueOf(value.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw ProductRefused.badRequest("Unknown source: " + value);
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
            throw ProductRefused.badRequest("validUntil must be an ISO-8601 instant");
        }
        if (!parsed.isAfter(clock.instant())) {
            throw ProductRefused.badRequest("validUntil must be in the future");
        }
        return parsed;
    }
}
