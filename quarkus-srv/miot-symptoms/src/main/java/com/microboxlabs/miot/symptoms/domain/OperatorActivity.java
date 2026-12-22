package com.microboxlabs.miot.symptoms.domain;

import java.time.OffsetDateTime;

/**
 * An operator's last use of the organization, with the treatment that tells their state.
 *
 * @param sessionEndsAt when they signed out, or when the token of their session expires
 * @param symptomId the treatment's symptom; it and the fields after it are null without a treatment
 * @param treating  whether the treatment is open and recent
 * @param endedAt   when the treatment closed, or null while open
 */
public record OperatorActivity(
        String email,
        String name,
        OffsetDateTime lastSeenAt,
        OffsetDateTime sessionEndsAt,
        Long symptomId,
        String tripId,
        boolean treating,
        OffsetDateTime startedAt,
        OffsetDateTime endedAt) {
}
