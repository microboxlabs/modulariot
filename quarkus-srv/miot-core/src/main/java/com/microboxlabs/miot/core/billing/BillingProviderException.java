package com.microboxlabs.miot.core.billing;

/** A provider call that failed. */
public final class BillingProviderException extends RuntimeException {

    public enum Outcome { UNKNOWN, NO_AUTHORIZATION, REJECTED }

    private final Outcome outcome;

    public BillingProviderException(boolean rejected, String message) {
        this(rejected ? Outcome.REJECTED : Outcome.UNKNOWN, message);
    }

    public BillingProviderException(Outcome outcome, String message) {
        super(message);
        this.outcome = outcome;
    }

    public boolean rejected() {
        return outcome == Outcome.REJECTED;
    }

    public boolean authorizationAbsent() {
        return outcome != Outcome.UNKNOWN;
    }
}
