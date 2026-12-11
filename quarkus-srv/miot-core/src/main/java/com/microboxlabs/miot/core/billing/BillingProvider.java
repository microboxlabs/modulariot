package com.microboxlabs.miot.core.billing;

import io.smallrye.mutiny.Uni;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;

/**
 * A payment provider that charges recurring subscriptions. Every read goes to the provider's API; notices only say
 * which resource to read. Calls fail with {@link BillingProviderException}.
 */
public interface BillingProvider {

    /** The provider's name as stored in {@code provider} columns. */
    String name();

    /** False when credentials are missing: checkout answers {@code billing_unavailable}. */
    boolean configured();

    enum NoticeKind { SUBSCRIPTION, CHARGE, PAYMENT }

    /**
     * A recurring charge to create on a card; {@code reference} is our subscription id and {@code cardToken} the
     * provider's one-use token for the card.
     */
    record NewSubscription(String reference, String reason, String payerEmail, long amount, String currency,
            int frequencyMonths, String cardToken, String idempotencyKey) {
    }

    record CreatedSubscription(String externalId, String rawStatus) {
    }

    enum SubscriptionState { PENDING, AUTHORIZED, PAUSED, CANCELED, UNKNOWN }

    record RemoteSubscription(String externalId, SubscriptionState state, String rawStatus, String reference,
            BigDecimal amount, String currency) {
    }

    enum ChargeState { APPROVED, REJECTED, PENDING }

    record RemoteCharge(String externalId, String subscriptionExternalId, ChargeState state, String rawStatus,
            String paymentId, BigDecimal amount, String currency, Instant chargedAt) {
    }

    /** {@code subscriptionExternalId} is null when the payment is not a subscription charge. */
    record RemotePayment(String paymentId, String subscriptionExternalId) {
    }

    /** A verified notice. Null from {@link #verify} means a topic this service ignores. */
    record Notice(NoticeKind kind, String resourceId) {
    }

    /**
     * Creates the subscription authorized on the card; the provider charges the first period soon after. A refused
     * card fails with a rejected {@link BillingProviderException}.
     */
    Uni<CreatedSubscription> create(NewSubscription request);

    Uni<RemoteSubscription> subscription(String externalId);

    /** The authorized subscription found for {@code reference}, or null. */
    Uni<RemoteSubscription> findByReference(String reference, String payerEmail);

    /** Whether the canceled subscription has no approved or unsettled charges. */
    Uni<Boolean> canReleaseRedemption(String externalId);

    Uni<RemoteCharge> charge(String externalId);

    /** Every charge of the subscription, in any state. */
    Uni<List<RemoteCharge>> charges(String subscriptionExternalId);

    Uni<RemotePayment> payment(String paymentId);

    Uni<Void> changeAmount(String externalId, long amount, String currency);

    Uni<Void> cancel(String externalId);

    /**
     * Checks the notice's signature and says which resource it names. {@code query} and {@code headers} are
     * single-valued; header names are lower case.
     *
     * @throws NoticeRejectedException when the signature is missing or wrong
     */
    Notice verify(Map<String, String> headers, Map<String, String> query, String body);
}
