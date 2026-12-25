package com.microboxlabs.miot.trama.dto;

import com.fasterxml.jackson.annotation.JsonRawValue;
import com.microboxlabs.miot.trama.store.PgIslandStore;
import java.time.Instant;
import java.util.UUID;

/** A run an island reported. {@code sources}, {@code tables} and {@code error} are the JSON the island sent. */
public record RunView(UUID id, String recipe, UUID requestId, Instant scheduledAt, Instant startedAt,
        Instant finishedAt, String status, double seconds, long rowsRead, long bytesRead,
        @JsonRawValue String sources, @JsonRawValue String tables, int findingsOpen, @JsonRawValue String error) {

    public static RunView of(PgIslandStore.Run r) {
        return r == null ? null : new RunView(r.id(), r.recipe(), r.requestId(), r.scheduledAt(), r.startedAt(),
                r.finishedAt(), r.status(), r.seconds(), r.rowsRead(), r.bytesRead(), r.sources(), r.tables(),
                r.findingsOpen(), r.error());
    }
}
