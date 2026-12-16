package com.microboxlabs.miot.core.billing;

import io.quarkus.hibernate.reactive.panache.Panache;
import io.quarkus.hibernate.reactive.panache.PanacheEntityBase;
import io.smallrye.mutiny.Uni;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.LockModeType;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.List;
import org.hibernate.annotations.ColumnTransformer;

/**
 * A discount rule of a product. {@code value}: INTRO_PRICE the amount charged, PERCENT_OFF the percent taken off,
 * AMOUNT_OFF the amount taken off, COURTESY none. {@code months}: the discounted charges, or the months of plan a
 * COURTESY coupon grants.
 */
@Entity
@Table(name = "coupon", schema = "miot_core")
public class Coupon extends PanacheEntityBase {

    public enum Type { INTRO_PRICE, PERCENT_OFF, AMOUNT_OFF, COURTESY }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    public Long id;

    @Column(nullable = false)
    public String product;

    @Column(nullable = false)
    public String name;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    public Type type;

    public Long value;

    public String currency;

    @Column(nullable = false)
    public int months;

    /** JSON array of offer codes. */
    @ColumnTransformer(read = "offers::text", write = "cast(cast(? AS text) AS jsonb)")
    @Column(nullable = false, columnDefinition = "jsonb")
    public String offers;

    @Column(name = "valid_from")
    public Instant validFrom;

    @Column(name = "valid_until")
    public Instant validUntil;

    @Column(name = "max_redemptions")
    public Integer maxRedemptions;

    @Column(nullable = false)
    public int redemptions;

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

    public static Uni<List<Coupon>> ofProduct(String product) {
        return find("product = ?1 order by createdAt desc, id desc", product).list();
    }

    public static Uni<Coupon> ofProduct(String product, Long id) {
        return find("product = ?1 and id = ?2", product, id).firstResult();
    }

    static Uni<Coupon> lockOfProduct(String product, Long id) {
        return find("product = ?1 and id = ?2", product, id).withLock(LockModeType.PESSIMISTIC_WRITE).firstResult();
    }

    /** Takes one redemption when the coupon is active, in its window and not used up. Needs a transaction. */
    static Uni<Boolean> take(Long id, Instant now) {
        return Panache.getSession().flatMap(session -> session.createNativeQuery(
                        "UPDATE miot_core.coupon SET redemptions = redemptions + 1 WHERE id = ?1 AND active"
                                + " AND (valid_from IS NULL OR valid_from <= ?2)"
                                + " AND (valid_until IS NULL OR valid_until > ?2)"
                                + " AND (max_redemptions IS NULL OR redemptions < max_redemptions)")
                .setParameter(1, id)
                .setParameter(2, now)
                .executeUpdate()).map(n -> n == 1);
    }

    /** Gives back a redemption. Needs a transaction. */
    static Uni<Integer> release(Long id) {
        return Panache.getSession().flatMap(session -> session.createNativeQuery(
                        "UPDATE miot_core.coupon SET redemptions = redemptions - 1 WHERE id = ?1 AND redemptions > 0")
                .setParameter(1, id)
                .executeUpdate());
    }
}
