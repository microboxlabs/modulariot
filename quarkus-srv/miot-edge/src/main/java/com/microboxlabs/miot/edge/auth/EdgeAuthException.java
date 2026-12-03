package com.microboxlabs.miot.edge.auth;

/** A request the edge does not serve: 401, 403, or 503 when the key exchange is down and no token is cached. */
public class EdgeAuthException extends RuntimeException {

    private final int status;
    private final String reason;

    public EdgeAuthException(int status, String reason, String message) {
        super(message, null, false, false);
        this.status = status;
        this.reason = reason;
    }

    public static EdgeAuthException unauthorized(String reason, String message) {
        return new EdgeAuthException(401, reason, message);
    }

    public static EdgeAuthException forbidden(String message) {
        return new EdgeAuthException(403, "auth.missing_scope", message);
    }

    public static EdgeAuthException unavailable(String message) {
        return new EdgeAuthException(503, "auth.exchange_unavailable", message);
    }

    public int status() {
        return status;
    }

    public String reason() {
        return reason;
    }
}
