package com.microboxlabs.miot.core.product;

import io.quarkus.hibernate.reactive.panache.PanacheEntityBase;
import io.smallrye.mutiny.Uni;
import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import java.io.Serializable;
import java.time.Instant;
import java.util.List;
import java.util.Objects;
import org.hibernate.annotations.ColumnTransformer;

/** One offer of a product. {@code limits} and {@code features} are JSON objects with known keys. */
@Entity
@Table(name = "product_offer", schema = "miot_core")
public class ProductOffer extends PanacheEntityBase {

    @EmbeddedId
    public Key id;

    @Column(nullable = false)
    public String name;

    public String description;

    @Column(nullable = false)
    public String currency = "CLP";

    @Column(name = "monthly_price")
    public Long monthlyPrice;

    @Column(name = "annual_price")
    public Long annualPrice;

    @ColumnTransformer(read = "limits::text", write = "cast(cast(? AS text) AS jsonb)")
    @Column(nullable = false, columnDefinition = "jsonb")
    public String limits;

    @ColumnTransformer(read = "features::text", write = "cast(cast(? AS text) AS jsonb)")
    @Column(nullable = false, columnDefinition = "jsonb")
    public String features;

    @Column(name = "sort_order", nullable = false)
    public int sortOrder;

    @Column(nullable = false)
    public boolean visible;

    @Column(nullable = false)
    public boolean purchasable;

    @Column(nullable = false)
    public boolean archived;

    @Column(name = "updated_by")
    public String updatedBy;

    @Column(name = "updated_at", nullable = false)
    public Instant updatedAt;

    public String code() {
        return id.code;
    }

    public String product() {
        return id.product;
    }

    public static Uni<ProductOffer> byCode(String product, String code) {
        return findById(new Key(product, code));
    }

    public static Uni<List<ProductOffer>> ofProduct(String product) {
        return find("id.product = ?1 order by sortOrder, id.code", product).list();
    }

    public static Uni<Long> countOfProduct(String product) {
        return count("id.product", product);
    }

    @Embeddable
    public static class Key implements Serializable {

        public String product;

        public String code;

        public Key() {
        }

        public Key(String product, String code) {
            this.product = product;
            this.code = code;
        }

        @Override
        public boolean equals(Object o) {
            return o instanceof Key that && Objects.equals(product, that.product) && Objects.equals(code, that.code);
        }

        @Override
        public int hashCode() {
            return Objects.hash(product, code);
        }
    }
}
