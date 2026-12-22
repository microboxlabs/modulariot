package com.microboxlabs.miot.symptoms.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import com.microboxlabs.miot.symptoms.cases.EngineCase;
import com.microboxlabs.miot.symptoms.cases.InMemoryEngineCases;
import com.microboxlabs.miot.symptoms.domain.OperatorActivity;
import com.microboxlabs.miot.symptoms.domain.OperatorState;
import com.microboxlabs.miot.symptoms.service.OperatorService.Operator;
import com.microboxlabs.miot.symptoms.store.OperatorStore;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class OperatorServiceTest {

    private static final OffsetDateTime NOW = OffsetDateTime.of(2026, 12, 22, 12, 0, 0, 0, ZoneOffset.UTC);

    private final List<OperatorActivity> activity = new ArrayList<>();
    private final List<OffsetDateTime> asked = new ArrayList<>();
    private final InMemoryEngineCases cases = new InMemoryEngineCases();
    private final OperatorService service = new OperatorService(new OperatorStore() {
        @Override
        public void seen(String tenantCode, String email, String name, OffsetDateTime at) {
            throw new UnsupportedOperationException();
        }

        @Override
        public List<OperatorActivity> list(String tenantCode, OffsetDateTime seenSince,
                OffsetDateTime treatingSince) {
            asked.addAll(List.of(seenSince, treatingSince));
            return activity;
        }
    }, cases, Clock.fixed(NOW.toInstant(), ZoneOffset.UTC));

    private Operator only(OperatorActivity a) {
        activity.clear();
        activity.add(a);
        return service.list("tenant-a").get(0);
    }

    private static OperatorActivity idle(int seenMinutesAgo, Integer endedMinutesAgo) {
        OffsetDateTime ended = endedMinutesAgo == null ? null : NOW.minusMinutes(endedMinutesAgo);
        return new OperatorActivity("a@x.cl", "Ana", NOW.minusMinutes(seenMinutesAgo), ended == null ? null : -1L,
                null, false, ended == null ? null : ended.minusMinutes(2), ended);
    }

    @Test
    void theStateComesFromTheLastUseAndTheLastTreatment() {
        assertEquals(OperatorState.FREE, only(idle(1, null)).state());
        assertEquals(OperatorState.FREE, only(idle(5, 59)).state());
        assertEquals(OperatorState.INACTIVE, only(idle(1, 61)).state());
        assertEquals(OperatorState.OFFLINE, only(idle(6, 10)).state());
        assertEquals(List.of(NOW.minusDays(7), NOW.minusMinutes(30)), asked.subList(0, 2));
    }

    @Test
    void anAbandonedTreatmentDoesNotKeepTheOperatorTreating() {
        OperatorActivity abandoned = new OperatorActivity("a@x.cl", "Ana", NOW, -7L, "77", false,
                NOW.minusDays(40), null);
        Operator operator = only(abandoned);
        assertEquals(OperatorState.FREE, operator.state());
        assertNull(operator.tripId());
    }

    @Test
    void theCaseBeingTreatedGivesItsLevelAndTrip() {
        cases.add(new EngineCase(7, UUID.randomUUID(), "1.0.0", "Exceso", "speed", "TRUCK", NOW.toInstant(), 3, "77",
                null, null, null, null, 0, null, null, "1736380"));
        Operator operator = only(treating(-7L));
        assertEquals(OperatorState.TREATING, operator.state());
        assertEquals(3, operator.level());
        assertEquals("1736380", operator.tripId());
    }

    @Test
    void aTreatmentWithoutAnEngineCaseKeepsItsOwnTrip() {
        for (long symptomId : new long[] {-8L, 15L}) {
            Operator operator = only(treating(symptomId));
            assertEquals(OperatorState.TREATING, operator.state());
            assertNull(operator.level());
            assertEquals("77", operator.tripId());
        }
    }

    private static OperatorActivity treating(long symptomId) {
        return new OperatorActivity("a@x.cl", "Ana", NOW.minusMinutes(10), symptomId, "77", true,
                NOW.minusMinutes(12), null);
    }
}
