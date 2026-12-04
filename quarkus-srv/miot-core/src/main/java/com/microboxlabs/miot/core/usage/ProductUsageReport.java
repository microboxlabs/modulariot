package com.microboxlabs.miot.core.usage;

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
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.hibernate.annotations.ColumnTransformer;

/** One product's usage counters from one user and installation on one day. {@code counters} is a JSON object. */
@Entity
@Table(name = "product_usage_report", schema = "miot_core")
public class ProductUsageReport extends PanacheEntityBase {

    private static final String COLUMNS = "id, organization_id, user_id, product, installation, app_version,"
            + " platform, reported_at, report_day, counters::text AS counters, received_at";

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    public Long id;

    @Column(name = "organization_id", nullable = false)
    public Long organizationId;

    @Column(name = "user_id", nullable = false)
    public UUID userId;

    @Column(nullable = false)
    public String product;

    @Column(nullable = false)
    public String installation;

    @Column(name = "app_version", nullable = false)
    public String appVersion;

    @Column(nullable = false)
    public String platform;

    @Column(name = "reported_at", nullable = false)
    public Instant reportedAt;

    @Column(name = "report_day", nullable = false)
    public LocalDate reportDay;

    @ColumnTransformer(write = "?::jsonb")
    @Column(nullable = false, columnDefinition = "jsonb")
    public String counters = "{}";

    @Column(name = "received_at", nullable = false)
    public Instant receivedAt;

    /** Stores the report, or replaces the stored one of the same user, installation and day. Needs a transaction. */
    public Uni<Integer> upsert() {
        return Panache.getSession().flatMap(session -> session.createNativeQuery(
                        "INSERT INTO miot_core.product_usage_report (organization_id, user_id, product, installation,"
                                + " app_version, platform, reported_at, report_day, counters, received_at)"
                                + " VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, cast(cast(?9 AS text) AS jsonb), now())"
                                + " ON CONFLICT (product, user_id, installation, report_day) DO UPDATE SET"
                                + " organization_id = excluded.organization_id, app_version = excluded.app_version,"
                                + " platform = excluded.platform, reported_at = excluded.reported_at,"
                                + " counters = excluded.counters, received_at = excluded.received_at")
                .setParameter(1, organizationId)
                .setParameter(2, userId)
                .setParameter(3, product)
                .setParameter(4, installation)
                .setParameter(5, appVersion)
                .setParameter(6, platform)
                .setParameter(7, reportedAt)
                .setParameter(8, reportDay)
                .setParameter(9, counters)
                .executeUpdate());
    }

    /** The latest report of each user and installation of one organization with a report day in {@code [from, to]}. */
    public static Uni<List<ProductUsageReport>> latestOf(String product, Long organizationId, LocalDate from,
            LocalDate to) {
        return Panache.getSession().flatMap(session -> session.createNativeQuery(
                        "SELECT DISTINCT ON (user_id, installation) " + COLUMNS
                                + " FROM miot_core.product_usage_report"
                                + " WHERE product = ?1 AND organization_id = ?2 AND report_day BETWEEN ?3 AND ?4"
                                + " ORDER BY user_id, installation, report_day DESC",
                        ProductUsageReport.class)
                .setParameter(1, product)
                .setParameter(2, organizationId)
                .setParameter(3, from)
                .setParameter(4, to)
                .getResultList());
    }

    /** The latest report of each organization, user and installation with a report day in {@code [from, to]}. */
    public static Uni<List<ProductUsageReport>> latest(String product, LocalDate from, LocalDate to) {
        return Panache.getSession().flatMap(session -> session.createNativeQuery(
                        "SELECT DISTINCT ON (organization_id, user_id, installation) " + COLUMNS
                                + " FROM miot_core.product_usage_report"
                                + " WHERE product = ?1 AND report_day BETWEEN ?2 AND ?3"
                                + " ORDER BY organization_id, user_id, installation, report_day DESC",
                        ProductUsageReport.class)
                .setParameter(1, product)
                .setParameter(2, from)
                .setParameter(3, to)
                .getResultList());
    }
}
