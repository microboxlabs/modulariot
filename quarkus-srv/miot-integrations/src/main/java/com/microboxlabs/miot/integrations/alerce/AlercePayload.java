package com.microboxlabs.miot.integrations.alerce;

import com.microboxlabs.miot.integrations.jobs.NonRetryableJobException;
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.util.Map;

/** Reads the arrival payload. A missing or malformed field parks the job: a retry sends the same. */
final class AlercePayload {

    private AlercePayload() {
    }

    static String requireText(Map<String, Object> payload, String key) {
        String value = optionalText(payload, key);
        if (value == null) {
            throw invalid(key + " is required");
        }
        return value;
    }

    static String optionalText(Map<String, Object> payload, String key) {
        return payload == null ? null : optionalText(payload.get(key), key);
    }

    static OffsetDateTime requireDateTime(Map<String, Object> payload, String key) {
        String value = requireText(payload, key);
        try {
            return OffsetDateTime.parse(value);
        } catch (DateTimeParseException e) {
            throw invalid(key + " must be an ISO-8601 date-time with offset");
        }
    }

    private static String optionalText(Object value, String field) {
        if (value == null) {
            return null;
        }
        if (value instanceof String text) {
            return text.isBlank() ? null : text.trim();
        }
        throw invalid(field + " must be a string");
    }

    private static NonRetryableJobException invalid(String reason) {
        return new NonRetryableJobException("Invalid payload: " + reason);
    }
}
