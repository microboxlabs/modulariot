package com.microboxlabs.miot.core.billing;

import com.microboxlabs.miot.core.billing.BillingProvider.Notice;
import com.microboxlabs.miot.core.billing.BillingProvider.RemoteCharge;
import com.microboxlabs.miot.core.billing.BillingProvider.RemotePayment;
import com.microboxlabs.miot.core.billing.BillingProvider.RemoteSubscription;
import com.microboxlabs.miot.core.billing.BillingProvider.SubscriptionState;
import com.microboxlabs.miot.core.iam.model.IamAuditEvent;
import com.microboxlabs.miot.core.product.ProductSubscription;
import com.microboxlabs.miot.core.product.ProductSubscription.Status;
import io.quarkus.hibernate.reactive.panache.Panache;
import io.quarkus.scheduler.Scheduled;
import io.smallrye.mutiny.Uni;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.jboss.logging.Logger;

/**
 * Provider notices. The webhook only verifies and queues the resource it names; a worker reads that resource from
 * the provider's API and applies it. Applying the same state twice changes nothing, and a state read late never
 * undoes a newer one: APPROVED charges and CANCELED subscriptions are final, and a rejected charge older than the
 * last approved one is ignored.
 */
@ApplicationScoped
public class BillingNotices {

    static final int MAX_ATTEMPTS = 20;
    static final int BATCH = 20;
    static final String ACTOR = "billing";
    private static final int MAX_ERROR = 500;
    private static final Duration MAX_BACKOFF = Duration.ofHours(6);
    private static final Duration RECONCILE_AHEAD = Duration.ofDays(1);
    private static final Logger LOG = Logger.getLogger(BillingNotices.class);

    /** What happened to a received notice. */
    public enum Receipt { QUEUED, IGNORED }

    private final BillingProvider provider;
    private final CheckoutSessions sessions;
    private final Subscriptions subscriptions;
    private final Clock clock;

    @Inject
    public BillingNotices(BillingProvider provider, CheckoutSessions sessions, Subscriptions subscriptions) {
        this(provider, sessions, subscriptions, Clock.systemUTC());
    }

    BillingNotices(BillingProvider provider, CheckoutSessions sessions, Subscriptions subscriptions, Clock clock) {
        this.provider = provider;
        this.sessions = sessions;
        this.subscriptions = subscriptions;
        this.clock = clock;
    }

    /**
     * Verifies and queues a notice.
     *
     * @throws NoticeRejectedException on a missing or wrong signature
     * @throws IllegalStateException    when the provider is not configured
     */
    public Uni<Receipt> receive(Map<String, String> headers, Map<String, String> query, String body) {
        Notice notice;
        try {
            notice = provider.verify(headers, query, body);
        } catch (NoticeRejectedException e) {
            LOG.warnf("Billing notice from %s rejected: %s (request id %s)", provider.name(), e.getMessage(),
                    e.requestId());
            throw e;
        }
        if (notice == null) {
            return Uni.createFrom().item(Receipt.IGNORED);
        }
        return Panache.withTransaction(() -> BillingNotice.queue(provider.name(), notice.kind().name(),
                notice.resourceId())).replaceWith(Receipt.QUEUED);
    }

    @Scheduled(every = "${miot.billing.notices.every:10s}", delayed = "30s",
            concurrentExecution = Scheduled.ConcurrentExecution.SKIP)
    Uni<Void> scheduled() {
        if (!provider.configured()) {
            return Uni.createFrom().voidItem();
        }
        return processDue().replaceWithVoid();
    }

    @Scheduled(every = "${miot.billing.reconcile.every:4h}", delayed = "10m",
            concurrentExecution = Scheduled.ConcurrentExecution.SKIP)
    Uni<Void> scheduledReconcile() {
        if (!provider.configured()) {
            return Uni.createFrom().voidItem();
        }
        return queueReconcile().replaceWithVoid();
    }

    /** Queues a read from the provider of every subscription whose paid period ended or ends within a day. */
    public Uni<Integer> queueReconcile() {
        return Panache.withTransaction(() -> BillingNotice.queueReconcile(provider.name(),
                clock.instant().plus(RECONCILE_AHEAD)));
    }

    /** Processes the notices that are due, oldest first; answers how many were applied. */
    public Uni<Integer> processDue() {
        return Panache.withSession(() -> BillingNotice.due(clock.instant(), BATCH)).flatMap(rows -> {
            Uni<Integer> chain = Uni.createFrom().item(0);
            for (BillingNotice row : List.copyOf(rows)) {
                chain = chain.flatMap(done -> process(row).map(ok -> Boolean.TRUE.equals(ok) ? done + 1 : done));
            }
            return chain;
        });
    }

    private Uni<Boolean> process(BillingNotice notice) {
        return apply(notice.kind, notice.resourceId)
                .flatMap(v -> Panache.withTransaction(() -> BillingNotice.markDone(notice.id, notice.generation,
                        clock.instant())))
                .replaceWith(true)
                .onFailure().recoverWithUni(e -> failed(notice, e).replaceWith(false));
    }

    private Uni<Void> apply(String kind, String resourceId) {
        if (BillingNotice.CHECKOUT.equals(kind)) {
            return sessions.reconcilePending(UUID.fromString(resourceId));
        }
        if (BillingNotice.REPLACED.equals(kind)) {
            return subscriptions.cancelReplaced(UUID.fromString(resourceId));
        }
        if (BillingNotice.RECONCILE.equals(kind)) {
            return reconcile(resourceId);
        }
        return switch (BillingProvider.NoticeKind.valueOf(kind)) {
            case SUBSCRIPTION -> provider.subscription(resourceId)
                    .flatMap(remote -> Panache.withTransaction(() -> applySubscription(remote)));
            case CHARGE -> provider.charge(resourceId)
                    .flatMap(remote -> Panache.withTransaction(() -> applyCharge(remote)));
            case PAYMENT -> provider.payment(resourceId)
                    .flatMap(remote -> Panache.withTransaction(() -> applyPayment(remote)));
        };
    }

    /**
     * Oldest charge first, so a later rejection is judged against the approvals before it. The subscription is
     * applied again last, so a charge recorded late does not undo a paused or canceled state.
     */
    private Uni<Void> reconcile(String externalId) {
        return provider.subscription(externalId).flatMap(remote -> provider.charges(externalId)
                .flatMap(charges -> Panache.withTransaction(() -> {
                    Uni<Void> chain = applySubscription(remote);
                    for (RemoteCharge charge : charges.stream().sorted(Comparator.comparing(RemoteCharge::chargedAt,
                            Comparator.nullsLast(Comparator.naturalOrder()))).toList()) {
                        chain = chain.call(v -> applyCharge(charge));
                    }
                    return chain.call(v -> applySubscription(remote));
                })));
    }

    private Uni<Void> applySubscription(RemoteSubscription remote) {
        return ProductSubscription.lockByExternalId(provider.name(), remote.externalId())
                .flatMap(sub -> sub == null ? sessions.reconcile(remote) : Uni.createFrom().item(sub))
                .flatMap(sub -> applySubscriptionState(sub, remote));
    }

    private Uni<Void> applySubscriptionState(ProductSubscription sub, RemoteSubscription remote) {
        Instant now = clock.instant();
        sub.providerStatus = remote.rawStatus();
        sub.updatedAt = now;
        if (sub.status == Status.CANCELED) {
            return Uni.createFrom().voidItem();
        }
        if (remote.state() == SubscriptionState.CANCELED) {
            return PromotionCodes.releaseAfterCancellation(sub, provider).flatMap(n -> {
                sub.endProvisionalAccess(now);
                sub.clearScheduledChange();
                sub.status = Status.CANCELED;
                sub.canceledAt = now;
                return audit(sub, "subscription.canceled-by-provider");
            });
        }
        if (remote.state() == SubscriptionState.PAUSED && sub.status == Status.ACTIVE) {
            sub.endProvisionalAccess(now);
            sub.status = Status.PAST_DUE;
            return audit(sub, "subscription.past-due");
        }
        return Uni.createFrom().voidItem();
    }

    private Uni<Void> applyCharge(RemoteCharge remote) {
        return locked(remote.subscriptionExternalId()).flatMap(sub -> BillingCharge.find(provider.name(),
                remote.externalId()).flatMap(existing -> {
                    Instant now = clock.instant();
                    BillingCharge charge = existing != null ? existing : newCharge(sub, remote, now);
                    if (charge.settled()) {
                        return Uni.createFrom().voidItem();
                    }
                    charge.paymentId = remote.paymentId();
                    charge.amount = remote.amount();
                    charge.currency = remote.currency();
                    charge.chargedAt = remote.chargedAt();
                    charge.updatedAt = now;
                    Uni<Void> effect = switch (remote.state()) {
                        case APPROVED -> approved(sub, charge, now);
                        case REJECTED -> rejected(sub, charge);
                        case PENDING -> {
                            charge.status = BillingCharge.Status.PENDING;
                            yield Uni.createFrom().voidItem();
                        }
                    };
                    return charge.persist().flatMap(saved -> effect);
                }));
    }

    private Uni<Void> approved(ProductSubscription sub, BillingCharge charge, Instant now) {
        if (!expected(sub, charge)) {
            charge.status = BillingCharge.Status.MISMATCHED;
            LOG.warnf("Charge %s of subscription %s does not match the expected amount; no access given",
                    charge.externalId, sub.id);
            return Uni.createFrom().voidItem();
        }
        charge.status = BillingCharge.Status.APPROVED;
        Instant when = charge.chargedAt != null ? charge.chargedAt : now;
        charge.intro = introPriced(sub, charge);
        boolean first = sub.provisional();
        if (first) {
            sub.paidUntil = null;
        }
        extend(sub, when, charge.intro && sub.introChargesLeft > 0);
        sub.updatedAt = now;
        if (first) {
            sub.activatedAt = now;
        }
        boolean changes = sub.status == Status.PENDING || sub.status == Status.PAST_DUE;
        if (changes) {
            sub.status = Status.ACTIVE;
        }
        String replacedOffer = PlanChanges.applyScheduled(sub, charge, now);
        Uni<Void> activated = first || changes ? audit(sub, "subscription.activated") : Uni.createFrom().voidItem();
        return replacedOffer == null ? activated : activated.call(v -> audit(sub, PlanChanges.AUDIT_CHANGED));
    }

    /**
     * The price in force when the charge was billed: the offer's price, or the introductory price for a charge
     * billed during the introduction. Notices may arrive out of order around the change from one to the other.
     */
    private static boolean expected(ProductSubscription sub, BillingCharge charge) {
        if (!sub.currency.equals(charge.currency) || charge.amount == null) {
            return false;
        }
        boolean list = sub.introChargesLeft == 0 && same(charge.amount, sub.listAmount);
        return same(charge.amount, sub.currentAmount) || list || introPriced(sub, charge);
    }

    private static boolean introPriced(ProductSubscription sub, BillingCharge charge) {
        if (sub.introPrice == null || charge.amount == null || !same(charge.amount, sub.introPrice)) {
            return false;
        }
        return sub.introChargesLeft > 0 || (sub.introUntil != null && charge.chargedAt != null
                && charge.chargedAt.isBefore(sub.introUntil));
    }

    private static boolean same(BigDecimal amount, long expected) {
        return amount.compareTo(BigDecimal.valueOf(expected)) == 0;
    }

    private static void extend(ProductSubscription sub, Instant when, boolean intro) {
        Instant from = sub.paidUntil != null && sub.paidUntil.isAfter(when) ? sub.paidUntil : when;
        sub.paidUntil = sub.period.after(from);
        if (sub.lastChargeAt == null || when.isAfter(sub.lastChargeAt)) {
            sub.lastChargeAt = when;
        }
        if (intro) {
            sub.introChargesLeft--;
            if (sub.introUntil == null) {
                sub.introUntil = when.atOffset(ZoneOffset.UTC).plusMonths(sub.introMonths).toInstant();
            }
        }
    }

    private Uni<Void> rejected(ProductSubscription sub, BillingCharge charge) {
        charge.status = BillingCharge.Status.REJECTED;
        boolean current = sub.lastChargeAt == null || charge.chargedAt == null
                || !charge.chargedAt.isBefore(sub.lastChargeAt);
        if (sub.status == Status.ACTIVE && current) {
            sub.endProvisionalAccess(clock.instant());
            sub.status = Status.PAST_DUE;
            sub.updatedAt = clock.instant();
            return audit(sub, "subscription.past-due");
        }
        return Uni.createFrom().voidItem();
    }

    private Uni<Void> applyPayment(RemotePayment remote) {
        String subscription = remote.subscriptionExternalId();
        if (subscription == null || !subscription.matches("[A-Za-z0-9_-]{1,64}")) {
            return Uni.createFrom().voidItem();
        }
        return BillingNotice.queue(provider.name(), BillingProvider.NoticeKind.SUBSCRIPTION.name(), subscription)
                .replaceWithVoid();
    }

    private Uni<ProductSubscription> locked(String externalId) {
        if (externalId == null) {
            return Uni.createFrom().failure(new IllegalStateException("The resource names no subscription"));
        }
        return ProductSubscription.lockByExternalId(provider.name(), externalId).map(sub -> {
            if (sub == null) {
                throw new IllegalStateException("Unknown subscription " + externalId);
            }
            return sub;
        });
    }

    private BillingCharge newCharge(ProductSubscription sub, RemoteCharge remote, Instant now) {
        BillingCharge charge = new BillingCharge();
        charge.subscriptionId = sub.id;
        charge.provider = provider.name();
        charge.externalId = remote.externalId();
        charge.status = BillingCharge.Status.PENDING;
        charge.createdAt = now;
        return charge;
    }

    /** Retried later, or FAILED after {@value #MAX_ATTEMPTS} attempts. A notice that came again is left PENDING. */
    private Uni<Void> failed(BillingNotice notice, Throwable failure) {
        int attempts = notice.attempts + 1;
        String message = String.valueOf(failure.getMessage());
        String error = message.length() > MAX_ERROR ? message.substring(0, MAX_ERROR) : message;
        boolean last = attempts >= MAX_ATTEMPTS;
        if (BillingNotice.REPLACED.equals(notice.kind)) {
            LOG.errorf("Canceling the provider subscription of replaced subscription %s failed (attempt %d%s): %s",
                    notice.resourceId, attempts, last ? ", giving up" : "", error);
        } else if (last) {
            LOG.warnf("Billing notice %d (%s) failed after %d attempts: %s", notice.id, notice.kind, attempts, error);
        }
        Instant next = clock.instant().plus(backoff(attempts));
        return Panache.withTransaction(() -> BillingNotice.retry(notice.id, notice.generation, attempts, error,
                next, last)).replaceWithVoid();
    }

    static Duration backoff(int attempts) {
        Duration growing = Duration.ofSeconds(30L * attempts * attempts);
        return growing.compareTo(MAX_BACKOFF) > 0 ? MAX_BACKOFF : growing;
    }

    private static Uni<Void> audit(ProductSubscription sub, String action) {
        return IamAuditEvent.of(sub.organizationId, ACTOR, action, sub.id.toString(), Map.of(
                "product", sub.product, "offer", sub.offer, "status", sub.status.name(),
                "paidUntil", String.valueOf(sub.paidUntil))).persist().replaceWithVoid();
    }
}
