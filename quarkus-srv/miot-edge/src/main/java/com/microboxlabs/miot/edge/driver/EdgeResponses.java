package com.microboxlabs.miot.edge.driver;

import com.microboxlabs.miot.edge.auth.EdgeAuthException;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

/** Response bodies of the edge endpoints. */
public final class EdgeResponses {

    /** Seconds a caller waits after a 503. */
    public static final String RETRY_AFTER = "30";

    private EdgeResponses() {
    }

    public static Response ok(Map<String, Object> body) {
        return Response.ok(body, MediaType.APPLICATION_JSON_TYPE).build();
    }

    public static Response rejected(Rejection rejection) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("status", "rejected");
        body.put("reason", rejection.reason());
        body.put("field", rejection.field());
        body.put("code", rejection.code());
        body.put("message", rejection.getMessage());
        return Response.status(400).type(MediaType.APPLICATION_JSON_TYPE).entity(body).build();
    }

    public static Response refused(EdgeAuthException e) {
        String status = switch (e.status()) {
            case 403 -> "forbidden";
            case 503 -> "unavailable";
            default -> "unauthorized";
        };
        var builder = Response.status(e.status()).type(MediaType.APPLICATION_JSON_TYPE)
                .entity(Map.of("status", status, "reason", e.reason(), "message", e.getMessage()));
        if (e.status() == 401) {
            builder.header("WWW-Authenticate", "Bearer");
        }
        if (e.status() == 503) {
            builder.header("Retry-After", RETRY_AFTER);
        }
        return builder.build();
    }

    public static Response unavailable(String reason, String message) {
        return Response.status(503).type(MediaType.APPLICATION_JSON_TYPE).header("Retry-After", RETRY_AFTER)
                .entity(Map.of("status", "unavailable", "reason", reason, "message", message)).build();
    }

    private static final long MAX_SKEW_SECONDS = 86_400;

    /**
     * The APISIX receive time ({@code X-Request-Timestamp}, epoch seconds) in whole seconds, else {@code now}. A value
     * more than a day away from {@code now} is ignored.
     */
    public static Instant receivedAt(String header, Instant now) {
        if (header != null) {
            try {
                double seconds = Double.parseDouble(header.trim());
                long nowSeconds = now.getEpochSecond();
                if (seconds >= nowSeconds - MAX_SKEW_SECONDS && seconds <= nowSeconds + MAX_SKEW_SECONDS) {
                    return Instant.ofEpochSecond((long) seconds);
                }
            } catch (NumberFormatException e) {
                // Fall back to the local clock.
            }
        }
        return Instant.ofEpochSecond(now.getEpochSecond());
    }
}
