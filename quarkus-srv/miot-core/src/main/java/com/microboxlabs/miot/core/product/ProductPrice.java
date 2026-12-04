package com.microboxlabs.miot.core.product;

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
import java.time.Instant;
import java.util.List;
import org.hibernate.annotations.ColumnTransformer;

/** An offer's price in one currency and period. A changed amount is a new row; the old one becomes inactive. */
@Entity
@Table(name = "product_price", schema = "miot_core")
public class ProductPrice extends PanacheEntityBase {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    public Long id;

    @Column(nullable = false)
    public String product;

    @Column(nullable = false)
    public String offer;

    @Column(nullable = false)
    public String currency;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    public ProductSubscription.Period period;

    @Column(nullable = false)
    public long amount;

    /** JSON array of provider names, upper case. */
    @ColumnTransformer(read = "providers::text", write = "cast(cast(? AS text) AS jsonb)")
    @Column(nullable = false, columnDefinition = "jsonb")
    public String providers;

    @Column(nullable = false)
    public boolean active;

    @Column(name = "created_by")
    public String createdBy;

    @Column(name = "created_at", nullable = false)
    public Instant createdAt;

    @Column(name = "updated_by")
    public String updatedBy;

    @Column(name = "updated_at", nullable = false)
    public Instant updatedAt;

    public static Uni<List<ProductPrice>> activeOfProduct(String product) {
        return find("product = ?1 and active = true", product).list();
    }

    public static Uni<List<ProductPrice>> ofOffer(String product, String offer) {
        return find("product = ?1 and offer = ?2 order by active desc, currency, period, createdAt desc", product,
                offer).list();
    }

    public static Uni<ProductPrice> findActive(String product, String offer, String currency,
            ProductSubscription.Period period) {
        return find("product = ?1 and offer = ?2 and currency = ?3 and period = ?4 and active = true", product, offer,
                currency, period).firstResult();
    }
}
