package com.microboxlabs.miot.core.billing;

/** A provider notice whose signature did not verify. The message is the reason; it never holds the signature. */
public class NoticeRejectedException extends SecurityException {

    private final String requestId;

    /** {@code requestId} is the provider's identifier of the delivery, or null. */
    public NoticeRejectedException(String reason, String requestId) {
        super(reason);
        this.requestId = requestId;
    }

    public String requestId() {
        return requestId;
    }
}
