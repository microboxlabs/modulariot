package com.microboxlabs.miot.core.product;

import io.quarkus.hibernate.reactive.panache.PanacheEntityBase;
import io.smallrye.mutiny.Uni;
import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import java.io.Serializable;
import java.time.Instant;
import java.util.Objects;

/** A product's tier for a top-level organization. No row means {@link Tier#FREE}. */
@Entity
@Table(name = "organization_product_plan", schema = "miot_core")
public class ProductPlan extends PanacheEntityBase {

    public enum Tier { FREE, STANDARD, MAX, ENTERPRISE }

    public enum Source { DEFAULT, PROMO, MANUAL, PAYMENT }

    @EmbeddedId
    public Key id;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    public Tier tier;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    public Source source;

    @Column(name = "valid_until")
    public Instant validUntil;

    @Column(name = "updated_by")
    public String updatedBy;

    @Column(name = "updated_at", nullable = false)
    public Instant updatedAt;

    public static Uni<ProductPlan> find(Long organizationId, String product) {
        return findById(new Key(organizationId, product));
    }

    @Embeddable
    public static class Key implements Serializable {

        @Column(name = "organization_id")
        public Long organizationId;

        public String product;

        public Key() {
        }

        public Key(Long organizationId, String product) {
            this.organizationId = organizationId;
            this.product = product;
        }

        @Override
        public boolean equals(Object o) {
            return o instanceof Key that && Objects.equals(organizationId, that.organizationId)
                    && Objects.equals(product, that.product);
        }

        @Override
        public int hashCode() {
            return Objects.hash(organizationId, product);
        }
    }
}
