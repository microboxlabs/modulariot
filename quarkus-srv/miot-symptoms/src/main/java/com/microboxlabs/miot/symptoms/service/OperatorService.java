package com.microboxlabs.miot.symptoms.service;

import com.microboxlabs.miot.symptoms.cases.EngineCase;
import com.microboxlabs.miot.symptoms.cases.EngineCaseStore;
import com.microboxlabs.miot.symptoms.domain.OperatorActivity;
import com.microboxlabs.miot.symptoms.domain.OperatorState;
import com.microboxlabs.miot.symptoms.store.OperatorStore;
import io.quarkus.arc.properties.IfBuildProperty;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.time.Clock;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;
import java.util.OptionalLong;

/** Who of an organization's operators is in the control tower and what they are treating. */
@ApplicationScoped
@IfBuildProperty(name = "miot.component.symptoms.enabled", stringValue = "true")
public class OperatorService {

    static final Duration LISTED = Duration.ofDays(7);
    static final Duration CONNECTED = Duration.ofMinutes(5);
    /** An open treatment nobody touched for this long was left behind. */
    static final Duration TREATING = Duration.ofMinutes(30);
    static final Duration IDLE = Duration.ofHours(1);

    private final OperatorStore store;
    private final EngineCaseStore cases;
    private final Clock clock;

    /**
     * An operator and their state.
     *
     * @param level     the level of the case being treated, or null
     * @param tripId    the trip of the case being treated, or null
     * @param startedAt when their last treatment started, or null
     * @param endedAt   when it ended, or null
     */
    public record Operator(String email, String name, OperatorState state, OffsetDateTime lastSeenAt, Integer level,
            String tripId, OffsetDateTime startedAt, OffsetDateTime endedAt) {
    }

    @Inject
    public OperatorService(OperatorStore store, EngineCaseStore cases) {
        this(store, cases, Clock.systemUTC());
    }

    OperatorService(OperatorStore store, EngineCaseStore cases, Clock clock) {
        this.store = store;
        this.cases = cases;
        this.clock = clock;
    }

    public void seen(String tenantCode, String email, String name) {
        store.seen(tenantCode, email, name, OffsetDateTime.now(clock));
    }

    public List<Operator> list(String tenantCode) {
        OffsetDateTime now = OffsetDateTime.now(clock);
        return store.list(tenantCode, now.minus(LISTED), now.minus(TREATING)).stream()
                .map(a -> operator(tenantCode, a, now)).toList();
    }

    private Operator operator(String tenantCode, OperatorActivity a, OffsetDateTime now) {
        OperatorState state = state(a, now);
        Optional<EngineCase> treated = state == OperatorState.TREATING ? engineCase(tenantCode, a) : Optional.empty();
        String trip = state == OperatorState.TREATING
                ? treated.map(EngineCase::tripCode).orElse(a.tripId())
                : null;
        return new Operator(a.email(), a.name(), state, a.lastSeenAt(), treated.map(EngineCase::level).orElse(null),
                trip, a.startedAt(), a.endedAt());
    }

    private static OperatorState state(OperatorActivity a, OffsetDateTime now) {
        if (a.treating()) {
            return OperatorState.TREATING;
        }
        if (a.lastSeenAt().isBefore(now.minus(CONNECTED))) {
            return OperatorState.OFFLINE;
        }
        return a.endedAt() != null && a.endedAt().isBefore(now.minus(IDLE))
                ? OperatorState.INACTIVE
                : OperatorState.FREE;
    }

    private Optional<EngineCase> engineCase(String tenantCode, OperatorActivity a) {
        OptionalLong caseId = EngineCase.caseId(a.symptomId());
        return caseId.isPresent() ? cases.find(tenantCode, caseId.getAsLong()) : Optional.empty();
    }
}
