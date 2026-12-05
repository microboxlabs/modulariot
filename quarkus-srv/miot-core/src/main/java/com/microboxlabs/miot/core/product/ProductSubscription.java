package com.microboxlabs.miot.core.product;

import io.quarkus.hibernate.reactive.panache.PanacheEntityBase;
import io.smallrye.mutiny.Uni;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.LockModeType;
import jakarta.persistence.Table;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;

/** A paid subscription of a top-level organization to a product offer. Amounts are whole pesos. */
@Entity
@Table(name = "product_subscription", schema = "miot_core")
public class ProductSubscription extends PanacheEntityBase {

    public enum Status { PENDING, ACTIVE, PAST_DUE, CANCELED }

    public enum Period {
        MONTHLY(1), ANNUAL(12);

        public final int months;

        Period(int months) {
            this.months = months;
        }

        public Instant after(Instant from) {
            return from.atOffset(ZoneOffset.UTC).plusMonths(months).toInstant();
        }
    }

    public static final Duration ACTIVE_GRACE = Duration.ofDays(3);

    @Id
    public UUID id;

    @Column(name = "organization_id", nullable = false)
    public Long organizationId;

    @Column(nullable = false)
    public String product;

    @Column(nullable = false)
    public String offer;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    public Period period;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    public Status status;

    @Column(nullable = false)
    public String provider;

    @Column(name = "external_id")
    public String externalId;

    @Column(name = "provider_status")
    public String providerStatus;

    @Column(nullable = false)
    public String currency;

    @Column(name = "list_amount", nullable = false)
    public long listAmount;

    @Column(name = "current_amount", nullable = false)
    public long currentAmount;

    @Column(name = "payer_email", nullable = false)
    public String payerEmail;

    @Column(name = "paid_until")
    public Instant paidUntil;

    @Column(name = "last_charge_at")
    public Instant lastChargeAt;

    @Column(name = "promotion_code_id")
    public Long promotionCodeId;

    @Column(name = "intro_price")
    public Long introPrice;

    @Column(name = "intro_months")
    public Integer introMonths;

    @Column(name = "intro_charges_left", nullable = false)
    public int introChargesLeft;

    @Column(name = "intro_until")
    public Instant introUntil;

    @Column(name = "created_by")
    public String createdBy;

    @Column(name = "created_at", nullable = false)
    public Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    public Instant updatedAt;

    @Column(name = "activated_at")
    public Instant activatedAt;

    @Column(name = "canceled_at")
    public Instant canceledAt;

    @Column(name = "canceled_by")
    public String canceledBy;

    @Column(name = "cancel_reason")
    public String cancelReason;

    /** A downgrade applied at the first charge of {@code scheduledAmount} billed after {@code scheduledAt}. */
    @Column(name = "scheduled_offer")
    public String scheduledOffer;

    @Column(name = "scheduled_amount")
    public Long scheduledAmount;

    @Column(name = "scheduled_at")
    public Instant scheduledAt;

    /** The subscription an upgrade replaces this one with. */
    @Column(name = "replaced_by")
    public UUID replacedBy;

    public boolean live() {
        return status != Status.CANCELED;
    }

    public void clearScheduledChange() {
        scheduledOffer = null;
        scheduledAmount = null;
        scheduledAt = null;
    }

    /** Authorized on the card but no charge approved yet: access only until {@code paidUntil}, without grace. */
    public boolean provisional() {
        return activatedAt == null;
    }

    /** Ends the access of a provisional subscription at {@code now}. */
    public void endProvisionalAccess(Instant now) {
        if (provisional() && paidUntil != null && paidUntil.isAfter(now)) {
            paidUntil = now;
        }
    }

    private static final List<Status> LIVE_STATUSES = List.of(Status.PENDING, Status.ACTIVE, Status.PAST_DUE);

    /** While an upgrade is authorized the replaced subscription is also live; the newest comes first. */
    private static final String LIVE = "organizationId = ?1 and product = ?2 and status in ?3 order by createdAt desc";

    public static Uni<ProductSubscription> findLive(Long organizationId, String product) {
        return find(LIVE, organizationId, product, LIVE_STATUSES).firstResult();
    }

    /** The live subscription, row-locked against charge processing. Needs a transaction. */
    public static Uni<ProductSubscription> lockLive(Long organizationId, String product) {
        return find(LIVE, organizationId, product, LIVE_STATUSES).withLock(LockModeType.PESSIMISTIC_WRITE)
                .firstResult();
    }

    public static Uni<ProductSubscription> findLatest(Long organizationId, String product) {
        return find("organizationId = ?1 and product = ?2 order by createdAt desc", organizationId, product)
                .firstResult();
    }

    /**
     * The subscription giving access at {@code now}, preferring ACTIVE, then the latest paid period. An ACTIVE one
     * whose renewal was never reported stops giving access {@link #ACTIVE_GRACE} after its paid period; a provisional
     * one at its paid period.
     */
    public static Uni<ProductSubscription> findGranting(Long organizationId, String product, Instant now) {
        return find("organizationId = ?1 and product = ?2 and paidUntil > ?3", organizationId, product,
                now.minus(ACTIVE_GRACE)).<ProductSubscription>list().map(rows -> granting(rows, now));
    }

    /** The one of {@code rows} giving access at {@code now}, by the rule of {@link #findGranting}; else null. */
    public static ProductSubscription granting(List<ProductSubscription> rows, Instant now) {
        return rows.stream().filter(s -> s.paidUntil != null && (s.status == Status.ACTIVE && !s.provisional()
                        ? s.paidUntil.isAfter(now.minus(ACTIVE_GRACE))
                        : s.status != Status.PENDING && s.paidUntil.isAfter(now)))
                .min(Comparator.<ProductSubscription>comparingInt(s -> s.status == Status.ACTIVE ? 0 : 1)
                        .thenComparing(s -> s.paidUntil, Comparator.reverseOrder()))
                .orElse(null);
    }

    public static Uni<List<ProductSubscription>> ofProduct(String product) {
        return find("product = ?1 order by createdAt desc", product).list();
    }

    public static Uni<Boolean> hasLiveOrPaid(Long organizationId, String product) {
        return count("organizationId = ?1 and product = ?2 and (activatedAt is not null or status in ?3)",
                organizationId, product, List.of(Status.PENDING, Status.ACTIVE, Status.PAST_DUE))
                .map(n -> n > 0);
    }

    public static Uni<ProductSubscription> lockByExternalId(String provider, String externalId) {
        return find("provider = ?1 and externalId = ?2", provider, externalId)
                .withLock(LockModeType.PESSIMISTIC_WRITE).firstResult();
    }

    /**
     * Live subscriptions past their introductory charges whose provider amount is still the introductory one, without
     * a scheduled change.
     */
    public static Uni<List<ProductSubscription>> findIntroEnded(String provider) {
        return find("introChargesLeft = 0 and currentAmount <> listAmount and status in ?1"
                + " and externalId is not null and provider = ?2 and scheduledOffer is null",
                List.of(Status.ACTIVE, Status.PAST_DUE), provider).list();
    }

    public static Uni<ProductSubscription> byId(UUID id) {
        return findById(id);
    }

    public static Uni<ProductSubscription> lockById(UUID id) {
        return findById(id, LockModeType.PESSIMISTIC_WRITE);
    }

    public static Uni<List<ProductSubscription>> findLegacyPendingBefore(Instant cutoff) {
        return find("status = ?1 and createdAt < ?2 and externalId is not null", Status.PENDING, cutoff).list();
    }
}
