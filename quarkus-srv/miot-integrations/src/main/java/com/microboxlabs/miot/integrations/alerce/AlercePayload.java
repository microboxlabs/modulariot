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
        String value = optionalText(payload == null ? null : payload.get(key));
        if (value == null) {
            throw invalid(key + " is required");
        }
        return value;
    }

    static String optionalText(Map<String, Object> payload, String key) {
        return payload == null ? null : optionalText(payload.get(key));
    }

    static OffsetDateTime requireDateTime(Map<String, Object> payload, String key) {
        String value = requireText(payload, key);
        try {
            return OffsetDateTime.parse(value);
        } catch (DateTimeParseException e) {
            throw invalid(key + " must be an ISO-8601 date-time with offset: " + value);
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
            String code = optionalText(item.get(AlerceTms.EXPEDITION_CODE));
            String number = optionalText(item.get(AlerceTms.EXPEDITION_NUMBER));
            if (code == null || number == null) {
                throw invalid(AlerceTms.PAYLOAD_EXPEDITIONS + "[" + i + "] needs "
                        + AlerceTms.EXPEDITION_CODE + " and " + AlerceTms.EXPEDITION_NUMBER);
            }
            expeditions.add(new Expedition(code, number));
        }
        return expeditions;
    }

    /** A JSON number comes back as its plain digits: 3527418, never 3527418.0 or 3.527418E6. */
    private static String optionalText(Object value) {
        if (value == null) {
            return null;
        }
        String text = value instanceof Number number
                ? new BigDecimal(number.toString()).stripTrailingZeros().toPlainString()
                : value.toString().trim();
        return text.isEmpty() ? null : text;
    }

    private static NonRetryableJobException invalid(String reason) {
        return new NonRetryableJobException("Invalid payload: " + reason);
    }
}
