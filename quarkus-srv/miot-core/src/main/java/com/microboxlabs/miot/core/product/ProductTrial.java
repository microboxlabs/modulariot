package com.microboxlabs.miot.core.product;

import io.quarkus.hibernate.reactive.panache.PanacheEntityBase;
import io.smallrye.mutiny.Uni;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;
import java.io.Serializable;
import java.time.Instant;
import java.util.Objects;

/** The one free trial an organization gets of a product. */
@Entity
@Table(name = "product_trial", schema = "miot_core")
@IdClass(ProductTrial.Key.class)
public class ProductTrial extends PanacheEntityBase {

    @Id
    @Column(name = "organization_id")
    public Long organizationId;

    @Id
    public String product;

    @Column(nullable = false)
    public String offer;

    @Column(name = "started_at", nullable = false)
    public Instant startedAt;

    @Column(name = "ends_at", nullable = false)
    public Instant endsAt;

    @Column(name = "started_by")
    public String startedBy;

    public static Uni<ProductTrial> find(Long organizationId, String product) {
        return findById(new Key(organizationId, product));
    }

    public static class Key implements Serializable {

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
