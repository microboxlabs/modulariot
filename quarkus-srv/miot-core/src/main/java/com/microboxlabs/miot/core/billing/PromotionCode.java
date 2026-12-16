package com.microboxlabs.miot.core.billing;

import com.microboxlabs.miot.core.model.PgConstraints;
import com.microboxlabs.miot.core.product.ProductRefused;
import io.quarkus.hibernate.reactive.panache.Panache;
import io.quarkus.hibernate.reactive.panache.PanacheEntityBase;
import io.smallrye.mutiny.Uni;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.LockModeType;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.List;

/** A code a customer types to redeem a coupon. It may be limited to one organization or one e-mail. */
@Entity
@Table(name = "promotion_code", schema = "miot_core")
public class PromotionCode extends PanacheEntityBase {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    public Long id;

    @Column(name = "coupon_id", nullable = false)
    public Long couponId;

    @Column(nullable = false)
    public String code;

    @Column(name = "max_redemptions")
    public Integer maxRedemptions;

    @Column(nullable = false)
    public int redemptions;

    @Column(name = "organization_id")
    public Long organizationId;

    public String email;

    @Column(name = "expires_at")
    public Instant expiresAt;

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

    public static Uni<PromotionCode> findByCode(String code) {
        return find("code", code).firstResult();
    }

    static Uni<PromotionCode> lockByCode(String code) {
        return find("code", code).withLock(LockModeType.PESSIMISTIC_WRITE).firstResult();
    }

    boolean matchesEmail(String actor) {
        return email == null || (actor != null && email.equalsIgnoreCase(actor.trim()));
    }

    static boolean duplicateCode(Throwable failure) {
        return PgConstraints.isUniqueViolation(failure, "ux_promotion_code_code");
    }

    static ProductRefused codeExists() {
        return ProductRefused.conflict("promo_code_exists", "The code already exists");
    }

    public static Uni<List<PromotionCode>> ofCoupons(List<Long> couponIds) {
        return find("couponId in ?1 order by createdAt desc, id desc", couponIds).list();
    }

    /** Takes one redemption when the code is active, not expired and not used up. Needs a transaction. */
    static Uni<Boolean> take(Long id, Instant now) {
        return Panache.getSession().flatMap(session -> session.createNativeQuery(
                        "UPDATE miot_core.promotion_code SET redemptions = redemptions + 1 WHERE id = ?1 AND active"
                                + " AND (expires_at IS NULL OR expires_at > ?2)"
                                + " AND (max_redemptions IS NULL OR redemptions < max_redemptions)")
                .setParameter(1, id)
                .setParameter(2, now)
                .executeUpdate()).map(n -> n == 1);
    }

    /** Gives back a redemption. Needs a transaction. */
    static Uni<Integer> release(Long id) {
        return Panache.getSession().flatMap(session -> session.createNativeQuery(
                        "UPDATE miot_core.promotion_code SET redemptions = redemptions - 1"
                                + " WHERE id = ?1 AND redemptions > 0")
                .setParameter(1, id)
                .executeUpdate());
    }
}
