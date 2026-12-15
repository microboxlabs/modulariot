package com.microboxlabs.miot.integrations.alerce;

import com.microboxlabs.miot.integrations.jobs.NonRetryableJobException;
import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** Reads the arrival and delivery payloads. A missing or malformed field parks the job: a retry sends the same. */
final class AlercePayload {

    record Expedition(String code, String number) {
    }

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

    static List<Expedition> requireExpeditions(Map<String, Object> payload) {
        Object raw = payload == null ? null : payload.get(AlerceTms.PAYLOAD_EXPEDITIONS);
        if (!(raw instanceof List<?> items) || items.isEmpty()) {
            throw invalid(AlerceTms.PAYLOAD_EXPEDITIONS + " must be a non-empty list");
        }
        List<Expedition> expeditions = new ArrayList<>(items.size());
        for (int i = 0; i < items.size(); i++) {
            if (!(items.get(i) instanceof Map<?, ?> item)) {
                throw invalid(AlerceTms.PAYLOAD_EXPEDITIONS + "[" + i + "] must be an object");
            }
            String field = AlerceTms.PAYLOAD_EXPEDITIONS + "[" + i + "].";
            String code = expeditionIdentifier(item.get(AlerceTms.EXPEDITION_CODE), field + AlerceTms.EXPEDITION_CODE);
            String number = expeditionIdentifier(item.get(AlerceTms.EXPEDITION_NUMBER), field + AlerceTms.EXPEDITION_NUMBER);
            if (code == null || number == null) {
                throw invalid(AlerceTms.PAYLOAD_EXPEDITIONS + "[" + i + "] needs "
                        + AlerceTms.EXPEDITION_CODE + " and " + AlerceTms.EXPEDITION_NUMBER);
            }
            expeditions.add(new Expedition(code, number));
        }
        return expeditions;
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

    private static String expeditionIdentifier(Object value, String field) {
        if (value instanceof Number number) {
            try {
                return new BigDecimal(number.toString()).stripTrailingZeros().toPlainString();
            } catch (NumberFormatException e) {
                throw invalid(field + " must be a finite number");
            }
        }
        return optionalText(value, field);
    }

    private static NonRetryableJobException invalid(String reason) {
        return new NonRetryableJobException("Invalid payload: " + reason);
    }
}
