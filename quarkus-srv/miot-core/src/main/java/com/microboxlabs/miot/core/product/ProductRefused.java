package com.microboxlabs.miot.core.product;

/** A refused product or billing request: an HTTP status and a stable code. */
public final class ProductRefused extends RuntimeException {

    private final int status;
    private final String code;

    public ProductRefused(int status, String code, String message) {
        super(message);
        this.status = status;
        this.code = code;
    }

    public static ProductRefused badRequest(String message) {
        return new ProductRefused(400, "invalid_request", message);
    }

    public static ProductRefused notFound(String code, String message) {
        return new ProductRefused(404, code, message);
    }

    public static ProductRefused conflict(String code, String message) {
        return new ProductRefused(409, code, message);
    }

    public int status() {
        return status;
    }

    public String code() {
        return code;
    }
}
