package com.microboxlabs.miot.core.product;

import com.microboxlabs.miot.core.iam.model.IamAuditEvent;
import io.quarkus.hibernate.reactive.panache.Panache;
import io.smallrye.mutiny.Uni;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import org.eclipse.microprofile.config.inject.ConfigProperty;

/** Starts the one free trial a top-level organization gets of a product. Off unless configured. */
@ApplicationScoped
public class ProductTrials {

    public static final String AUDIT_ACTION = "product-trial.started";

    private final boolean enabled;
    private final int days;
    private final String offer;
    private final ProductPlans plans;
    private final Clock clock;

    @Inject
    public ProductTrials(@ConfigProperty(name = "miot.billing.trial.enabled", defaultValue = "false") boolean enabled,
            @ConfigProperty(name = "miot.billing.trial.days", defaultValue = "14") int days,
            @ConfigProperty(name = "miot.billing.trial.offer", defaultValue = "PRO") String offer,
            ProductPlans plans) {
        this(enabled, days, offer, plans, Clock.systemUTC());
    }

    ProductTrials(boolean enabled, int days, String offer, ProductPlans plans, Clock clock) {
        if (enabled && days < 1) {
            throw new IllegalArgumentException("miot.billing.trial.days must be at least 1");
        }
        this.enabled = enabled;
        this.days = days;
        this.offer = offer;
        this.plans = plans;
        this.clock = clock;
    }

    public Uni<ProductPlans.PlanView> start(String slug, String product, String actor) {
        return Panache.withTransaction(() -> ProductOffers.lockOnSaleForSelection(product)
                .invoke(p -> {
                    if (!enabled) {
                        throw ProductRefused.conflict("trial_disabled", "Trials are not offered");
                    }
                })
                .flatMap(p -> ProductOffers.requireSelectable(product, offer))
                .flatMap(trialOffer -> ProductOffers.organization(slug)
                        .flatMap(ProductPlans::lockedTopLevel)
                        .flatMap(org -> ProductTrial.find(org.id, product).flatMap(existing -> {
                            if (existing != null) {
                                throw ProductRefused.conflict("trial_used", "The organization already had a trial");
                            }
                            return ProductSubscription.everActivated(org.id, product)
                                    .flatMap(paid -> Boolean.TRUE.equals(paid) ? Uni.createFrom().item(true)
                                            : ProductSubscription.findLive(org.id, product).map(Objects::nonNull));
                        }).flatMap(subscribed -> {
                            if (Boolean.TRUE.equals(subscribed)) {
                                throw ProductRefused.conflict("trial_not_eligible",
                                        "The organization already had a subscription");
                            }
                            Instant now = clock.instant();
                            ProductTrial trial = new ProductTrial();
                            trial.organizationId = org.id;
                            trial.product = product;
                            trial.offer = trialOffer.code();
                            trial.startedAt = now;
                            trial.endsAt = now.plus(Duration.ofDays(days));
                            trial.startedBy = actor;
                            Map<String, Object> detail = new LinkedHashMap<>();
                            detail.put("product", product);
                            detail.put("offer", trial.offer);
                            detail.put("endsAt", trial.endsAt.toString());
                            return trial.persist()
                                    .call(saved -> IamAuditEvent.of(org.id, actor, AUDIT_ACTION, org.slug, detail)
                                            .persist())
                                    .call(saved -> Panache.flush())
                                    .flatMap(saved -> plans.effective(org.id, product));
                        }))));
    }
}
