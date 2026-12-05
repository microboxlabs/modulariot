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
import java.time.Instant;
import java.util.List;
import org.hibernate.annotations.ColumnTransformer;

/** A product the platform sells. An ARCHIVED product is not sold; its plans and subscriptions stay. */
@Entity
@Table(name = "product", schema = "miot_core")
public class Product extends PanacheEntityBase {

    public enum Status { ACTIVE, ARCHIVED }

    @Id
    public String code;

    @Column(nullable = false)
    public String name;

    public String description;

    /** JSON array of {@link ProductDefinitions.LimitDefinition}. */
    @ColumnTransformer(read = "limit_definitions::text", write = "cast(cast(? AS text) AS jsonb)")
    @Column(name = "limit_definitions", nullable = false, columnDefinition = "jsonb")
    public String limitDefinitions = "[]";

    /** JSON array of {@link ProductDefinitions.FeatureDefinition}. */
    @ColumnTransformer(read = "feature_definitions::text", write = "cast(cast(? AS text) AS jsonb)")
    @Column(name = "feature_definitions", nullable = false, columnDefinition = "jsonb")
    public String featureDefinitions = "[]";

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    public Status status;

    @Column(name = "created_by")
    public String createdBy;

    @Column(name = "created_at", nullable = false)
    public Instant createdAt;

    @Column(name = "updated_by")
    public String updatedBy;

    @Column(name = "updated_at", nullable = false)
    public Instant updatedAt;

    public static Uni<Product> byCode(String code) {
        return findById(code);
    }

    static Uni<Product> lockByCode(String code) {
        return findById(code, LockModeType.PESSIMISTIC_WRITE);
    }

    static Uni<Product> readLockByCode(String code) {
        return findById(code, LockModeType.PESSIMISTIC_READ);
    }

    public static Uni<List<Product>> listOrdered() {
        return find("order by code").list();
    }
}
