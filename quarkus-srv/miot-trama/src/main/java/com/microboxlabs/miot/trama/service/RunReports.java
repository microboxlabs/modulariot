package com.microboxlabs.miot.trama.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.microboxlabs.miot.trama.store.PgIslandStore.Run;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/** The run reports an island posts, checked and copied with only the fields a run has. Fields not listed are dropped. */
public final class RunReports {

    public static final int MAX_RUNS = 100;
    private static final int MAX_ITEMS = 200;
    private static final int MAX_TEXT = 200;
    private static final int MAX_MESSAGE = 2000;
    private static final double MAX_SECONDS = 1e9;
    private static final String NUL = "\u0000";

    private RunReports() {
    }

    public static List<Run> parse(JsonNode body) {
        JsonNode runs = body == null ? null : body.get("runs");
        if (runs == null || !runs.isArray() || runs.isEmpty() || runs.size() > MAX_RUNS) {
            throw invalid("runs debe tener entre 1 y 100 informes");
        }
        List<Run> out = new ArrayList<>();
        for (int i = 0; i < runs.size(); i++) {
            out.add(run(runs.get(i), "runs[" + i + "]"));
        }
        return out;
    }

    private static Run run(JsonNode r, String at) {
        if (!r.isObject()) {
            throw invalid(at + " debe ser un objeto");
        }
        String recipe = text(r.get("recipe"), at + ".recipe", false);
        if (!PlanDocument.RECIPE.matcher(recipe).matches()) {
            throw invalid(at + ".recipe no es un id de receta");
        }
        String status = text(r.get("status"), at + ".status", false);
        if (!"ok".equals(status) && !"error".equals(status)) {
            throw invalid(at + ".status debe ser ok o error");
        }
        JsonNode seconds = r.get("seconds");
        if (seconds == null || !seconds.isNumber() || !(seconds.asDouble() >= 0 && seconds.asDouble() <= MAX_SECONDS)) {
            throw invalid(at + ".seconds debe ser un número no negativo");
        }
        return new Run(uuid(r.get("id"), at + ".id", false), recipe, uuid(r.get("requestId"), at + ".requestId", true),
                instant(r.get("scheduledAt"), at + ".scheduledAt", true),
                instant(r.get("startedAt"), at + ".startedAt", false),
                instant(r.get("finishedAt"), at + ".finishedAt", false), status, seconds.asDouble(),
                count(r.get("rowsRead"), at + ".rowsRead", false), count(r.get("bytesRead"), at + ".bytesRead", false),
                items(r.get("sources"), at + ".sources", "source", true).toString(),
                items(r.get("tables"), at + ".tables", "table", false).toString(),
                (int) Math.min(Integer.MAX_VALUE, count(r.get("findingsOpen"), at + ".findingsOpen", true)),
                error(r.get("error"), at + ".error"));
    }

    /** {@code [{name, connection?, rows, bytes}]} with {@code name} as the given key. */
    private static ArrayNode items(JsonNode node, String at, String name, boolean withConnection) {
        ArrayNode out = JsonNodeFactory.instance.arrayNode();
        if (node == null || node.isNull()) {
            return out;
        }
        if (!node.isArray() || node.size() > MAX_ITEMS) {
            throw invalid(at + " debe ser una lista de hasta 200 elementos");
        }
        for (int i = 0; i < node.size(); i++) {
            JsonNode item = node.get(i);
            String where = at + "[" + i + "]";
            if (!item.isObject()) {
                throw invalid(where + " debe ser un objeto");
            }
            ObjectNode copy = out.addObject().put(name, text(item.get(name), where + "." + name, false));
            if (withConnection) {
                copy.put("connection", text(item.get("connection"), where + ".connection", true));
            }
            copy.put("rows", count(item.get("rows"), where + ".rows", false));
            copy.put("bytes", count(item.get("bytes"), where + ".bytes", false));
        }
        return out;
    }

    private static String error(JsonNode node, String at) {
        if (node == null || node.isNull()) {
            return null;
        }
        if (!node.isObject()) {
            throw invalid(at + " debe ser un objeto o null");
        }
        ObjectNode out = JsonNodeFactory.instance.objectNode()
                .put("code", text(node.get("code"), at + ".code", false))
                .put("stage", text(node.get("stage"), at + ".stage", false));
        JsonNode message = node.get("message");
        if (message != null && !message.isNull()) {
            String text = message.isTextual() ? message.asText().replace(NUL, "") : null;
            if (text == null || text.length() > MAX_MESSAGE) {
                throw invalid(at + ".message debe ser texto de hasta 2000 caracteres");
            }
            out.put("message", text);
        }
        return out.toString();
    }

    /** The text without NUL characters, which a jsonb value cannot hold. */
    private static String text(JsonNode node, String at, boolean optional) {
        if (node == null || node.isNull()) {
            if (optional) {
                return null;
            }
            throw invalid(at + " es obligatorio");
        }
        String text = node.isTextual() ? node.asText().replace(NUL, "") : "";
        if (text.isEmpty() || text.length() > MAX_TEXT) {
            throw invalid(at + " debe ser texto de 1 a 200 caracteres");
        }
        return text;
    }

    private static long count(JsonNode node, String at, boolean optional) {
        if ((node == null || node.isNull()) && optional) {
            return 0;
        }
        if (node == null || !node.isIntegralNumber() || !node.canConvertToLong() || node.asLong() < 0) {
            throw invalid(at + " debe ser un entero no negativo");
        }
        return node.asLong();
    }

    private static UUID uuid(JsonNode node, String at, boolean optional) {
        String text = text(node, at, optional);
        if (text == null) {
            return null;
        }
        try {
            return UUID.fromString(text);
        } catch (IllegalArgumentException e) {
            throw invalid(at + " debe ser un UUID");
        }
    }

    private static Instant instant(JsonNode node, String at, boolean optional) {
        String text = text(node, at, optional);
        if (text == null) {
            return null;
        }
        try {
            return OffsetDateTime.parse(text).toInstant();
        } catch (DateTimeParseException e) {
            throw invalid(at + " debe ser una fecha ISO-8601 con zona");
        }
    }

    private static IslandRefused invalid(String detail) {
        return IslandRefused.badRequest("invalid_runs", "Informe de ejecución no válido: " + detail + ".");
    }
}
