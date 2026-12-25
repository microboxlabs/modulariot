package com.microboxlabs.miot.trama.service;

/** A refused island request: an HTTP status, a stable code and a message the app can show. */
public final class IslandRefused extends RuntimeException {

    private final int status;
    private final String code;

    public IslandRefused(int status, String code, String message) {
        super(message);
        this.status = status;
        this.code = code;
    }

    public static IslandRefused badRequest(String code, String message) {
        return new IslandRefused(400, code, message);
    }

    public static IslandRefused invalid(String message) {
        return badRequest("invalid_request", message);
    }

    public static IslandRefused notFound(String code, String message) {
        return new IslandRefused(404, code, message);
    }

    public static IslandRefused conflict(String code, String message) {
        return new IslandRefused(409, code, message);
    }

    public int status() {
        return status;
    }

    public String code() {
        return code;
    }
}
