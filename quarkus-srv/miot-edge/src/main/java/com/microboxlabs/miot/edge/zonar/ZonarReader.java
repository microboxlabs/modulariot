package com.microboxlabs.miot.edge.zonar;

import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.JsonStreamContext;
import com.fasterxml.jackson.core.StreamReadFeature;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JsonMappingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.MapperFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.cfg.CoercionAction;
import com.fasterxml.jackson.databind.cfg.CoercionInputShape;
import com.fasterxml.jackson.databind.json.JsonMapper;
import com.fasterxml.jackson.databind.type.LogicalType;
import com.microboxlabs.miot.edge.driver.Rejection;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validator;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.Iterator;
import java.util.LinkedList;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Parses Zonar bodies with a mapper of their own: keys match without regard to case, numbers may be JSON strings,
 * an empty string is never a number, and two keys that differ only in case are rejected. Every {@link Rejection}
 * names the field by its path in the body as sent.
 */
public class ZonarReader {

    static final String PAYLOAD = "payload";
    /** JSON names of the payload's record components whose name differs from the component. */
    private static final Map<String, String> JSON_NAMES = Map.of("latitude", "Latitude", "longitude", "Longitude");

    private final ObjectMapper mapper;
    private final Validator validator;

    public ZonarReader(Validator validator) {
        this.validator = validator;
        this.mapper = JsonMapper.builder()
                .enable(MapperFeature.ACCEPT_CASE_INSENSITIVE_PROPERTIES)
                .enable(StreamReadFeature.STRICT_DUPLICATE_DETECTION)
                .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
                .disable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
                .build();
        for (LogicalType type : List.of(LogicalType.Integer, LogicalType.Float)) {
            mapper.coercionConfigFor(type).setCoercion(CoercionInputShape.EmptyString, CoercionAction.Fail);
        }
    }

    /** The envelope of a body, validated. The payload stays raw. */
    public ZonarReading read(byte[] body) {
        JsonNode root;
        try {
            root = mapper.readTree(body);
        } catch (JsonProcessingException e) {
            if (e.getMessage() != null && e.getMessage().startsWith("Duplicate field")) {
                throw new Rejection(Rejection.DUPLICATE_KEY, streamPath(e), "A key appears twice");
            }
            throw new Rejection(Rejection.UNPARSEABLE, null, "The body is not valid JSON");
        } catch (IOException e) {
            throw new Rejection(Rejection.UNPARSEABLE, null, "The body could not be read");
        }
        if (root == null || !root.isObject()) {
            throw new Rejection(Rejection.UNPARSEABLE, null, "The body must be a JSON object");
        }
        rejectCaseDuplicates(root, "");
        ZonarReading reading = convert(root, ZonarReading.class, root, "");
        check(validator.validate(reading), root, "");
        return new ZonarReading(reading.entityName(), reading.entityId(), reading.event(), reading.payload(),
                actualKey(root, PAYLOAD));
    }

    /** The payload of a device reading, validated. */
    public ZonarPayload payload(ZonarReading reading) {
        JsonNode node = reading.payload();
        String key = payloadKey(reading);
        if (node == null || node.isNull() || node.isMissingNode()) {
            throw new Rejection(Rejection.MISSING_FIELD, key, "The payload is missing");
        }
        if (!node.isObject()) {
            throw new Rejection(Rejection.INVALID_TYPE, key, "The payload must be an object");
        }
        rejectCaseDuplicates(node, key + ".");
        ZonarPayload payload = convert(node, ZonarPayload.class, node, key + ".");
        check(validator.validate(payload), node, key + ".");
        return payload;
    }

    /**
     * Path of a payload field as sent: the payload key, a dot, and the key whose name matches {@code jsonName}
     * without regard to case, or {@code jsonName} itself when the key is absent.
     */
    public static String payloadPath(ZonarReading reading, String jsonName) {
        return payloadKey(reading) + "." + actualKey(reading.payload(), jsonName);
    }

    private static String payloadKey(ZonarReading reading) {
        return reading.payloadKey() != null ? reading.payloadKey() : PAYLOAD;
    }

    /** The value of a payload key matched without regard to case, or null. */
    static JsonNode payloadValue(ZonarReading reading, String jsonName) {
        JsonNode node = reading.payload();
        return node != null && node.isObject() ? node.get(actualKey(node, jsonName)) : null;
    }

    private <T> T convert(JsonNode node, Class<T> type, JsonNode pathRoot, String prefix) {
        try {
            return mapper.treeToValue(node, type);
        } catch (JsonMappingException e) {
            throw new Rejection(Rejection.INVALID_TYPE, prefix + resolve(pathRoot, e.getPath()),
                    "The value has the wrong type");
        } catch (JsonProcessingException e) {
            throw new Rejection(Rejection.UNPARSEABLE, null, "The body could not be read");
        }
    }

    private static <T> void check(Set<ConstraintViolation<T>> violations, JsonNode node, String prefix) {
        violations.stream()
                .min(Comparator.comparing(v -> v.getPropertyPath().toString()))
                .ifPresent(v -> {
                    String property = v.getPropertyPath().toString();
                    String path = prefix + actualKey(node, JSON_NAMES.getOrDefault(property, property));
                    throw new Rejection(Rejection.MISSING_FIELD, path, "The field is required");
                });
    }

    private static void rejectCaseDuplicates(JsonNode object, String prefix) {
        Map<String, String> seen = new HashMap<>();
        for (Iterator<String> names = object.fieldNames(); names.hasNext(); ) {
            String name = names.next();
            if (seen.putIfAbsent(name.toLowerCase(java.util.Locale.ROOT), name) != null) {
                throw new Rejection(Rejection.DUPLICATE_KEY, prefix + name,
                        "The key " + name + " also appears as " + seen.get(name.toLowerCase(java.util.Locale.ROOT)));
            }
        }
    }

    private static String actualKey(JsonNode object, String name) {
        if (object != null && object.isObject()) {
            for (Iterator<String> names = object.fieldNames(); names.hasNext(); ) {
                String key = names.next();
                if (key.equalsIgnoreCase(name)) {
                    return key;
                }
            }
        }
        return name;
    }

    /** Joins a Jackson reference path, replacing each field name with the key as sent. */
    private static String resolve(JsonNode root, List<JsonMappingException.Reference> references) {
        List<String> parts = new ArrayList<>();
        JsonNode node = root;
        for (JsonMappingException.Reference ref : references) {
            if (ref.getFieldName() != null) {
                String key = actualKey(node, ref.getFieldName());
                parts.add(key);
                node = node != null ? node.get(key) : null;
            } else if (ref.getIndex() >= 0) {
                parts.add("[" + ref.getIndex() + "]");
                node = node != null ? node.get(ref.getIndex()) : null;
            }
        }
        return String.join(".", parts).replace(".[", "[");
    }

    private static String streamPath(JsonProcessingException e) {
        if (!(e.getProcessor() instanceof JsonParser parser)) {
            return null;
        }
        LinkedList<String> parts = new LinkedList<>();
        for (JsonStreamContext ctx = parser.getParsingContext(); ctx != null && !ctx.inRoot(); ctx = ctx.getParent()) {
            if (ctx.inObject() && ctx.getCurrentName() != null) {
                parts.addFirst(ctx.getCurrentName());
            } else if (ctx.inArray()) {
                parts.addFirst("[" + ctx.getCurrentIndex() + "]");
            }
        }
        return parts.isEmpty() ? null : String.join(".", parts).replace(".[", "[");
    }
}
