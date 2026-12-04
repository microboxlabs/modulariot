package com.microboxlabs.miot.core.billing;

import com.microboxlabs.miot.core.product.ProductSubscription;
import io.quarkus.hibernate.reactive.panache.PanacheEntityBase;
import io.smallrye.mutiny.Uni;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** An organization used a code: a checkout ({@code subscriptionId}) or a COURTESY plan. One per coupon. */
@Entity
@Table(name = "promotion_redemption", schema = "miot_core")
public class PromotionRedemption extends PanacheEntityBase {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    public Long id;

    @Column(name = "promotion_code_id", nullable = false)
    public Long promotionCodeId;

    @Column(name = "coupon_id", nullable = false)
    public Long couponId;

    @Column(name = "organization_id", nullable = false)
    public Long organizationId;

    @Column(name = "subscription_id")
    public UUID subscriptionId;

    public String offer;

    @Column(name = "plan_valid_until")
    public Instant planValidUntil;

    @Column(name = "redeemed_by")
    public String redeemedBy;

    @Column(name = "redeemed_at", nullable = false)
    public Instant redeemedAt;

    /**
     * Whether the organization redeemed the coupon. A redemption held by an open checkout does not count: checkout
     * cancels that checkout and gives the redemption back before taking it again.
     */
    public static Uni<Boolean> exists(Long organizationId, Long couponId) {
        return count("organizationId = ?1 and couponId = ?2 and (subscriptionId is null or subscriptionId not in"
                + " (select s.id from ProductSubscription s where s.status = ?3))", organizationId, couponId,
                ProductSubscription.Status.PENDING).map(n -> n > 0);
    }

    /** Deletes the redemption a subscription holds; answers how many. Needs a transaction. */
    static Uni<Integer> deleteOfSubscription(UUID subscriptionId) {
        return delete("subscriptionId", subscriptionId).map(Long::intValue);
    }
}
