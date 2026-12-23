package com.microboxlabs.miot.symptoms.service;

import com.microboxlabs.miot.core.iam.PermissionHolders;
import com.microboxlabs.miot.core.iam.PermissionHolders.Holder;
import com.microboxlabs.miot.symptoms.access.ControlTowerAccessCatalog;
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
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.OptionalLong;
import java.util.TreeMap;

/**
 * An organization's operators, who of them is signed in and what they are treating. The operators are the
 * members who hold {@link ControlTowerAccessCatalog#CASE_TREAT}; a platform owner who is not a member is listed only
 * while connected.
 */
@ApplicationScoped
@IfBuildProperty(name = "miot.component.symptoms.enabled", stringValue = "true")
public class OperatorService {

    /** An open treatment nobody touched for this long was left behind. */
    static final Duration TREATING = Duration.ofMinutes(30);
    static final Duration IDLE = Duration.ofHours(1);

    private final OperatorStore store;
    private final EngineCaseStore cases;
    private final PermissionHolders holders;
    private final Clock clock;

    /**
     * An operator and their state.
     *
     * @param lastSeenAt when they last used the organization, or null if never
     * @param level     the level of the case being treated, or null
     * @param tripId    the trip of the case being treated, or null
     * @param startedAt when their last treatment started, or null
     * @param endedAt   when it ended, or null
     */
    public record Operator(String email, String name, OperatorState state, OffsetDateTime lastSeenAt, Integer level,
            String tripId, OffsetDateTime startedAt, OffsetDateTime endedAt) {
    }

    @Inject
    public OperatorService(OperatorStore store, EngineCaseStore cases, PermissionHolders holders) {
        this(store, cases, holders, Clock.systemUTC());
    }

    OperatorService(OperatorStore store, EngineCaseStore cases, PermissionHolders holders, Clock clock) {
        this.store = store;
        this.cases = cases;
        this.holders = holders;
        this.clock = clock;
    }

    public void seen(String tenantCode, String email, String name, OffsetDateTime sessionEndsAt) {
        store.seen(tenantCode, email, name, OffsetDateTime.now(clock), sessionEndsAt);
    }

    public void signedOut(String email) {
        store.signedOut(email, OffsetDateTime.now(clock));
    }

    public List<Operator> list(String organizationSlug, String tenantCode) {
        OffsetDateTime now = OffsetDateTime.now(clock);
        Map<String, Operator> operators = new TreeMap<>();
        for (Holder holder : holders.of(organizationSlug, ControlTowerAccessCatalog.CASE_TREAT)) {
            operators.put(holder.email(), new Operator(holder.email(), holder.name(), OperatorState.OFFLINE, null,
                    null, null, null, null));
        }
        for (OperatorActivity activity : store.list(tenantCode, now.minus(TREATING))) {
            Operator operator = operator(tenantCode, activity, now);
            String key = activity.email().toLowerCase(Locale.ROOT);
            if (operator.state() != OperatorState.OFFLINE || operators.containsKey(key)) {
                operators.merge(key, operator, OperatorService::withKnownName);
            }
        }
        return List.copyOf(operators.values());
    }

    private static Operator withKnownName(Operator holder, Operator seen) {
        return seen.name() != null ? seen : new Operator(seen.email(), holder.name(), seen.state(),
                seen.lastSeenAt(), seen.level(), seen.tripId(), seen.startedAt(), seen.endedAt());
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
        if (!a.sessionEndsAt().isAfter(now)) {
            return OperatorState.OFFLINE;
        }
        if (a.treating()) {
            return OperatorState.TREATING;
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
