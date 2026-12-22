package com.microboxlabs.miot.symptoms.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import com.microboxlabs.miot.core.iam.PermissionHolders;
import com.microboxlabs.miot.core.iam.PermissionHolders.Holder;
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
    private final List<Holder> holders = new ArrayList<>(List.of(new Holder("a@x.cl", "Ana P")));
    private final InMemoryEngineCases cases = new InMemoryEngineCases();
    private final OperatorService service = new OperatorService(new OperatorStore() {
        @Override
        public void seen(String tenantCode, String email, String name, OffsetDateTime at,
                OffsetDateTime sessionEndsAt) {
            throw new UnsupportedOperationException();
        }

        @Override
        public void signedOut(String email, OffsetDateTime at) {
            throw new UnsupportedOperationException();
        }

        @Override
        public List<OperatorActivity> list(String tenantCode, OffsetDateTime treatingSince) {
            assertEquals("tenant-a", tenantCode);
            assertEquals(NOW.minusMinutes(30), treatingSince);
            return activity;
        }
    }, cases, new PermissionHolders(null, null) {
        @Override
        public List<Holder> of(String organizationSlug, String permission) {
            assertEquals("org-a controltower:case.treat", organizationSlug + " " + permission);
            return holders;
        }
    }, Clock.fixed(NOW.toInstant(), ZoneOffset.UTC));

    private List<Operator> list() {
        return service.list("org-a", "tenant-a");
    }

    private Operator only(OperatorActivity a) {
        activity.clear();
        activity.add(a);
        return list().get(0);
    }

    private static OperatorActivity idle(int sessionMinutesLeft, Integer endedMinutesAgo) {
        OffsetDateTime ended = endedMinutesAgo == null ? null : NOW.minusMinutes(endedMinutesAgo);
        return new OperatorActivity("a@x.cl", "Ana", NOW.minusHours(3), NOW.plusMinutes(sessionMinutesLeft),
                ended == null ? null : -1L, null, false, ended == null ? null : ended.minusMinutes(2), ended);
    }

    @Test
    void theStateComesFromTheSessionAndTheLastTreatment() {
        assertEquals(OperatorState.FREE, only(idle(1, null)).state());
        assertEquals(OperatorState.FREE, only(idle(1, 59)).state());
        assertEquals(OperatorState.INACTIVE, only(idle(1, 61)).state());
        assertEquals(OperatorState.OFFLINE, only(idle(0, 10)).state());
    }

    @Test
    void aHolderWhoNeverUsedTheTowerIsOffline() {
        Operator operator = list().get(0);
        assertEquals(OperatorState.OFFLINE, operator.state());
        assertEquals("Ana P", operator.name());
        assertNull(operator.lastSeenAt());
    }

    @Test
    void anyoneElseIsListedOnlyWhileConnected() {
        activity.add(seen("Z@x.cl", 1));
        activity.add(seen("away@x.cl", -1));
        assertEquals(List.of("a@x.cl", "Z@x.cl"), list().stream().map(Operator::email).toList());
    }

    @Test
    void aHolderIsListedOnceWithTheNameThatIsKnown() {
        activity.add(seen("A@x.cl", 1));
        assertEquals(1, list().size());
        assertEquals("Ana P", list().get(0).name());
        assertEquals(OperatorState.FREE, list().get(0).state());
    }

    private static OperatorActivity seen(String email, int sessionMinutesLeft) {
        return new OperatorActivity(email, null, NOW.minusHours(3), NOW.plusMinutes(sessionMinutesLeft), null, null,
                false, null, null);
    }

    @Test
    void anAbandonedTreatmentDoesNotKeepTheOperatorTreating() {
        OperatorActivity abandoned = new OperatorActivity("a@x.cl", "Ana", NOW, NOW.plusHours(1), -7L, "77", false,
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
    void whoSignedOutIsOfflineEvenWithARecentOpenTreatment() {
        Operator operator = only(new OperatorActivity("a@x.cl", "Ana", NOW, NOW, -7L, "77", true,
                NOW.minusMinutes(12), null));
        assertEquals(OperatorState.OFFLINE, operator.state());
        assertNull(operator.tripId());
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
        return new OperatorActivity("a@x.cl", "Ana", NOW.minusMinutes(10), NOW.plusHours(1), symptomId, "77", true,
                NOW.minusMinutes(12), null);
    }
}
