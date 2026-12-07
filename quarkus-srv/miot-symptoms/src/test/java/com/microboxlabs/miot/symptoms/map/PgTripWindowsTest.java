package com.microboxlabs.miot.symptoms.map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.microboxlabs.miot.symptoms.TripProgressView;
import io.vertx.mutiny.core.Vertx;
import io.vertx.mutiny.pgclient.PgConnection;
import io.vertx.mutiny.sqlclient.Row;
import io.vertx.mutiny.sqlclient.Tuple;
import io.vertx.pgclient.PgConnectOptions;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;

/** Runs the production query on native PostgreSQL, using only connection-local temporary tables. */
@EnabledIfSystemProperty(named = PgTreatmentReadsTest.URL_PROPERTY, matches = ".+")
class PgTripWindowsTest {

    private static final Duration WAIT = Duration.ofSeconds(10);
    private static final UUID LOADING = new UUID(0, 1);
    private static final UUID DEPARTED = new UUID(0, 2);
    private static final UUID TRANSIT = new UUID(0, 3);
    private static final UUID STAGE_LATER = new UUID(0, 4);
    private static final UUID PENDING = new UUID(0, 5);
    private static final UUID REJECTED = new UUID(0, 6);
    private static final UUID FOREIGN = new UUID(0, 7);
    private static final UUID NOTHING = new UUID(0, 8);
    private static Vertx vertx;
    private static PgConnection connection;

    @BeforeAll
    static void setUp() {
        vertx = Vertx.vertx();
        connection = PgConnection.connect(vertx, PgConnectOptions.fromUri(System.getProperty(
                PgTreatmentReadsTest.URL_PROPERTY))).await().atMost(WAIT);
        run("CREATE TEMP TABLE trip (id uuid, tenant_code text, actual_start timestamptz, actual_end timestamptz, "
                + "planned_start timestamptz, version_of uuid, is_active boolean DEFAULT true)");
        run("CREATE TEMP TABLE trip_milestone (trip_id uuid, tenant_code text, milestone text, status text, "
                + "confirmed_at timestamptz)");
        run("CREATE TEMP TABLE stage (subject_id uuid, tenant_code text, subject_type text, stage_type text, "
                + "actual_start timestamptz, version_of uuid, is_active boolean DEFAULT true)");
        run("CREATE TEMP TABLE trip_resource_assignment (trip_id uuid, tenant_code text, resource_id text, "
                + "resource_type text, version_of uuid, is_active boolean DEFAULT true)");
        run("CREATE TEMP TABLE truck (id uuid, tenant_code text, license_plate text, version_of uuid)");
        run(TripProgressView.sql("pg_temp"));
        run("""
                INSERT INTO pg_temp.trip (id, tenant_code, actual_start)
                SELECT id, 'org-a', '2026-10-26T09:00:00Z'::timestamptz
                  FROM unnest(ARRAY['00000000-0000-0000-0000-000000000001',
                                    '00000000-0000-0000-0000-000000000002',
                                    '00000000-0000-0000-0000-000000000003']::uuid[]) id;
                INSERT INTO pg_temp.truck VALUES ('00000000-0000-0000-0000-000000000010', 'org-a', 'AB12', null);
                INSERT INTO pg_temp.trip_resource_assignment (trip_id, tenant_code, resource_id, resource_type)
                SELECT id, tenant_code, '00000000-0000-0000-0000-000000000010', 'truck' FROM pg_temp.trip;
                INSERT INTO pg_temp.trip_milestone VALUES
                    ('00000000-0000-0000-0000-000000000001', 'org-a', 'departure', 'pending', null),
                    ('00000000-0000-0000-0000-000000000002', 'org-a', 'departure', 'confirmed', '2026-10-26T10:30:00Z');
                INSERT INTO pg_temp.stage (subject_id, tenant_code, subject_type, stage_type, actual_start)
                SELECT id, tenant_code, 'trip', 'loading', actual_start FROM pg_temp.trip;
                INSERT INTO pg_temp.stage (subject_id, tenant_code, subject_type, stage_type, actual_start)
                SELECT id, tenant_code, 'trip', 'transit', '2026-10-26T10:00:00Z'::timestamptz
                  FROM pg_temp.trip WHERE id <> '00000000-0000-0000-0000-000000000001';
                INSERT INTO pg_temp.stage VALUES
                    ('00000000-0000-0000-0000-000000000003', 'org-a', 'trip', 'transit', '2026-10-26T08:00:00Z',
                     '00000000-0000-0000-0000-000000000099', true),
                    ('00000000-0000-0000-0000-000000000003', 'org-a', 'trip', 'transit', '2026-10-26T07:00:00Z',
                     null, false),
                    ('00000000-0000-0000-0000-000000000003', 'org-b', 'trip', 'transit', '2026-10-26T06:00:00Z',
                     null, true)
                """);
        // the milestone baseline: one trip per case, all on truck AB12 of org-a
        run("""
                INSERT INTO pg_temp.trip (id, tenant_code, actual_start)
                SELECT id, 'org-a', '2026-10-26T09:00:00Z'::timestamptz
                  FROM unnest(ARRAY['00000000-0000-0000-0000-000000000004',
                                    '00000000-0000-0000-0000-000000000005',
                                    '00000000-0000-0000-0000-000000000006',
                                    '00000000-0000-0000-0000-000000000007',
                                    '00000000-0000-0000-0000-000000000008']::uuid[]) id;
                INSERT INTO pg_temp.trip_resource_assignment (trip_id, tenant_code, resource_id, resource_type)
                SELECT id, tenant_code, '00000000-0000-0000-0000-000000000010', 'truck' FROM pg_temp.trip
                 WHERE id >= '00000000-0000-0000-0000-000000000004';
                INSERT INTO pg_temp.trip_milestone VALUES
                    ('00000000-0000-0000-0000-000000000004', 'org-a', 'departure', 'confirmed', '2026-10-26T10:30:00Z'),
                    ('00000000-0000-0000-0000-000000000005', 'org-a', 'departure', 'pending', null),
                    ('00000000-0000-0000-0000-000000000006', 'org-a', 'departure', 'rejected', null),
                    ('00000000-0000-0000-0000-000000000007', 'org-b', 'departure', 'confirmed', '2026-10-26T05:00:00Z');
                INSERT INTO pg_temp.stage (subject_id, tenant_code, subject_type, stage_type, actual_start, version_of)
                VALUES
                    ('00000000-0000-0000-0000-000000000004', 'org-a', 'trip', 'transit', '2026-10-26T11:00:00Z', null),
                    ('00000000-0000-0000-0000-000000000005', 'org-a', 'trip', 'transit', '2026-10-26T10:00:00Z', null),
                    ('00000000-0000-0000-0000-000000000005', 'org-a', 'trip', 'stop', '2026-10-26T09:30:00Z', null),
                    ('00000000-0000-0000-0000-000000000005', 'org-a', 'trip', 'preparation', '2026-10-26T08:00:00Z',
                     null),
                    ('00000000-0000-0000-0000-000000000005', 'org-a', 'trip', 'loading', '2026-10-26T08:30:00Z', null),
                    ('00000000-0000-0000-0000-000000000005', 'org-a', 'trip', 'transit', '2026-10-26T07:00:00Z',
                     '00000000-0000-0000-0000-000000000099'),
                    ('00000000-0000-0000-0000-000000000006', 'org-a', 'trip', 'stop', '2026-10-26T09:45:00Z', null),
                    ('00000000-0000-0000-0000-000000000007', 'org-a', 'trip', 'transit', '2026-10-26T10:00:00Z', null),
                    ('00000000-0000-0000-0000-000000000008', 'org-a', 'trip', 'preparation', '2026-10-26T08:00:00Z',
                     null)
                """);
        // service codes of org-c: C1 names 21 (feed, departed 10:00), 22 (mandate, departed 12:00, other truck)
        // and 23 (live mandate code, not departed); C2 names 24 and 25, neither departed
        run("CREATE TEMP TABLE feed_service (tenant_code text, external_code text, trip_id uuid)");
        run("CREATE TEMP TABLE mandate (id uuid, tenant_code text, external_code text, version_of uuid, "
                + "is_active boolean DEFAULT true)");
        run("CREATE TEMP TABLE trip_mandate (trip_id uuid, mandate_id uuid, tenant_code text, version_of uuid, "
                + "is_active boolean DEFAULT true)");
        run("CREATE TEMP TABLE trip_live (tenant_code text, trip_id uuid, mandate_codes jsonb)");
        run("""
                INSERT INTO pg_temp.trip (id, tenant_code, planned_start) VALUES
                    ('00000000-0000-0000-0000-000000000021', 'org-c', '2026-10-27T08:00:00Z'),
                    ('00000000-0000-0000-0000-000000000022', 'org-c', '2026-10-27T08:00:00Z'),
                    ('00000000-0000-0000-0000-000000000023', 'org-c', '2026-10-28T08:00:00Z'),
                    ('00000000-0000-0000-0000-000000000024', 'org-c', '2026-10-27T08:00:00Z'),
                    ('00000000-0000-0000-0000-000000000025', 'org-c', '2026-10-27T09:00:00Z');
                INSERT INTO pg_temp.truck VALUES
                    ('00000000-0000-0000-0000-000000000011', 'org-c', 'AB12', null),
                    ('00000000-0000-0000-0000-000000000012', 'org-c', 'CD34', null);
                INSERT INTO pg_temp.trip_resource_assignment (trip_id, tenant_code, resource_id, resource_type)
                SELECT id, tenant_code, CASE WHEN id = '00000000-0000-0000-0000-000000000022'
                    THEN '00000000-0000-0000-0000-000000000012' ELSE '00000000-0000-0000-0000-000000000011' END,
                    'truck' FROM pg_temp.trip WHERE tenant_code = 'org-c';
                INSERT INTO pg_temp.trip_milestone VALUES
                    ('00000000-0000-0000-0000-000000000021', 'org-c', 'departure', 'confirmed', '2026-10-26T10:00:00Z'),
                    ('00000000-0000-0000-0000-000000000022', 'org-c', 'departure', 'confirmed', '2026-10-26T12:00:00Z');
                INSERT INTO pg_temp.feed_service VALUES
                    ('org-c', 'C1', '00000000-0000-0000-0000-000000000021'),
                    ('org-c', 'C2', '00000000-0000-0000-0000-000000000024'),
                    ('org-d', 'C3', '00000000-0000-0000-0000-000000000021');
                INSERT INTO pg_temp.mandate (id, tenant_code, external_code) VALUES
                    ('00000000-0000-0000-0000-000000000031', 'org-c', 'C1'),
                    ('00000000-0000-0000-0000-000000000032', 'org-c', 'C2');
                INSERT INTO pg_temp.trip_mandate (trip_id, mandate_id, tenant_code) VALUES
                    ('00000000-0000-0000-0000-000000000022', '00000000-0000-0000-0000-000000000031', 'org-c'),
                    ('00000000-0000-0000-0000-000000000025', '00000000-0000-0000-0000-000000000032', 'org-c');
                INSERT INTO pg_temp.trip_live VALUES
                    ('org-c', '00000000-0000-0000-0000-000000000023', '[{"code": " C1 "}]'),
                    ('org-c', '00000000-0000-0000-0000-000000000021', '[{"code": " C4 "}]')
                """);
    }

    @AfterAll
    static void tearDown() {
        if (connection != null) {
            connection.close().await().atMost(WAIT);
        }
        if (vertx != null) {
            vertx.close().await().atMost(WAIT);
        }
    }

    private static void run(String sql) {
        connection.query(sql).execute().await().atMost(WAIT);
    }

    private static Optional<Row> find(String tenant, UUID trip, String asset) {
        String sql = TripWindows.TRIP.replace("miot_trips.", "pg_temp.").replace("miot_fleet.", "pg_temp.");
        var rows = connection.preparedQuery(sql).execute(Tuple.of(tenant, trip, asset))
                .await().atMost(WAIT).iterator();
        return rows.hasNext() ? Optional.of(rows.next()) : Optional.empty();
    }

    private static Optional<Row> findCode(String tenant, String code, String asset) {
        String sql = TripWindows.TRIP_OF_CODE.replace("miot_trips.", "pg_temp.").replace("miot_fleet.", "pg_temp.");
        var rows = connection.preparedQuery(sql).execute(Tuple.of(tenant, code, asset))
                .await().atMost(WAIT).iterator();
        return rows.hasNext() ? Optional.of(rows.next()) : Optional.empty();
    }

    private static Optional<UUID> tripOfCode(String tenant, String code, String asset) {
        return findCode(tenant, code, asset).map(row -> row.getUUID("id"));
    }

    @Test
    void aServiceCodeNamesItsLatestDepartedTripOnTheTruck() {
        var trip = findCode("org-c", "C1", "AB12").orElseThrow();
        assertEquals(new UUID(0, 0x21), trip.getUUID("id"));
        assertEquals(Instant.parse("2026-10-26T10:00:00Z"), trip.getOffsetDateTime("departed_at").toInstant());
        assertEquals(Optional.of(new UUID(0, 0x22)), tripOfCode("org-c", "C1", null));
        assertEquals(Optional.of(new UUID(0, 0x22)), tripOfCode("org-c", "C1", "CD34"));
    }

    @Test
    void aCodeFoundOnlyInTheLiveTripResolvesTheTrip() {
        assertEquals(Optional.of(new UUID(0, 0x21)), tripOfCode("org-c", "C4", "AB12"));
    }

    @Test
    void withoutADepartedTripAServiceCodeNamesTheLatestPlanned() {
        assertEquals(Optional.of(new UUID(0, 0x25)), tripOfCode("org-c", "C2", "AB12"));
    }

    @Test
    void anUnknownCodeAnotherTenantsCodeOrAnotherTruckNamesNoTrip() {
        assertTrue(tripOfCode("org-c", "C9", "AB12").isEmpty());
        assertTrue(tripOfCode("org-c", "C3", null).isEmpty());
        assertTrue(tripOfCode("org-c", "C2", "ZZ99").isEmpty());
    }

    @Test
    void loadingHasNoDepartureEvenAfterTheTripStarted() {
        assertNull(find("org-a", LOADING, "AB12").orElseThrow().getOffsetDateTime("actual_start"));
    }

    @Test
    void theConfirmedDepartureTakesPriorityOverAStage() {
        assertEquals(Instant.parse("2026-10-26T10:30:00Z"),
                find("org-a", DEPARTED, "AB12").orElseThrow().getOffsetDateTime("actual_start").toInstant());
    }

    @Test
    void otherwiseOnlyACurrentActiveTransitOrStopStartsTheRange() {
        assertEquals(Instant.parse("2026-10-26T10:00:00Z"),
                find("org-a", TRANSIT, "AB12").orElseThrow().getOffsetDateTime("actual_start").toInstant());
    }

    @Test
    void theTripAndTruckMustBelongToTheTenant() {
        assertTrue(find("org-b", DEPARTED, "AB12").isEmpty());
        assertTrue(find("org-a", DEPARTED, "ZZ99").isEmpty());
    }

    private static Instant start(UUID trip) {
        var at = find("org-a", trip, "AB12").orElseThrow().getOffsetDateTime("actual_start");
        return at == null ? null : at.toInstant();
    }

    @Test
    void aConfirmedDepartureWinsOverATransitThatStartedLater() {
        assertEquals(Instant.parse("2026-10-26T10:30:00Z"), start(STAGE_LATER));
    }

    @Test
    void aPendingDepartureTakesTheEarliestActiveTransitOrStopIgnoringPreparationLoadingAndOldVersions() {
        assertEquals(Instant.parse("2026-10-26T09:30:00Z"), start(PENDING));
    }

    @Test
    void aRejectedDepartureTakesTheStageStart() {
        assertEquals(Instant.parse("2026-10-26T09:45:00Z"), start(REJECTED));
    }

    @Test
    void anotherTenantsDepartureForTheSameTripIdIsIgnored() {
        assertEquals(Instant.parse("2026-10-26T10:00:00Z"), start(FOREIGN));
    }

    @Test
    void withoutADepartureOrATransitOrStopStageThereIsNoStart() {
        assertNull(start(NOTHING), "preparation alone does not start the range");
    }
}
