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
import org.hibernate.annotations.ColumnTransformer;

/** A discount code: {@code introPrice} for {@code introMonths} charges, then the offer's price. */
@Entity
@Table(name = "promo_code", schema = "miot_core")
public class PromoCode extends PanacheEntityBase {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    public Long id;

    @Column(nullable = false)
    public String code;

    @Column(nullable = false)
    public String product;

    /** JSON array of offer codes. */
    @ColumnTransformer(read = "offers::text", write = "cast(cast(? AS text) AS jsonb)")
    @Column(nullable = false, columnDefinition = "jsonb")
    public String offers;

    @Column(name = "intro_price", nullable = false)
    public long introPrice;

    @Column(name = "intro_months", nullable = false)
    public int introMonths;

    @Column(name = "max_redemptions")
    public Integer maxRedemptions;

    @Column(nullable = false)
    public int redemptions;

    @Column(name = "valid_from")
    public Instant validFrom;

    @Column(name = "valid_until")
    public Instant validUntil;

    @Column(nullable = false)
    public boolean active;

    @Column(name = "created_by")
    public String createdBy;

    @Column(name = "created_at", nullable = false)
    public Instant createdAt;

    public static Uni<PromoCode> findByCode(String code) {
        return find("code", code).firstResult();
    }

    public static Uni<List<PromoCode>> ofProduct(String product) {
        return find("product = ?1 order by createdAt desc", product).list();
    }

    /**
     * Takes one redemption when the code is active, in its validity window and not used up. Row-locked by the
     * update, so two callers cannot take the last one. Needs a transaction; true when taken.
     */
    public static Uni<Boolean> redeem(Long id, Instant now) {
        return Panache.getSession().flatMap(session -> session.createNativeQuery(
                        "UPDATE miot_core.promo_code SET redemptions = redemptions + 1 WHERE id = ?1 AND active"
                                + " AND (valid_from IS NULL OR valid_from <= ?2)"
                                + " AND (valid_until IS NULL OR valid_until > ?2)"
                                + " AND (max_redemptions IS NULL OR redemptions < max_redemptions)")
                .setParameter(1, id)
                .setParameter(2, now)
                .executeUpdate()).map(n -> n == 1);
    }

    /** Gives back a redemption of a checkout that was replaced before it was paid. Needs a transaction. */
    public static Uni<Integer> release(Long id) {
        return Panache.getSession().flatMap(session -> session.createNativeQuery(
                        "UPDATE miot_core.promo_code SET redemptions = redemptions - 1 WHERE id = ?1 AND redemptions > 0")
                .setParameter(1, id)
                .executeUpdate());
    }
}
