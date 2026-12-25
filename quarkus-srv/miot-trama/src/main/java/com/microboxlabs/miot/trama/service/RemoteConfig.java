package com.microboxlabs.miot.trama.service;

import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.List;

/**
 * The OpAMP remote config of an island: {@code plan.json}, {@code connections.json} and their hash. The message and
 * the hash use the same bytes, built once here.
 */
public final class RemoteConfig {

    public static final String PLAN_FILE = "plan.json";
    public static final String CONNECTIONS_FILE = "connections.json";
    public static final String CONTENT_TYPE = "application/json";

    /** A sealed connection as stored. */
    public record Sealed(String name, String type, String sealed, String encryptionKeyId) {
    }

    /** The sealed board-server credential as stored. */
    public record BoardServer(String runnerId, String sealed, String encryptionKeyId) {
    }

    private final byte[] plan;
    private final byte[] connections;
    private final byte[] hash;

    private RemoteConfig(byte[] plan, byte[] connections) {
        this.plan = plan;
        this.connections = connections;
        ByteArrayOutputStream all = new ByteArrayOutputStream(plan.length + 1 + connections.length);
        all.writeBytes(plan);
        all.write(0);
        all.writeBytes(connections);
        this.hash = IslandKeys.sha256(all.toByteArray());
    }

    /**
     * {@code planDocument} is the current plan version's body, or null for {@link PlanDocument#EMPTY}. Only values
     * sealed for {@code encryptionKeyId}, the island's current key, are included.
     */
    public static RemoteConfig of(String planDocument, List<Sealed> sealed, BoardServer boardServer,
            String encryptionKeyId) {
        ObjectNode doc = JsonNodeFactory.instance.objectNode();
        doc.put("format", 1);
        ArrayNode list = doc.putArray("connections");
        sealed.stream()
                .filter(c -> current(c.encryptionKeyId(), encryptionKeyId))
                .sorted(Comparator.comparing(Sealed::name))
                .forEach(c -> list.addObject().put("name", c.name()).put("type", c.type()).put("sealed", c.sealed()));
        if (boardServer != null && current(boardServer.encryptionKeyId(), encryptionKeyId)) {
            doc.putObject("boardServer").put("runnerId", boardServer.runnerId()).put("sealed", boardServer.sealed());
        } else {
            doc.putNull("boardServer");
        }
        String plan = planDocument == null ? PlanDocument.EMPTY : planDocument;
        return new RemoteConfig(plan.getBytes(StandardCharsets.UTF_8),
                PlanDocument.write(doc).getBytes(StandardCharsets.UTF_8));
    }

    private static boolean current(String keyId, String currentKeyId) {
        return currentKeyId != null && currentKeyId.equals(keyId);
    }

    public byte[] plan() {
        return plan.clone();
    }

    public byte[] connections() {
        return connections.clone();
    }

    /** SHA-256 of the plan bytes, one zero byte and the connections bytes. */
    public byte[] hash() {
        return hash.clone();
    }

    public String hashHex() {
        return HexFormat.of().formatHex(hash);
    }

    public boolean hashEquals(byte[] other) {
        return other != null && Arrays.equals(hash, other);
    }
}
