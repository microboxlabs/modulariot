package com.microboxlabs.miot.trama.service;

import com.fasterxml.jackson.core.JsonGenerator;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.cfg.JsonNodeFeature;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.NullNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Predicate;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * An island's plan: the recipes it runs, their schedules, run requests and limits. The platform checks structure;
 * the island checks meaning. {@link Plan#render} writes the {@code plan.json} body, field order fixed, so the same
 * plan always has the same bytes.
 */
public final class PlanDocument {

    public static final int FORMAT = 1;
    public static final int MAX_BYTES = 256 * 1024;
    public static final int MAX_RECIPES = 50;
    public static final int MAX_REQUESTS = 20;
    public static final Duration REQUEST_TTL = Duration.ofHours(24);
    public static final Pattern RECIPE = Pattern.compile("[a-z0-9][a-z0-9-]{0,79}");
    /** The plan of an island that has none. */
    public static final String EMPTY =
            "{\"format\":1,\"number\":0,\"recipes\":[],\"requests\":[],\"limits\":{},\"serveTables\":false}";

    /** Decimals keep their digits and their trailing zeros: 1.0 stays 1.0. */
    static final ObjectMapper JSON = new ObjectMapper()
            .enable(DeserializationFeature.USE_BIG_DECIMAL_FOR_FLOATS)
            .configure(JsonNodeFeature.STRIP_TRAILING_BIGDECIMAL_ZEROES, false)
            .enable(JsonGenerator.Feature.WRITE_BIGDECIMAL_AS_PLAIN);

    private static final int MAX_DIGITS = 100;
    private static final int MAX_NAME = 80;
    private static final int MAX_MAP_ENTRIES = 20;
    private static final int MAX_PARAMETERS = 50;
    private static final int MAX_PATH = 1024;
    private static final int MAX_TIMES = 24;
    private static final long MIN_EVERY_MINUTES = 5;
    private static final long MAX_EVERY_MINUTES = 30L * 24 * 60;
    private static final Pattern EVERY = Pattern.compile("([1-9]\\d{0,5})([mhd])");
    private static final Pattern TIME = Pattern.compile("([01]\\d|2[0-3]):[0-5]\\d");
    private static final Pattern WINDOWS_PATH = Pattern.compile("[A-Za-z]:[\\\\/].*");
    private static final String FORMAT_KEY = "format";
    private static final String RECIPES_KEY = "recipes";
    private static final String REQUESTS_KEY = "requests";
    private static final String LIMITS_KEY = "limits";
    private static final String SERVE_TABLES_KEY = "serveTables";
    private static final String RECIPE_KEY = "recipe";
    private static final String CONNECTIONS_KEY = "connections";
    private static final String PARAMETERS_KEY = "parameters";
    private static final String FILES_KEY = "files";
    private static final String SCHEDULE_KEY = "schedule";
    private static final String EVERY_KEY = "every";
    private static final String TIME_ZONE_KEY = "timeZone";
    private static final Set<String> TOP = Set.of(FORMAT_KEY, "number", RECIPES_KEY, REQUESTS_KEY, LIMITS_KEY,
            SERVE_TABLES_KEY);
    private static final Set<String> RECIPE_FIELDS = Set.of(RECIPE_KEY, CONNECTIONS_KEY, PARAMETERS_KEY, FILES_KEY,
            SCHEDULE_KEY);
    private static final Set<String> LIMITS = Set.of("concurrentRuns", "runSeconds");

    /** A run the app asked for; the island runs each id once. */
    public record Request(UUID id, String recipe, Instant at) {
    }

    /** A plan without its number: the recipes, limits and serve flag the app edits, and the platform's requests. */
    public record Plan(ArrayNode recipes, ObjectNode limits, boolean serveTables, List<Request> requests) {

        public Set<String> recipeNames() {
            Set<String> names = new LinkedHashSet<>();
            recipes.forEach(r -> names.add(r.path(RECIPE_KEY).asText()));
            return names;
        }

        public Plan withRequests(List<Request> next) {
            return new Plan(recipes, limits, serveTables, List.copyOf(next));
        }

        /** Requests that have no reported run and are not older than {@link #REQUEST_TTL}. */
        public Plan pruned(Predicate<UUID> reported, Instant now) {
            Instant oldest = now.minus(REQUEST_TTL);
            return withRequests(requests.stream()
                    .filter(r -> !reported.test(r.id()) && !r.at().isBefore(oldest)).toList());
        }

        /** The {@code plan.json} body with this number; refused when over {@link #MAX_BYTES}. */
        public String render(int number) {
            ObjectNode doc = JsonNodeFactory.instance.objectNode();
            doc.put(FORMAT_KEY, FORMAT);
            doc.put("number", number);
            doc.set(RECIPES_KEY, recipes);
            ArrayNode reqs = doc.putArray(REQUESTS_KEY);
            for (Request r : requests) {
                reqs.addObject().put("id", r.id().toString()).put(RECIPE_KEY, r.recipe())
                        .put("at", r.at().toString());
            }
            doc.set(LIMITS_KEY, limits);
            doc.put(SERVE_TABLES_KEY, serveTables);
            String text = write(doc);
            if (text.getBytes(StandardCharsets.UTF_8).length > MAX_BYTES) {
                throw invalid("ocupa más de 256 KiB");
            }
            return text;
        }
    }

    private PlanDocument() {
    }

    /** The {@code document} of a {@code PUT plan} body, read with {@link #JSON}. */
    public static JsonNode document(String body) {
        JsonNode root;
        try {
            root = body == null || body.isBlank() ? null : JSON.readTree(body);
        } catch (JsonProcessingException e) {
            throw invalid("no es JSON");
        }
        if (root == null || !root.isObject() || !root.has("document")) {
            throw invalid("falta document");
        }
        return root.get("document");
    }

    /** The plan in a document the app sent; {@code number} and {@code requests} are ignored. */
    public static Plan fromApp(JsonNode document) {
        if (document == null || !document.isObject()) {
            throw invalid("debe ser un objeto JSON");
        }
        unknownFields(document, TOP, "");
        JsonNode format = document.get(FORMAT_KEY);
        if (format != null && !(format.isIntegralNumber() && format.asInt() == FORMAT)) {
            throw invalid("format debe ser 1");
        }
        return new Plan(recipes(document.get(RECIPES_KEY)), limits(document.get(LIMITS_KEY)),
                bool(document.get(SERVE_TABLES_KEY), SERVE_TABLES_KEY), List.of());
    }

    /** A stored {@code plan.json} body, as {@link Plan#render} wrote it. */
    public static Plan fromStored(String text) {
        JsonNode doc = parse(text);
        List<Request> requests = new ArrayList<>();
        doc.path(REQUESTS_KEY).forEach(r -> requests.add(new Request(UUID.fromString(r.path("id").asText()),
                r.path(RECIPE_KEY).asText(), Instant.parse(r.path("at").asText()))));
        return new Plan((ArrayNode) doc.get(RECIPES_KEY), (ObjectNode) doc.get(LIMITS_KEY),
                doc.path(SERVE_TABLES_KEY).asBoolean(false), List.copyOf(requests));
    }

    public static JsonNode parse(String text) {
        try {
            return JSON.readTree(text);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("stored plan is not JSON", e);
        }
    }

    static String write(JsonNode node) {
        try {
            return JSON.writeValueAsString(node);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }

    private static ArrayNode recipes(JsonNode node) {
        ArrayNode out = JsonNodeFactory.instance.arrayNode();
        if (node == null || node.isNull()) {
            return out;
        }
        if (!node.isArray()) {
            throw invalid("recipes debe ser una lista");
        }
        if (node.size() > MAX_RECIPES) {
            throw invalid("recipes admite hasta 50 recetas");
        }
        Set<String> seen = new HashSet<>();
        for (int i = 0; i < node.size(); i++) {
            String at = "recipes[" + i + "]";
            JsonNode entry = node.get(i);
            if (!entry.isObject()) {
                throw invalid(at + " debe ser un objeto");
            }
            unknownFields(entry, RECIPE_FIELDS, at + ".");
            JsonNode recipe = entry.get(RECIPE_KEY);
            if (recipe == null || !recipe.isTextual() || !RECIPE.matcher(recipe.asText()).matches()) {
                throw invalid(at + ".recipe debe tener entre 1 y 80 caracteres: a-z, 0-9 y guiones");
            }
            if (!seen.add(recipe.asText())) {
                throw invalid(at + ".recipe repite " + recipe.asText());
            }
            ObjectNode r = out.addObject();
            r.put(RECIPE_KEY, recipe.asText());
            r.set(CONNECTIONS_KEY, names(entry.get(CONNECTIONS_KEY), at + ".connections"));
            r.set(PARAMETERS_KEY, parameters(entry.get(PARAMETERS_KEY), at + ".parameters"));
            r.set(FILES_KEY, files(entry.get(FILES_KEY), at + ".files"));
            r.set(SCHEDULE_KEY, schedule(entry.get(SCHEDULE_KEY), at + ".schedule"));
        }
        return out;
    }

    private static ObjectNode names(JsonNode node, String at) {
        ObjectNode out = object(node, at, MAX_MAP_ENTRIES);
        out.properties().forEach(e -> {
            if (!e.getValue().isTextual() || !nameLength(e.getValue().asText())) {
                throw invalid(at + "." + e.getKey() + " debe ser un nombre de conexión de 1 a 80 caracteres");
            }
        });
        return out;
    }

    private static ObjectNode parameters(JsonNode node, String at) {
        ObjectNode out = object(node, at, MAX_PARAMETERS);
        out.properties().forEach(e -> {
            JsonNode v = e.getValue();
            if (!(v.isTextual() || v.isNumber() || v.isBoolean())) {
                throw invalid(at + "." + e.getKey() + " debe ser texto, número o booleano");
            }
            if (v.isNumber() && !fits(v.decimalValue())) {
                throw invalid(at + "." + e.getKey() + " tiene más de " + MAX_DIGITS + " cifras");
            }
        });
        return out;
    }

    /** Short enough that {@link #JSON} reads back the plain form it writes. */
    private static boolean fits(BigDecimal number) {
        return number.precision() <= MAX_DIGITS && number.scale() >= -MAX_DIGITS && number.scale() <= MAX_DIGITS;
    }

    private static ObjectNode files(JsonNode node, String at) {
        ObjectNode out = object(node, at, MAX_MAP_ENTRIES);
        out.properties().forEach(e -> {
            String path = e.getValue().isTextual() ? e.getValue().asText() : "";
            boolean absolute = path.startsWith("/") || path.startsWith("\\\\") || WINDOWS_PATH.matcher(path).matches();
            if (!absolute || path.length() > MAX_PATH) {
                throw invalid(at + "." + e.getKey() + " debe ser una ruta absoluta");
            }
        });
        return out;
    }

    /** A copy of a JSON object with keys of 1 to 80 characters; null or absent is empty. */
    private static ObjectNode object(JsonNode node, String at, int maxEntries) {
        ObjectNode out = JsonNodeFactory.instance.objectNode();
        if (node == null || node.isNull()) {
            return out;
        }
        if (!node.isObject()) {
            throw invalid(at + " debe ser un objeto");
        }
        if (node.size() > maxEntries) {
            throw invalid(at + " admite hasta " + maxEntries + " entradas");
        }
        for (Map.Entry<String, JsonNode> e : node.properties()) {
            if (!nameLength(e.getKey())) {
                throw invalid(at + " tiene una clave vacía o de más de 80 caracteres");
            }
            out.set(e.getKey(), e.getValue());
        }
        return out;
    }

    private static JsonNode schedule(JsonNode node, String at) {
        if (node == null || node.isNull()) {
            return NullNode.instance;
        }
        if (!node.isObject()) {
            throw invalid(at + " debe ser null, {\"every\": …} o {\"at\": […], \"timeZone\": …}");
        }
        return node.has(EVERY_KEY) ? scheduleEvery(node, at) : scheduleAt(node, at);
    }

    private static ObjectNode scheduleEvery(JsonNode node, String at) {
        unknownFields(node, Set.of(EVERY_KEY), at + ".");
        String every = node.get(EVERY_KEY).isTextual() ? node.get(EVERY_KEY).asText() : "";
        Matcher m = EVERY.matcher(every);
        long minutes = m.matches() ? Long.parseLong(m.group(1)) * switch (m.group(2)) {
            case "h" -> 60L;
            case "d" -> 24L * 60;
            default -> 1L;
        } : -1;
        if (minutes < MIN_EVERY_MINUTES || minutes > MAX_EVERY_MINUTES) {
            throw invalid(at + ".every debe ser <n>m, <n>h o <n>d, entre 5 minutos y 30 días");
        }
        return JsonNodeFactory.instance.objectNode().put(EVERY_KEY, every);
    }

    private static ObjectNode scheduleAt(JsonNode node, String at) {
        ObjectNode out = JsonNodeFactory.instance.objectNode();
        unknownFields(node, Set.of("at", TIME_ZONE_KEY), at + ".");
        JsonNode times = node.get("at");
        if (times == null || !times.isArray() || times.isEmpty() || times.size() > MAX_TIMES) {
            throw invalid(at + ".at debe tener entre 1 y 24 horas HH:MM");
        }
        ArrayNode list = out.putArray("at");
        for (JsonNode t : times) {
            if (!t.isTextual() || !TIME.matcher(t.asText()).matches()) {
                throw invalid(at + ".at debe tener horas HH:MM");
            }
            list.add(t.asText());
        }
        JsonNode zone = node.get(TIME_ZONE_KEY);
        if (zone == null || !zone.isTextual() || !ZoneId.getAvailableZoneIds().contains(zone.asText())) {
            throw invalid(at + ".timeZone debe ser una zona horaria IANA, como America/Santiago");
        }
        return out.put(TIME_ZONE_KEY, zone.asText());
    }

    private static ObjectNode limits(JsonNode node) {
        ObjectNode out = JsonNodeFactory.instance.objectNode();
        if (node == null || node.isNull()) {
            return out;
        }
        if (!node.isObject()) {
            throw invalid("limits debe ser un objeto");
        }
        unknownFields(node, LIMITS, "limits.");
        limit(node, "concurrentRuns", 1, 4, out);
        limit(node, "runSeconds", 60, 21600, out);
        return out;
    }

    private static void limit(JsonNode limits, String key, int min, int max, ObjectNode out) {
        JsonNode node = limits.get(key);
        if (node == null || node.isNull()) {
            return;
        }
        if (!node.isIntegralNumber() || !node.canConvertToInt() || node.asInt() < min || node.asInt() > max) {
            throw invalid("limits." + key + " debe ser un entero entre " + min + " y " + max);
        }
        out.put(key, node.asInt());
    }

    private static boolean bool(JsonNode node, String at) {
        if (node == null || node.isNull()) {
            return false;
        }
        if (!node.isBoolean()) {
            throw invalid(at + " debe ser true o false");
        }
        return node.asBoolean();
    }

    private static void unknownFields(JsonNode node, Set<String> allowed, String at) {
        Iterator<String> names = node.fieldNames();
        while (names.hasNext()) {
            String name = names.next();
            if (!allowed.contains(name)) {
                throw invalid("campo desconocido " + at + name);
            }
        }
    }

    private static boolean nameLength(String s) {
        return s != null && !s.isEmpty() && s.length() <= MAX_NAME;
    }

    static IslandRefused invalid(String detail) {
        return IslandRefused.badRequest("invalid_plan", "El plan no es válido: " + detail + ".");
    }
}
