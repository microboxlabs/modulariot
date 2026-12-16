package com.microboxlabs.miot.integrations.alerce;

import com.microboxlabs.miot.integrations.service.ConnectionResolutionException;
import java.time.DateTimeException;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** Reads a connection's fields and collects every missing one, so the error names them all. */
final class ConnectionFields {

    private final String connectionKind;
    private final List<String> missing = new ArrayList<>();

    ConnectionFields(String connectionKind) {
        this.connectionKind = connectionKind;
    }

    String required(Map<String, Object> source, String key, String where) {
        String value = text(source, key);
        if (value == null) {
            missing.add(where + " " + key);
        }
        return value;
    }

    /** Kept as typed: spaces can be part of a secret. */
    String requiredSecret(Map<String, Object> secret, String key) {
        if (secret.get(key) instanceof String value && !value.isBlank()) {
            return value;
        }
        missing.add("credential secret " + key);
        return null;
    }

    void missing(String field) {
        missing.add(field);
    }

    void requireComplete() {
        if (!missing.isEmpty()) {
            throw new ConnectionResolutionException(
                    "The " + connectionKind + " connection is missing " + String.join(", ", missing));
        }
    }

    ZoneId zone(String timeZone) {
        try {
            return ZoneId.of(timeZone);
        } catch (DateTimeException e) {
            throw new ConnectionResolutionException(
                    "The " + connectionKind + " connection timeZone is not valid: " + timeZone);
        }
    }

    static String statusPath(Map<String, Object> metadata) {
        String path = text(metadata, AlerceTms.META_STATUS_PATH);
        return path == null ? AlerceTms.DEFAULT_STATUS_PATH : path;
    }

    static String text(Map<String, Object> source, String key) {
        Object value = source.get(key);
        if (value == null) {
            return null;
        }
        String text = value.toString().trim();
        return text.isEmpty() ? null : text;
    }

    static Map<String, Object> orEmpty(Map<String, Object> map) {
        return map == null ? Map.of() : map;
    }
}
