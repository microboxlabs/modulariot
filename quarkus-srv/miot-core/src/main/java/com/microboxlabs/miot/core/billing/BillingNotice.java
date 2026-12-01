package com.microboxlabs.miot.core.billing;

import io.quarkus.hibernate.reactive.panache.Panache;
import io.quarkus.hibernate.reactive.panache.PanacheEntityBase;
import io.smallrye.mutiny.Uni;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.List;

/** A provider resource to read and apply. One row per resource; a repeated notice sets it PENDING again. */
@Entity
@Table(name = "billing_notice", schema = "miot_core")
public class BillingNotice extends PanacheEntityBase {

    public static final String PENDING = "PENDING";
    public static final String DONE = "DONE";
    public static final String FAILED = "FAILED";

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    public Long id;

    @Column(nullable = false)
    public String provider;

    @Column(nullable = false)
    public String kind;

    @Column(name = "resource_id", nullable = false)
    public String resourceId;

    @Column(nullable = false)
    public String status;

    @Column(nullable = false)
    public int attempts;

    @Column(name = "last_error")
    public String lastError;

    @Column(name = "received_at", nullable = false)
    public Instant receivedAt;

    @Column(name = "next_attempt_at", nullable = false)
    public Instant nextAttemptAt;

    @Column(name = "processed_at")
    public Instant processedAt;

    /** Records the notice, or sets the stored one PENDING again. Needs a transaction. */
    public static Uni<Integer> queue(String provider, String kind, String resourceId) {
        return Panache.getSession().flatMap(session -> session.createNativeQuery(
                        "INSERT INTO miot_core.billing_notice (provider, kind, resource_id) VALUES (?1, ?2, ?3)"
                                + " ON CONFLICT (provider, kind, resource_id) DO UPDATE SET status = 'PENDING',"
                                + " attempts = 0, last_error = NULL, received_at = now(), next_attempt_at = now()")
                .setParameter(1, provider)
                .setParameter(2, kind)
                .setParameter(3, resourceId)
                .executeUpdate());
    }

    public static Uni<List<BillingNotice>> due(Instant now, int limit) {
        return find("status = ?1 and nextAttemptAt <= ?2 order by nextAttemptAt, id", PENDING, now)
                .page(0, limit).list();
    }
}
