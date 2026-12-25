package com.microboxlabs.miot.trama.api;

import com.microboxlabs.miot.trama.service.IslandRefused;
import io.smallrye.mutiny.Uni;
import io.smallrye.mutiny.infrastructure.Infrastructure;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.UUID;
import java.util.function.Supplier;

/** Error bodies {@code {"error": "<message>", "code": "<code>"}} for every refusal of the island endpoints. */
final class TramaResponses {

    private TramaResponses() {
    }

    /** Runs blocking work on the worker pool. */
    static Uni<Response> onWorker(Supplier<Response> work) {
        return Uni.createFrom().item(() -> handle(work)).runSubscriptionOn(Infrastructure.getDefaultWorkerPool());
    }

    static Response handle(Supplier<Response> work) {
        try {
            return work.get();
        } catch (IslandRefused e) {
            return error(e.status(), e.code(), e.getMessage());
        } catch (IllegalArgumentException e) {
            return error(400, "invalid_request", e.getMessage());
        } catch (NoSuchElementException e) {
            return error(404, "not_found", e.getMessage());
        } catch (IllegalStateException e) {
            return error(409, "conflict", e.getMessage());
        }
    }

    static Response error(int status, String code, String message) {
        Map<String, String> body = new LinkedHashMap<>();
        body.put("error", message == null ? code : message);
        body.put("code", code);
        return Response.status(status).type(MediaType.APPLICATION_JSON).entity(body).build();
    }

    static UUID id(String raw) {
        try {
            return UUID.fromString(raw);
        } catch (IllegalArgumentException | NullPointerException e) {
            throw IslandRefused.notFound("not_found", "La isla no existe.");
        }
    }

    static Integer integer(String raw, String field) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        try {
            return Integer.valueOf(raw.trim());
        } catch (NumberFormatException e) {
            throw IslandRefused.invalid(field + " debe ser un entero.");
        }
    }

    static UUID uuid(String raw, String field) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        try {
            return UUID.fromString(raw.trim());
        } catch (IllegalArgumentException e) {
            throw IslandRefused.invalid(field + " debe ser un UUID.");
        }
    }

    static Instant instant(String raw, String field) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        try {
            return OffsetDateTime.parse(raw.trim()).toInstant();
        } catch (DateTimeParseException e) {
            throw IslandRefused.invalid(field + " debe ser una fecha ISO-8601 con zona.");
        }
    }
}
