package com.microboxlabs.miot.core.product;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;

/** The limit and feature keys a product's offers hold, in display order. */
public final class ProductDefinitions {

    public static final int MAX_DEFINITIONS = 30;
    static final int MAX_NAME = 80;
    static final int MAX_UNIT = 16;

    private static final Pattern KEY = Pattern.compile("[a-z][A-Za-z0-9]{0,39}");
    private static final ObjectMapper JSON = new ObjectMapper()
            .configure(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, false);

    /** A null {@code unit} has none. */
    public record LimitDefinition(String key, String name, String unit) {
    }

    public record FeatureDefinition(String key, String name) {
    }

    private ProductDefinitions() {
    }

    public static List<LimitDefinition> limits(Product p) {
        return read(p.limitDefinitions, new TypeReference<>() {
        });
    }

    public static List<FeatureDefinition> features(Product p) {
        return read(p.featureDefinitions, new TypeReference<>() {
        });
    }

    public static List<String> limitKeys(Product p) {
        return limits(p).stream().map(LimitDefinition::key).toList();
    }

    public static List<String> featureKeys(Product p) {
        return features(p).stream().map(FeatureDefinition::key).toList();
    }

    /** The definitions given, trimmed; null when {@code given} is null. 400 when one is not valid. */
    static List<LimitDefinition> validLimits(List<LimitDefinition> given) {
        if (given == null) {
            return null;
        }
        checkSize(given, "limitDefinitions");
        Set<String> seen = new HashSet<>();
        List<LimitDefinition> out = new ArrayList<>();
        for (LimitDefinition d : given) {
            if (d == null) {
                throw ProductRefused.badRequest("A limit definition is required");
            }
            String key = key(d.key(), seen, "limitDefinitions");
            String unit = d.unit() == null || d.unit().isBlank() ? null : d.unit().trim();
            if (unit != null && unit.length() > MAX_UNIT) {
                throw ProductRefused.badRequest("limitDefinitions." + key + ".unit is at most " + MAX_UNIT
                        + " characters");
            }
            out.add(new LimitDefinition(key, name(d.name(), "limitDefinitions." + key), unit));
        }
        return List.copyOf(out);
    }

    /** The definitions given, trimmed; null when {@code given} is null. 400 when one is not valid. */
    static List<FeatureDefinition> validFeatures(List<FeatureDefinition> given) {
        if (given == null) {
            return null;
        }
        checkSize(given, "featureDefinitions");
        Set<String> seen = new HashSet<>();
        List<FeatureDefinition> out = new ArrayList<>();
        for (FeatureDefinition d : given) {
            if (d == null) {
                throw ProductRefused.badRequest("A feature definition is required");
            }
            String key = key(d.key(), seen, "featureDefinitions");
            out.add(new FeatureDefinition(key, name(d.name(), "featureDefinitions." + key)));
        }
        return List.copyOf(out);
    }

    private static void checkSize(List<?> given, String field) {
        if (given.size() > MAX_DEFINITIONS) {
            throw ProductRefused.badRequest(field + " holds at most " + MAX_DEFINITIONS + " entries");
        }
    }

    private static String key(String value, Set<String> seen, String field) {
        String key = value == null ? "" : value.trim();
        if (!KEY.matcher(key).matches()) {
            throw ProductRefused.badRequest(field + " keys are 1 to 40 letters and digits, from a lower-case letter: "
                    + value);
        }
        if (!seen.add(key)) {
            throw ProductRefused.badRequest(field + " repeats the key " + key);
        }
        return key;
    }

    private static String name(String value, String field) {
        String name = value == null ? "" : value.trim();
        if (name.isEmpty() || name.length() > MAX_NAME) {
            throw ProductRefused.badRequest(field + ".name is required, at most " + MAX_NAME + " characters");
        }
        return name;
    }

    private static <T> List<T> read(String json, TypeReference<List<T>> type) {
        try {
            List<T> list = JSON.readValue(json == null ? "[]" : json, type);
            return list == null ? List.of() : list;
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Stored product definitions are not a JSON array", e);
        }
    }

    static String toJson(Object value) {
        try {
            return JSON.writeValueAsString(value);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }
}
