package com.microboxlabs.miot.symptoms.store;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.microboxlabs.miot.symptoms.domain.OperatorActivity;
import io.vertx.mutiny.core.Vertx;
import io.vertx.mutiny.pgclient.PgBuilder;
import io.vertx.mutiny.sqlclient.Pool;
import io.vertx.mutiny.sqlclient.Tuple;
import io.vertx.pgclient.PgConnectOptions;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;

/** Skipped without a scratch database, as {@link PgTreatmentStoresTest}. */
@EnabledIfSystemProperty(named = PgTreatmentStoresTest.URL_PROPERTY, matches = ".+")
class PgOperatorStoreTest {

    private static final Duration WAIT = Duration.ofSeconds(10);
    private static final OffsetDateTime NOW = OffsetDateTime.of(2026, 12, 22, 12, 0, 0, 0, ZoneOffset.UTC);
    private static final String ANA = "ana@x.cl";

    private static Vertx vertx;
    private static Pool pool;

    private final PgOperatorStore store = new PgOperatorStore(() -> pool);
    private final String tenant = "tenant-" + UUID.randomUUID();

    @BeforeAll
    static void migrate() throws IOException {
        vertx = Vertx.vertx();
        pool = PgBuilder.pool()
                .connectingTo(PgConnectOptions.fromUri(System.getProperty(PgTreatmentStoresTest.URL_PROPERTY)))
                .using(vertx).build();
        pool.query("DROP SCHEMA IF EXISTS miot_symptoms CASCADE").execute().await().atMost(WAIT);
        pool.query("CREATE SCHEMA miot_symptoms").execute().await().atMost(WAIT);
        for (String file : List.of("V0.8.1__create_control_tower_treatments.sql", "V0.12.30__operator_presence.sql")) {
            try (InputStream in = PgOperatorStoreTest.class.getResourceAsStream("/db/migration/symptoms/" + file)) {
                pool.query(new String(in.readAllBytes(), StandardCharsets.UTF_8)).execute().await().atMost(WAIT);
            }
        }
    }

    @AfterAll
    static void close() {
        pool.close().await().atMost(WAIT);
        vertx.close().await().atMost(WAIT);
    }

    private static void treatment(String tenant, long symptom, String status, int openedMinutesAgo,
            int touchedMinutesAgo) {
        OffsetDateTime touched = NOW.minusMinutes(touchedMinutesAgo);
        pool.preparedQuery("""
                INSERT INTO miot_symptoms.treatment (tenant_code, symptom_id, trip_id, type, status, opened_by,
                    opened_at, closed_at, updated_at) VALUES ($1, $2, $3, 'CALL', $4, $5, $6, $7, $8)""")
                .execute(Tuple.tuple().addValue(tenant).addValue(symptom).addValue("T" + symptom).addValue(status)
                        .addValue(ANA).addValue(NOW.minusMinutes(openedMinutesAgo))
                        .addValue("OPEN".equals(status) ? null : touched).addValue(touched))
                .await().atMost(WAIT);
    }

    private List<OperatorActivity> list(String tenant) {
        return store.list(tenant, NOW.minusMinutes(30));
    }

    @Test
    void seenKeepsTheLatestTimeAndTheKnownName() {
        store.seen(tenant, ANA, "Ana", NOW.minusMinutes(3), NOW.plusHours(1));
        store.seen(tenant, ANA, null, NOW.minusMinutes(1), NOW.plusHours(1));
        store.seen(tenant, ANA, null, NOW.minusMinutes(2), NOW.plusHours(1));

        OperatorActivity ana = list(tenant).get(0);
        assertEquals("Ana", ana.name());
        assertEquals(NOW.minusMinutes(1).toInstant(), ana.lastSeenAt().toInstant());
        assertNull(ana.symptomId());
        assertFalse(ana.treating());
    }

    @Test
    void anOrganizationSeesOnlyItsOperatorsAndTheirTreatmentsInIt() {
        String other = "tenant-" + UUID.randomUUID();
        store.seen(tenant, ANA, "Ana", NOW, NOW.plusHours(1));
        store.seen(other, ANA, "Ana", NOW, NOW.plusHours(1));
        store.seen(other, "beto@y.cl", "Beto", NOW, NOW.plusHours(1));
        treatment(other, 5, "OPEN", 2, 1);

        assertEquals(List.of(ANA), list(tenant).stream().map(OperatorActivity::email).toList());
        assertFalse(list(tenant).get(0).treating());
        assertNull(list(tenant).get(0).symptomId());
        assertTrue(list(other).get(0).treating());
        assertEquals(List.of(ANA, "beto@y.cl"), list(other).stream().map(OperatorActivity::email).toList());
    }

    @Test
    void theRecentOpenTreatmentComesBeforeANewerClosedOne() {
        store.seen(tenant, ANA, "Ana", NOW, NOW.plusHours(1));
        treatment(tenant, 1, "OPEN", 20, 10);
        treatment(tenant, 2, "CLOSED", 5, 3);
        treatment(tenant, 3, "CANCELLED", 1, 1);

        OperatorActivity ana = list(tenant).get(0);
        assertEquals(1L, ana.symptomId());
        assertEquals("T1", ana.tripId());
        assertTrue(ana.treating());
        assertNull(ana.endedAt());
    }

    @Test
    void anAbandonedTreatmentGivesWayToTheLatestOne() {
        store.seen(tenant, ANA, "Ana", NOW, NOW.plusHours(1));
        treatment(tenant, 1, "OPEN", 60 * 24 * 40, 60 * 24 * 40);
        treatment(tenant, 2, "CLOSED", 90, 80);

        OperatorActivity ana = list(tenant).get(0);
        assertEquals(2L, ana.symptomId());
        assertFalse(ana.treating());
        assertEquals(NOW.minusMinutes(80).toInstant(), ana.endedAt().toInstant());
    }

    private OffsetDateTime sessionEnd(String tenant) {
        return list(tenant).get(0).sessionEndsAt().withOffsetSameInstant(ZoneOffset.UTC);
    }

    @Test
    void theLongestSessionCountsUntilTheOperatorSignsOutEverywhere() {
        String other = "tenant-" + UUID.randomUUID();
        String email = UUID.randomUUID() + "@x.cl";
        store.seen(tenant, email, null, NOW, NOW.plusHours(8));
        store.seen(tenant, email, null, NOW.plusMinutes(1), NOW.plusHours(2));
        store.seen(other, email, null, NOW, NOW.plusHours(2));
        assertEquals(NOW.plusHours(8), sessionEnd(tenant));

        store.signedOut(email.toUpperCase(), NOW.plusMinutes(5));
        assertEquals(NOW.plusMinutes(5), sessionEnd(tenant));
        assertEquals(NOW.plusMinutes(5), sessionEnd(other));
        store.signedOut(email, NOW.plusMinutes(6));
        assertEquals(NOW.plusMinutes(5), sessionEnd(tenant));
    }

    @Test
    void aLateRequestDoesNotReopenTheSessionButTheNextOneDoes() {
        String email = UUID.randomUUID() + "@x.cl";
        store.seen(tenant, email, null, NOW, NOW.plusHours(8));
        store.signedOut(email, NOW.plusMinutes(5));
        store.seen(tenant, email, null, NOW.plusMinutes(5).plusSeconds(10), NOW.plusHours(8));
        assertEquals(NOW.plusMinutes(5), sessionEnd(tenant));
        store.seen(tenant, email, null, NOW.plusMinutes(5).plusSeconds(11), NOW.plusHours(9));
        assertEquals(NOW.plusHours(9), sessionEnd(tenant));
    }
}
