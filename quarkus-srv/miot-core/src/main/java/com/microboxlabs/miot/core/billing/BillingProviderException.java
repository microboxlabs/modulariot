package com.microboxlabs.miot.core.billing;

/** A provider call that failed. {@code rejected} means the provider refused the request itself. */
public final class BillingProviderException extends RuntimeException {

    private final boolean rejected;

    public BillingProviderException(boolean rejected, String message) {
        super(message);
        this.rejected = rejected;
    }

    public boolean rejected() {
        return rejected;
    }
}
