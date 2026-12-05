package com.microboxlabs.miot.core.billing;

import io.quarkus.hibernate.reactive.panache.PanacheEntityBase;
import io.smallrye.mutiny.Uni;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/** One charge of a subscription. APPROVED and MISMATCHED never change again. */
@Entity
@Table(name = "billing_charge", schema = "miot_core")
public class BillingCharge extends PanacheEntityBase {

    public enum Status { PENDING, APPROVED, REJECTED, MISMATCHED }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    public Long id;

    @Column(name = "subscription_id", nullable = false)
    public UUID subscriptionId;

    @Column(nullable = false)
    public String provider;

    @Column(name = "external_id", nullable = false)
    public String externalId;

    @Column(name = "payment_id")
    public String paymentId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    public Status status;

    public BigDecimal amount;

    public String currency;

    @Column(name = "charged_at")
    public Instant chargedAt;

    @Column(nullable = false)
    public boolean intro;

    @Column(name = "created_at", nullable = false)
    public Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    public Instant updatedAt;

    public boolean settled() {
        return status == Status.APPROVED || status == Status.MISMATCHED;
    }

    public static Uni<BillingCharge> find(String provider, String externalId) {
        return find("provider = ?1 and externalId = ?2", provider, externalId).firstResult();
    }

    /** The subscription's latest approved charge, or null. */
    static Uni<BillingCharge> lastApproved(UUID subscriptionId) {
        return find("subscriptionId = ?1 and status = ?2 order by coalesce(chargedAt, createdAt) desc, id desc",
                subscriptionId, Status.APPROVED).firstResult();
    }
}
