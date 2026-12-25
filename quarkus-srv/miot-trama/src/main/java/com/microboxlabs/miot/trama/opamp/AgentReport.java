package com.microboxlabs.miot.trama.opamp;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;
import java.util.regex.Pattern;
import opamp.proto.v1.Anyvalue;
import opamp.proto.v1.Opamp;

/**
 * What one OpAMP message says about the island, in the form the island row stores it. A field is null when the
 * message does not carry it, so the stored value stays. Texts lose their NUL characters, which Postgres rejects.
 *
 * @param version {@code service.version}, when it is 1 to 100 printable ASCII characters
 * @param description agent description attributes as a JSON object
 * @param health {@code {"healthy", "lastError", "components": {name: {"healthy", "lastError"}}}}
 * @param effective {@code effective.json} from the effective config, when it is a JSON object without NUL
 * @param appliedHash the reported config hash in hex, when it has 32 bytes
 * @param applyStatus {@code APPLIED}, {@code APPLYING}, {@code FAILED}, or null for UNSET
 */
public record AgentReport(UUID instanceUid, String version, String description, String health, String effective,
        boolean statusReported, String appliedHash, String applyStatus, String applyError) {

    public static final String EFFECTIVE_FILE = "effective.json";
    /** An agent version, OS or architecture the island row stores. */
    public static final Pattern AGENT_TEXT = Pattern.compile("[\\p{Graph} ]{1,100}");
    static final int MAX_EFFECTIVE_BYTES = 256 * 1024;
    private static final int HASH_BYTES = 32;
    private static final String NUL = "\u0000";
    private static final ObjectMapper JSON = new ObjectMapper();

    public static AgentReport of(Opamp.AgentToServer message) {
        String version = null;
        String description = null;
        if (message.hasAgentDescription()) {
            Map<String, Object> attributes = new TreeMap<>();
            attributes(message.getAgentDescription().getIdentifyingAttributesList(), attributes);
            attributes(message.getAgentDescription().getNonIdentifyingAttributesList(), attributes);
            version = attributes.get("service.version") instanceof String v && AGENT_TEXT.matcher(v).matches()
                    ? v : null;
            description = write(JSON.valueToTree(attributes));
        }
        String health = message.hasHealth() ? write(health(message.getHealth(), true)) : null;
        String effective = message.hasEffectiveConfig() ? effective(message.getEffectiveConfig()) : null;
        UUID instanceUid = uuid(message.getInstanceUid().toByteArray());
        if (!message.hasRemoteConfigStatus()) {
            return new AgentReport(instanceUid, version, description, health, effective,
                    false, null, null, null);
        }
        Opamp.RemoteConfigStatus status = message.getRemoteConfigStatus();
        String hash = status.getLastRemoteConfigHash().size() == HASH_BYTES
                ? HexFormat.of().formatHex(status.getLastRemoteConfigHash().toByteArray()) : null;
        String applyStatus = switch (status.getStatus()) {
            case RemoteConfigStatuses_APPLIED -> "APPLIED";
            case RemoteConfigStatuses_APPLYING -> "APPLYING";
            case RemoteConfigStatuses_FAILED -> "FAILED";
            default -> null;
        };
        return new AgentReport(instanceUid, version, description, health, effective, true, hash, applyStatus,
                blankToNull(status.getErrorMessage()));
    }

    private static void attributes(List<Anyvalue.KeyValue> list, Map<String, Object> into) {
        for (Anyvalue.KeyValue kv : list) {
            Anyvalue.AnyValue v = kv.getValue();
            Object value = switch (v.getValueCase()) {
                case STRING_VALUE -> text(v.getStringValue());
                case BOOL_VALUE -> v.getBoolValue();
                case INT_VALUE -> v.getIntValue();
                case DOUBLE_VALUE -> Double.isFinite(v.getDoubleValue()) ? v.getDoubleValue() : null;
                default -> null;
            };
            if (value != null) {
                into.put(text(kv.getKey()), value);
            }
        }
    }

    private static ObjectNode health(Opamp.ComponentHealth h, boolean top) {
        ObjectNode node = JsonNodeFactory.instance.objectNode();
        node.put("healthy", h.getHealthy());
        node.put("lastError", blankToNull(h.getLastError()));
        if (top) {
            ObjectNode components = node.putObject("components");
            new TreeMap<>(h.getComponentHealthMapMap())
                    .forEach((name, c) -> components.set(text(name), health(c, false)));
        }
        return node;
    }

    private static String effective(Opamp.EffectiveConfig config) {
        Opamp.AgentConfigObject file = config.getConfigMap().getConfigMapMap().get(EFFECTIVE_FILE);
        if (file == null || file.getBody().size() > MAX_EFFECTIVE_BYTES) {
            return null;
        }
        try {
            JsonNode node = JSON.readTree(file.getBody().toByteArray());
            return node != null && node.isObject() && !hasNul(node) ? write(node) : null;
        } catch (IOException e) {
            return null;
        }
    }

    /** The 16 instance uid bytes as a UUID. */
    public static UUID uuid(byte[] bytes) {
        ByteBuffer b = ByteBuffer.wrap(bytes);
        return new UUID(b.getLong(), b.getLong());
    }

    /** Whether a field name or a text holds NUL, which a jsonb value cannot. */
    private static boolean hasNul(JsonNode node) {
        if (node.isTextual()) {
            return node.textValue().contains(NUL);
        }
        if (node.isObject()) {
            return node.properties().stream().anyMatch(f -> f.getKey().contains(NUL) || hasNul(f.getValue()));
        }
        for (JsonNode item : node) {
            if (hasNul(item)) {
                return true;
            }
        }
        return false;
    }

    private static String write(JsonNode node) {
        return node.toString();
    }

    private static String blankToNull(String s) {
        String text = s == null ? "" : text(s);
        return text.isEmpty() ? null : text;
    }

    private static String text(String s) {
        return s.replace(NUL, "");
    }
}
