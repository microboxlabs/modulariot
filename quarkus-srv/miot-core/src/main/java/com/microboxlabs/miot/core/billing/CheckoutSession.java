package com.microboxlabs.miot.core.billing;

import com.microboxlabs.miot.core.product.ProductSubscription.Period;
import io.quarkus.hibernate.reactive.panache.PanacheEntityBase;
import io.smallrye.mutiny.Uni;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.LockModeType;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** A card checkout opened by an organization owner. {@code tokenHash} is the SHA-256 of the public id. */
@Entity
@Table(name = "checkout_session", schema = "miot_core")
public class CheckoutSession extends PanacheEntityBase {

    public enum Status { OPEN, PAID }

    @Id
    public UUID id;

    @Column(name = "token_hash", nullable = false)
    public String tokenHash;

    @Column(name = "organization_id", nullable = false)
    public Long organizationId;

    @Column(nullable = false)
    public String product;

    @Column(nullable = false)
    public String offer;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    public Period period;

    @Column(name = "promo_code")
    public String promoCode;

    @Column(nullable = false)
    public String currency;

    @Column(name = "list_amount", nullable = false)
    public long listAmount;

    @Column(name = "first_amount", nullable = false)
    public long firstAmount;

    @Column(name = "intro_months")
    public Integer introMonths;

    @Column(name = "payer_email", nullable = false)
    public String payerEmail;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    public Status status;

    @Column(nullable = false)
    public int attempts;

    @Column(name = "subscription_id", nullable = false)
    public UUID subscriptionId;

    @Column(name = "outcome_unknown", nullable = false)
    public boolean outcomeUnknown;

    @Column(nullable = false)
    public int rejections;

    @Column(name = "created_by", nullable = false)
    public String createdBy;

    @Column(name = "created_at", nullable = false)
    public Instant createdAt;

    @Column(name = "expires_at", nullable = false)
    public Instant expiresAt;

    @Column(name = "paid_at")
    public Instant paidAt;

    /** The live subscription an upgrade replaces; null for a first purchase. */
    @Column(name = "replaces_subscription_id")
    public UUID replacesSubscriptionId;

    /** Unused part of the replaced subscription's last charge, taken off the first amount. */
    public Long credit;

    static Uni<CheckoutSession> findByHash(String tokenHash) {
        return find("tokenHash", tokenHash).firstResult();
    }

    static Uni<CheckoutSession> lockByHash(String tokenHash) {
        return find("tokenHash", tokenHash).withLock(LockModeType.PESSIMISTIC_WRITE).firstResult();
    }

    static Uni<CheckoutSession> lockBySubscriptionId(UUID subscriptionId) {
        return find("subscriptionId", subscriptionId).withLock(LockModeType.PESSIMISTIC_WRITE).firstResult();
    }

    static Uni<CheckoutSession> findBySubscriptionId(UUID subscriptionId) {
        return find("subscriptionId", subscriptionId).firstResult();
    }

    /** The provider's idempotency key changes after a confirmed failure to authorize. */
    String idempotencyKey() {
        return rejections == 0 ? subscriptionId.toString() : subscriptionId + "-" + rejections;
    }

    static Uni<Long> deleteOpen(Long organizationId, String product) {
        return delete("organizationId = ?1 and product = ?2 and status = ?3", organizationId, product, Status.OPEN);
    }
}
