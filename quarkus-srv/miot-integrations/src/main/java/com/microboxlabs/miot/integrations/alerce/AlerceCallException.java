package com.microboxlabs.miot.integrations.alerce;

/** A call to Alerce or to {@code fn_status_alerce} failed or was rejected. The job retries. */
public class AlerceCallException extends RuntimeException {

    private static final long serialVersionUID = 1L;

    public AlerceCallException(String message) {
        super(message);
    }

    public AlerceCallException(String message, Throwable cause) {
        super(message, cause);
    }
}
