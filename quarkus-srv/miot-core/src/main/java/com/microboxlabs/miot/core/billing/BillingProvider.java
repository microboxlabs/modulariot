package com.microboxlabs.miot.core.billing;

import io.smallrye.mutiny.Uni;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.Map;

/**
 * A payment provider that charges recurring subscriptions. Every read goes to the provider's API; notices only say
 * which resource to read. Calls fail with {@link ProviderException}.
 */
public interface BillingProvider {

    /** The provider's name as stored in {@code provider} columns. */
    String name();

    /** False when credentials are missing: checkout answers {@code billing_unavailable}. */
    boolean configured();

    enum NoticeKind { SUBSCRIPTION, CHARGE, PAYMENT }

    /** A recurring charge to create; {@code reference} is our subscription id. */
    record NewSubscription(String reference, String reason, String payerEmail, long amount, String currency,
            int frequencyMonths, String idempotencyKey) {
    }

    record CreatedSubscription(String externalId, String checkoutUrl) {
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

    Uni<CreatedSubscription> create(NewSubscription request);

    Uni<RemoteSubscription> subscription(String externalId);

    Uni<RemoteCharge> charge(String externalId);

    Uni<RemotePayment> payment(String paymentId);

    Uni<Void> changeAmount(String externalId, long amount, String currency);

    Uni<Void> cancel(String externalId);

    /**
     * Checks the notice's signature and says which resource it names. {@code query} and {@code headers} are
     * single-valued; header names are lower case.
     *
     * @throws SecurityException when the signature is missing or wrong
     */
    Notice verify(Map<String, String> headers, Map<String, String> query, String body);

    /** A provider call that failed. {@code rejected} means the provider refused the request itself. */
    final class ProviderException extends RuntimeException {

        private final boolean rejected;

        public ProviderException(boolean rejected, String message) {
            super(message);
            this.rejected = rejected;
        }

        public boolean rejected() {
            return rejected;
        }
    }
}
