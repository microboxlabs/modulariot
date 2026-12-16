package com.microboxlabs.miot.core.billing;

/** A provider call that failed. */
public final class BillingProviderException extends RuntimeException {

    /** {@code CARD_DECLINED}: the provider took the request but did not authorize the card. */
    public enum Outcome { UNKNOWN, NO_AUTHORIZATION, REJECTED, CARD_DECLINED }

    private final Outcome outcome;

    public BillingProviderException(boolean rejected, String message) {
        this(rejected ? Outcome.REJECTED : Outcome.UNKNOWN, message);
    }

    public BillingProviderException(Outcome outcome, String message) {
        super(message);
        this.outcome = outcome;
    }

    public boolean rejected() {
        return outcome == Outcome.REJECTED || outcome == Outcome.CARD_DECLINED;
    }

    public boolean cardDeclined() {
        return outcome == Outcome.CARD_DECLINED;
    }

    public boolean authorizationAbsent() {
        return outcome != Outcome.UNKNOWN;
    }
}
