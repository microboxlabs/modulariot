package com.microboxlabs.miot.core.billing;

import com.microboxlabs.miot.core.iam.model.IamAuditEvent;
import com.microboxlabs.miot.core.product.ProductSubscription;
import io.quarkus.hibernate.reactive.panache.Panache;
import io.quarkus.scheduler.Scheduled;
import io.smallrye.mutiny.Uni;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import org.jboss.logging.Logger;

/**
 * After a subscription's last introductory charge, sets the provider's amount to the offer's price. Works from the
 * stored state, so a restart picks up where it stopped; the provider call sets an absolute amount and is safe to
 * repeat.
 */
@ApplicationScoped
public class IntroPriceEnd {

    public static final String AUDIT_ACTION = "subscription.amount-changed";
    private static final Logger LOG = Logger.getLogger(IntroPriceEnd.class);

    private final BillingProvider provider;

    @Inject
    public IntroPriceEnd(BillingProvider provider) {
        this.provider = provider;
    }

    @Scheduled(every = "${miot.billing.intro-end.every:5m}", delayed = "1m",
            concurrentExecution = Scheduled.ConcurrentExecution.SKIP)
    Uni<Void> scheduled() {
        if (!provider.configured()) {
            return Uni.createFrom().voidItem();
        }
        return run().replaceWithVoid();
    }

    /** Changes every due subscription; answers how many changed. */
    public Uni<Integer> run() {
        return Panache.withSession(() -> ProductSubscription.findIntroEnded(provider.name())).flatMap(rows -> {
            Uni<Integer> chain = Uni.createFrom().item(0);
            for (ProductSubscription row : rows) {
                chain = chain.flatMap(n -> change(row).map(changed -> Boolean.TRUE.equals(changed) ? n + 1 : n)
                        .onFailure().recoverWithItem(e -> {
                            LOG.warnf("Ending the introductory price of subscription %s failed: %s", row.id,
                                    e.getMessage());
                            return n;
                        }));
            }
            return chain;
        });
    }

    private Uni<Boolean> change(ProductSubscription row) {
        return Panache.withTransaction(() -> ProductSubscription.lockById(row.id).flatMap(sub -> {
            if (sub == null || sub.currentAmount == sub.listAmount || sub.scheduledOffer != null) {
                return Uni.createFrom().item(false);
            }
            return provider.changeAmount(sub.externalId, sub.listAmount, sub.currency)
                    .flatMap(v -> recordListAmount(sub));
        }));
    }

    private static Uni<Boolean> recordListAmount(ProductSubscription sub) {
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("product", sub.product);
        detail.put("from", sub.currentAmount);
        detail.put("to", sub.listAmount);
        sub.currentAmount = sub.listAmount;
        sub.updatedAt = Instant.now();
        return IamAuditEvent.of(sub.organizationId, BillingNotices.ACTOR, AUDIT_ACTION, sub.id.toString(), detail)
                .persist().replaceWith(true);
    }
}
