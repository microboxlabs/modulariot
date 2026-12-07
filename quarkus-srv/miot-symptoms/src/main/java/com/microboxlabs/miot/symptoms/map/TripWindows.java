package com.microboxlabs.miot.symptoms.map;

import io.quarkus.arc.properties.IfBuildProperty;
import io.vertx.pgclient.PgException;
import io.vertx.mutiny.sqlclient.Pool;
import io.vertx.mutiny.sqlclient.Row;
import io.vertx.mutiny.sqlclient.Tuple;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.inject.Instance;
import jakarta.inject.Inject;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.Optional;
import java.util.UUID;
import org.jboss.logging.Logger;

/**
 * The time range of a trips-module trip on one of its trucks, for its map: from the departure until the trip ended, or
 * now while it runs; of a longer trip, its last {@link #AT_MOST}. The GPS database's trips have numeric ids and are
 * read there instead.
 */
@ApplicationScoped
@IfBuildProperty(name = "miot.component.symptoms.enabled", stringValue = "true")
public class TripWindows {

    private static final Logger LOG = Logger.getLogger(TripWindows.class);
    static final Duration AT_MOST = Duration.ofDays(7);

    /** The truck was assigned to the trip at some time. */
    static final String TRIP = """
            SELECT p.departed_at AS actual_start, t.actual_end, t.planned_start
              FROM miot_trips.trip t
              JOIN miot_trips.trip_progress p ON p.tenant_code = t.tenant_code AND p.trip_id = t.id
             WHERE t.tenant_code = $1 AND t.id = $2 AND t.version_of IS NULL AND t.is_active
               AND EXISTS (SELECT 1 FROM miot_trips.trip_resource_assignment a
                             JOIN miot_fleet.truck k ON k.id::text = a.resource_id::text
                                                    AND k.tenant_code = a.tenant_code AND k.version_of IS NULL
                            WHERE a.tenant_code = t.tenant_code AND a.trip_id = t.id AND a.resource_type = 'truck'
                              AND a.version_of IS NULL AND a.is_active AND k.license_plate = $3)
            """;

    /**
     * The trips-module trips whose client service code is $2: their feed service's, a current mandate's, or one of
     * the live trip's mandate codes. $1 is the tenant.
     */
    public static final String TRIPS_OF_CODE = """
            SELECT f.trip_id::text FROM miot_trips.feed_service f
             WHERE f.tenant_code = $1 AND f.external_code = $2 AND f.trip_id IS NOT NULL
            UNION SELECT tm.trip_id::text FROM miot_trips.mandate m
              JOIN miot_trips.trip_mandate tm ON tm.mandate_id = m.id AND tm.tenant_code = m.tenant_code
             WHERE m.tenant_code = $1 AND m.external_code = $2 AND m.version_of IS NULL AND m.is_active
               AND tm.version_of IS NULL AND tm.is_active
            UNION SELECT tl.trip_id::text FROM miot_trips.trip_live tl
             WHERE tl.tenant_code = $1 AND EXISTS (SELECT 1 FROM jsonb_array_elements(CASE
                 WHEN jsonb_typeof(tl.mandate_codes) = 'array' THEN tl.mandate_codes
                 WHEN (tl.mandate_codes #>> '{}') IS JSON ARRAY THEN (tl.mandate_codes #>> '{}')::jsonb
                 ELSE '[]'::jsonb END) code WHERE btrim(code ->> 'code') = $2)""";

    /** Of the trips a service code names, on truck $3 when given: the latest departed, else the latest planned. */
    static final String TRIP_OF_CODE = """
            SELECT t.id
              FROM miot_trips.trip t
              LEFT JOIN miot_trips.trip_progress p ON p.tenant_code = t.tenant_code AND p.trip_id = t.id
             WHERE t.tenant_code = $1 AND t.version_of IS NULL AND t.is_active
               AND t.id IN (SELECT c.trip_id::uuid FROM (%s) c(trip_id))
               AND ($3::text IS NULL OR EXISTS (SELECT 1 FROM miot_trips.trip_resource_assignment a
                             JOIN miot_fleet.truck k ON k.id::text = a.resource_id::text
                                                    AND k.tenant_code = a.tenant_code AND k.version_of IS NULL
                            WHERE a.tenant_code = t.tenant_code AND a.trip_id = t.id AND a.resource_type = 'truck'
                              AND a.version_of IS NULL AND a.is_active AND k.license_plate = $3))
             ORDER BY p.departed_at DESC NULLS LAST, t.planned_start DESC NULLS LAST, t.id
             LIMIT 1
            """.formatted(TRIPS_OF_CODE);
    private static final String UNDEFINED_TABLE = "42P01";

    /** {@code from} is null while the trip has not departed: it has no positions yet. */
    public record Window(Instant from, Instant to) {
    }

    /**
     * The trip's departure, end and planned start, or empty when the trip is not the tenant's or the truck was never
     * on it.
     */
    @FunctionalInterface
    public interface Trips {
        Optional<Instant[]> times(String tenantCode, UUID tripId, String assetId);
    }

    /** The trip {@link #TRIP_OF_CODE} picks; {@code assetId} may be null. */
    @FunctionalInterface
    public interface Codes {
        Codes NONE = (tenantCode, code, assetId) -> Optional.empty();

        Optional<UUID> trip(String tenantCode, String code, String assetId);
    }

    private final Trips trips;
    private final Codes codes;
    private final Clock clock;

    @Inject
    TripWindows(Instance<Pool> pool) {
        this((tenant, trip, asset) -> read(pool.get(), tenant, trip, asset),
                (tenant, code, asset) -> readCode(pool.get(), tenant, code, asset), Clock.systemUTC());
    }

    public TripWindows(Trips trips, Clock clock) {
        this(trips, Codes.NONE, clock);
    }

    public TripWindows(Trips trips, Codes codes, Clock clock) {
        this.trips = trips;
        this.codes = codes;
        this.clock = clock;
    }

    /** A trips-module trip id is a UUID; the GPS database's are numbers. */
    public static Optional<UUID> tripsModuleId(String tripId) {
        if (tripId == null) {
            return Optional.empty();
        }
        try {
            return Optional.of(UUID.fromString(tripId.trim()));
        } catch (IllegalArgumentException e) {
            return Optional.empty();
        }
    }

    public Optional<Window> find(String tenantCode, UUID tripId, String assetId) {
        if (assetId == null || assetId.isBlank()) {
            throw new IllegalArgumentException("assetId is required");
        }
        return trips.times(tenantCode, tripId, assetId.trim()).map(t -> window(t[0], t[1], clock.instant()));
    }

    /**
     * The trips-module trip a client's service code names ({@link #TRIP_OF_CODE}), on the truck when
     * {@code assetId} is given; empty when there is none, the trips module is not installed or the lookup fails, so
     * the caller reads the GPS database's trip.
     */
    public Optional<UUID> tripOfCode(String tenantCode, String code, String assetId) {
        if (code == null || code.isBlank()) {
            return Optional.empty();
        }
        String asset = assetId == null || assetId.isBlank() ? null : assetId.trim();
        try {
            return codes.trip(tenantCode, code.trim(), asset);
        } catch (RuntimeException e) {
            LOG.warnf("Map: trip of service code not read, the GPS database's trip instead (%s)", e.toString());
            return Optional.empty();
        }
    }

    /**
     * The range of the departed trips-module trip a service code names on the truck, as {@link #find}; empty when
     * there is none or it has not departed, so the caller reads the GPS database's trip instead.
     */
    public Optional<Window> departedByCode(String tenantCode, String code, String assetId) {
        if (assetId == null || assetId.isBlank()) {
            return Optional.empty();
        }
        return tripOfCode(tenantCode, code, assetId)
                .flatMap(id -> find(tenantCode, id, assetId))
                .filter(w -> w.from() != null);
    }

    /**
     * The trip's range for a symptom's map: as {@link #find}, but from the planned start while the trip has not
     * departed. Empty also when neither is known.
     */
    public Optional<Window> track(String tenantCode, UUID tripId, String assetId) {
        if (assetId == null || assetId.isBlank()) {
            return Optional.empty();
        }
        Instant now = clock.instant();
        return trips.times(tenantCode, tripId, assetId.trim())
                .map(t -> window(t[0] != null ? t[0] : planned(t), t[1], now))
                .filter(w -> w.from() != null);
    }

    private static Instant planned(Instant[] times) {
        return times.length > 2 ? times[2] : null;
    }

    static Window window(Instant departed, Instant ended, Instant now) {
        if (departed == null) {
            return new Window(null, null);
        }
        Instant end = ended != null ? ended : now;
        Instant to = end.isBefore(departed) ? departed : end;
        // A trip longer than the cap shows its latest days: that is where the vehicle is now.
        Instant floor = to.minus(AT_MOST);
        return new Window(departed.isBefore(floor) ? floor : departed, to);
    }

    private static Optional<Instant[]> read(Pool pool, String tenantCode, UUID tripId, String assetId) {
        var rows = pool.preparedQuery(TRIP).execute(Tuple.of(tenantCode, tripId, assetId))
                .await().atMost(Duration.ofSeconds(10)).iterator();
        if (!rows.hasNext()) {
            return Optional.empty();
        }
        Row r = rows.next();
        return Optional.of(new Instant[] {instant(r.getOffsetDateTime("actual_start")),
                instant(r.getOffsetDateTime("actual_end")), instant(r.getOffsetDateTime("planned_start"))});
    }

    private static Optional<UUID> readCode(Pool pool, String tenantCode, String code, String assetId) {
        try {
            var rows = pool.preparedQuery(TRIP_OF_CODE).execute(Tuple.of(tenantCode, code, assetId))
                    .await().atMost(Duration.ofSeconds(10)).iterator();
            return rows.hasNext() ? Optional.ofNullable(rows.next().getUUID("id")) : Optional.empty();
        } catch (PgException e) {
            if (UNDEFINED_TABLE.equals(e.getSqlState())) {
                return Optional.empty();
            }
            throw e;
        }
    }

    private static Instant instant(OffsetDateTime t) {
        return t == null ? null : t.toInstant();
    }
}
