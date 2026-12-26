package com.microboxlabs.miot.trama.dto;

import com.fasterxml.jackson.annotation.JsonRawValue;
import com.microboxlabs.miot.trama.store.PgIslandStore;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * An island as the app reads it. {@code plan.hash} is the hash of the remote config the island should have, so it
 * compares with {@code plan.appliedHash}. {@code health} and {@code effective} are JSON as stored. {@code transport}
 * is {@code websocket} or {@code http}: how the island last connected, null before it did.
 */
public record IslandView(UUID id, String name, String placement, String status, boolean online, String transport,
        Instant lastSeenAt, Instant enrolledAt, Instant createdAt, String version, String encryptionKey,
        String encryptionKeyId, Plan plan, @JsonRawValue String health, List<Connection> connections,
        BoardServer boardServer, @JsonRawValue String effective, RunView lastRun) {

    /** {@code online}: an OpAMP message arrived within this window, over either transport. */
    public static final Duration ONLINE_WINDOW = Duration.ofSeconds(90);

    public record Plan(int number, String hash, String appliedHash, String applyStatus, String applyError) {
    }

    public record Connection(String name, String type, String encryptionKeyId, Instant updatedAt) {
    }

    public record BoardServer(String runnerId, String encryptionKeyId, Instant updatedAt) {
    }

    public static IslandView of(PgIslandStore.Island i, PgIslandStore.PlanVersion plan, String configHash,
            List<PgIslandStore.Connection> connections, PgIslandStore.BoardServer boardServer,
            PgIslandStore.Run lastRun, Instant now) {
        return new IslandView(i.id(), i.name(), i.placement(), i.status(), online(i.lastSeenAt(), now),
                i.transport(), i.lastSeenAt(), i.enrolledAt(), i.createdAt(), i.version(), i.encryptionKey(),
                i.encryptionKeyId(),
                plan == null ? null : new Plan(plan.number(), configHash, i.appliedHash(), i.applyStatus(),
                        i.applyError()),
                i.health(),
                connections.stream().map(c -> new Connection(c.name(), c.type(), c.encryptionKeyId(), c.updatedAt()))
                        .toList(),
                boardServer == null ? null : new BoardServer(boardServer.runnerId(), boardServer.encryptionKeyId(),
                        boardServer.updatedAt()),
                i.effective(), RunView.of(lastRun));
    }

    public static boolean online(Instant lastSeenAt, Instant now) {
        return lastSeenAt != null && lastSeenAt.isAfter(now.minus(ONLINE_WINDOW));
    }
}
