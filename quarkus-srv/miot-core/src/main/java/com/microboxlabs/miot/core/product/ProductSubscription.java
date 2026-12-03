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

    @Column(name = "checkout_url")
    public String checkoutUrl;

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

    @Column(name = "promo_code_id")
    public Long promoCodeId;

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

    public static Uni<ProductSubscription> findLive(Long organizationId, String product) {
        return find("organizationId = ?1 and product = ?2 and status in ?3", organizationId, product,
                List.of(Status.PENDING, Status.ACTIVE, Status.PAST_DUE)).firstResult();
    }

    /** The live subscription, row-locked against charge processing. Needs a transaction. */
    public static Uni<ProductSubscription> lockLive(Long organizationId, String product) {
        return find("organizationId = ?1 and product = ?2 and status in ?3", organizationId, product,
                List.of(Status.PENDING, Status.ACTIVE, Status.PAST_DUE)).withLock(LockModeType.PESSIMISTIC_WRITE)
                .firstResult();
    }

    public static Uni<ProductSubscription> findLatest(Long organizationId, String product) {
        return find("organizationId = ?1 and product = ?2 order by createdAt desc", organizationId, product)
                .firstResult();
    }

    /**
     * The subscription giving access at {@code now}, preferring ACTIVE, then the latest paid period. An ACTIVE one
     * whose renewal was never reported stops giving access {@link #ACTIVE_GRACE} after its paid period.
     */
    public static Uni<ProductSubscription> findGranting(Long organizationId, String product, Instant now) {
        return find("organizationId = ?1 and product = ?2 and ((status = ?3 and paidUntil > ?6)"
                        + " or (status in ?4 and paidUntil > ?5))"
                        + " order by case when status = ?3 then 0 else 1 end, paidUntil desc", organizationId,
                product, Status.ACTIVE, List.of(Status.PAST_DUE, Status.CANCELED), now, now.minus(ACTIVE_GRACE))
                .firstResult();
    }

    public static Uni<List<ProductSubscription>> findPendingBefore(Instant cutoff) {
        return find("status = ?1 and createdAt < ?2", Status.PENDING, cutoff).list();
    }

    public static Uni<Boolean> everActivated(Long organizationId, String product) {
        return count("organizationId = ?1 and product = ?2 and activatedAt is not null", organizationId, product)
                .map(n -> n > 0);
    }

    /** Whether the organization already paid a subscription with the promo code. */
    public static Uni<Boolean> usedPromo(Long organizationId, Long promoCodeId) {
        return count("organizationId = ?1 and promoCodeId = ?2 and activatedAt is not null", organizationId,
                promoCodeId).map(n -> n > 0);
    }

    public static Uni<ProductSubscription> lockByExternalId(String provider, String externalId) {
        return find("provider = ?1 and externalId = ?2", provider, externalId)
                .withLock(LockModeType.PESSIMISTIC_WRITE).firstResult();
    }

    /** Live subscriptions past their introductory charges whose provider amount is still the introductory one. */
    public static Uni<List<ProductSubscription>> findIntroEnded(String provider) {
        return find("introChargesLeft = 0 and currentAmount <> listAmount and status in ?1"
                + " and externalId is not null and provider = ?2", List.of(Status.ACTIVE, Status.PAST_DUE), provider)
                .list();
    }

    public static Uni<ProductSubscription> lockById(UUID id) {
        return findById(id, LockModeType.PESSIMISTIC_WRITE);
    }
}
