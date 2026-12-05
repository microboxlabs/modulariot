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

/** A provider resource or checkout to reconcile. A repeated notice sets it PENDING again. */
@Entity
@Table(name = "billing_notice", schema = "miot_core")
public class BillingNotice extends PanacheEntityBase {

    public static final String PENDING = "PENDING";
    public static final String DONE = "DONE";
    public static final String FAILED = "FAILED";
    static final String CHECKOUT = "CHECKOUT";
    /** The provider subscription of a subscription an upgrade replaced, still to cancel. */
    static final String REPLACED = "REPLACED";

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

    /** Grows on each delivery, so a worker only closes the delivery it read. */
    @Column(nullable = false)
    public int generation;

    /** Records the notice, or sets the stored one PENDING again. Needs a transaction. */
    public static Uni<Integer> queue(String provider, String kind, String resourceId) {
        return Panache.getSession().flatMap(session -> session.createNativeQuery(
                        "INSERT INTO miot_core.billing_notice (provider, kind, resource_id) VALUES (?1, ?2, ?3)"
                                + " ON CONFLICT (provider, kind, resource_id) DO UPDATE SET status = 'PENDING',"
                                + " attempts = 0, last_error = NULL, received_at = now(), next_attempt_at = now(),"
                                + " generation = billing_notice.generation + 1")
                .setParameter(1, provider)
                .setParameter(2, kind)
                .setParameter(3, resourceId)
                .executeUpdate());
    }

    /** Marks the delivery DONE unless a newer one arrived. Needs a transaction. */
    public static Uni<Integer> markDone(Long id, int generation, Instant now) {
        return Panache.getSession().flatMap(session -> session.createNativeQuery(
                        "UPDATE miot_core.billing_notice SET status = 'DONE', processed_at = ?3, last_error = NULL"
                                + " WHERE id = ?1 AND generation = ?2")
                .setParameter(1, id)
                .setParameter(2, generation)
                .setParameter(3, now)
                .executeUpdate());
    }

    /** Marks the pending notice for the resource DONE. Needs a transaction. */
    static Uni<Integer> markDone(String provider, String kind, String resourceId, Instant now) {
        return Panache.getSession().flatMap(session -> session.createNativeQuery(
                        "UPDATE miot_core.billing_notice SET status = 'DONE', processed_at = ?4, last_error = NULL"
                                + " WHERE provider = ?1 AND kind = ?2 AND resource_id = ?3 AND status = 'PENDING'")
                .setParameter(1, provider)
                .setParameter(2, kind)
                .setParameter(3, resourceId)
                .setParameter(4, now)
                .executeUpdate());
    }

    /** Records a failed attempt unless a newer delivery arrived. Needs a transaction. */
    public static Uni<Integer> retry(Long id, int generation, int attempts, String error, Instant next,
            boolean last) {
        return Panache.getSession().flatMap(session -> session.createNativeQuery(
                        "UPDATE miot_core.billing_notice SET attempts = ?3, last_error = ?4, next_attempt_at = ?5,"
                                + " status = CASE WHEN ?6 THEN 'FAILED' ELSE 'PENDING' END"
                                + " WHERE id = ?1 AND generation = ?2")
                .setParameter(1, id)
                .setParameter(2, generation)
                .setParameter(3, attempts)
                .setParameter(4, error)
                .setParameter(5, next)
                .setParameter(6, last)
                .executeUpdate());
    }

    public static Uni<List<BillingNotice>> due(Instant now, int limit) {
        return find("status = ?1 and nextAttemptAt <= ?2 order by nextAttemptAt, id", PENDING, now)
                .page(0, limit).list();
    }
}
