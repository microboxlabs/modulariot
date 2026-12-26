package com.microboxlabs.miot.trama.store;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.google.protobuf.ByteString;
import com.microboxlabs.miot.core.db.PgTx;
import com.microboxlabs.miot.trama.opamp.AgentReport;
import com.microboxlabs.miot.trama.opamp.OpampSession;
import com.microboxlabs.miot.trama.service.IslandKeys;
import com.microboxlabs.miot.trama.service.IslandRefused;
import io.quarkus.arc.properties.IfBuildProperty;
import io.vertx.mutiny.core.buffer.Buffer;
import io.vertx.mutiny.sqlclient.Pool;
import io.vertx.mutiny.sqlclient.Row;
import io.vertx.mutiny.sqlclient.RowSet;
import io.vertx.mutiny.sqlclient.Tuple;
import io.vertx.pgclient.PgException;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.inject.Instance;
import jakarta.inject.Inject;
import java.nio.ByteBuffer;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Supplier;

/** Islands in schema {@code miot_trama}. Blocking; every call joins the caller's {@link PgTx} transaction. */
@ApplicationScoped
@IfBuildProperty(name = "miot.component.trama.enabled", stringValue = "true")
public class PgIslandStore {

    /**
     * pg_notify channel; payload {@code {"island": "<uuid>", "event": "config|restart|revoked|connected"}}, plus
     * {@code keys} on a {@code revoked} that concerns only some keys and {@code connection} on {@code connected}.
     */
    public static final String CHANNEL = "miot_trama_islands";

    private static final Duration TIMEOUT = Duration.ofSeconds(10);
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final String ISLAND_COLUMNS = """
            i.id, i.organization_id, i.name, i.placement, i.status, i.service_account_id, i.encryption_key,
            i.encryption_key_id, i.enrolled_at, i.agent_version, i.last_seen_at, i.transport, i.health::text AS health,
            i.effective_config::text AS effective, i.applied_hash, i.apply_status, i.apply_error, i.created_at""";
    private static final String SELECT_ISLAND = "SELECT " + ISLAND_COLUMNS;
    private static final String FROM_ISLAND = " FROM miot_trama.island i WHERE i.deleted_at IS NULL";
    private static final String BY_ID = " AND i.id = $1";
    private static final String ACTIVE_ORGANIZATION =
            " AND EXISTS (SELECT 1 FROM miot_core.organizations o WHERE o.id = i.organization_id AND o.active)";
    /** The island {@code i} is enrolled, its organization is active, its service account exists and is enabled. */
    private static final String MAY_ACT = " AND i.status = 'ENROLLED'" + ACTIVE_ORGANIZATION
            + " AND EXISTS (SELECT 1 FROM miot_iam.iam_service_account a WHERE a.id = i.service_account_id"
            + " AND NOT a.disabled)";
    private static final String RUN_COLUMNS = """
            id, island_id, recipe, request_id, scheduled_at, started_at, finished_at, status, seconds, rows_read,
            bytes_read, sources::text AS sources, tables::text AS tables, findings_open, error::text AS error""";
    private static final String NEW_SESSION = " poll_instance_uid = NULL, poll_sequence = NULL,"
            + " poll_capabilities = NULL, poll_status_reported = NULL, poll_reported_hash = NULL ";
    private static final String ISLAND_ID = "island_id";
    private static final String ENCRYPTION_KEY_ID = "encryption_key_id";

    public record Organization(long id, String slug, String name) {
    }

    /**
     * {@code encryptionKey} is base64url; {@code health} and {@code effective} are JSON text; {@code transport} is
     * that of the current connection, null before the first one.
     */
    public record Island(UUID id, long organizationId, String name, String placement, String status,
            UUID serviceAccountId, String encryptionKey, String encryptionKeyId, Instant enrolledAt, String version,
            Instant lastSeenAt, String transport, String health, String effective, String appliedHash,
            String applyStatus, String applyError, Instant createdAt) {
    }

    /** What an HTTP poll reads, locked: the current connection and the stored session state. */
    public record Poll(UUID connectionId, OpampSession.State state) {
    }

    public record Listed(Organization organization, Island island) {
    }

    /** {@code document} is the plan.json body. */
    public record PlanVersion(int number, String document, Instant createdAt, String createdBy) {
    }

    public record Connection(String name, String type, String sealed, String encryptionKeyId, Instant updatedAt) {
    }

    public record BoardServer(String runnerId, String sealed, String encryptionKeyId, Instant updatedAt) {
    }

    /** {@code sources}, {@code tables} and {@code error} are JSON text. */
    public record Run(UUID id, String recipe, UUID requestId, Instant scheduledAt, Instant startedAt,
            Instant finishedAt, String status, double seconds, long rowsRead, long bytesRead, String sources,
            String tables, int findingsOpen, String error) {
    }

    public record Token(UUID id, UUID islandId) {
    }

    /** Whether a connection is its island's current one; if not, whether another one is or the island refuses it. */
    public enum ConnectionState { CURRENT, REPLACED, REVOKED }

    private final Supplier<Pool> pool;

    @Inject
    PgIslandStore(Instance<Pool> pool) {
        this(pool::get);
    }

    public PgIslandStore(Supplier<Pool> pool) {
        this.pool = pool;
    }

    public Optional<Organization> organization(String slug) {
        return organization("slug = $1", Tuple.of(slug));
    }

    public Optional<Organization> organization(long id) {
        return organization("id = $1", Tuple.of(id));
    }

    private Optional<Organization> organization(String where, Tuple params) {
        RowSet<Row> rows = query("SELECT id, slug, COALESCE(NULLIF(display_name, ''), name) AS name"
                + " FROM miot_core.organizations WHERE " + where, params);
        return first(rows).map(r -> new Organization(r.getLong("id"), r.getString("slug"), r.getString("name")));
    }

    public Island insertIsland(long organizationId, String name, String placement, String actor) {
        return island(query("INSERT INTO miot_trama.island AS i (organization_id, name, placement, created_by)"
                + " VALUES ($1, $2, $3, $4) RETURNING " + ISLAND_COLUMNS,
                Tuple.of(organizationId, name, placement, actor)).iterator().next());
    }

    public List<Island> islands(long organizationId) {
        return islands(query(SELECT_ISLAND + FROM_ISLAND
                + " AND i.organization_id = $1 ORDER BY i.created_at DESC, i.id DESC", Tuple.of(organizationId)));
    }

    /** Locked until the transaction ends when called inside one. */
    public Optional<Island> island(long organizationId, UUID id) {
        return islands(query(SELECT_ISLAND + FROM_ISLAND + " AND i.organization_id = $1 AND i.id = $2"
                + PgTx.lock(), Tuple.of(organizationId, id))).stream().findFirst();
    }

    /** Locked until the transaction ends when called inside one. */
    public Optional<Island> island(UUID id) {
        return islands(query(SELECT_ISLAND + FROM_ISLAND + BY_ID + PgTx.lock(),
                Tuple.of(id))).stream().findFirst();
    }

    /** The account's island, when it is enrolled, its organization is active and the account is enabled. */
    public Optional<Island> enrolledIsland(UUID serviceAccountId) {
        return islands(query(SELECT_ISLAND + FROM_ISLAND + " AND i.service_account_id = $1" + MAY_ACT,
                Tuple.of(serviceAccountId))).stream().findFirst();
    }

    /** Every organization's islands, newest first; a null filter matches all. */
    public List<Listed> allIslands(String placement, String status) {
        RowSet<Row> rows = query(SELECT_ISLAND + ", o.slug AS org_slug,"
                + " COALESCE(NULLIF(o.display_name, ''), o.name) AS org_name"
                + " FROM miot_trama.island i JOIN miot_core.organizations o ON o.id = i.organization_id"
                + " WHERE i.deleted_at IS NULL AND ($1::text IS NULL OR i.placement = $1::text)"
                + " AND ($2::text IS NULL OR i.status = $2::text) ORDER BY i.created_at DESC, i.id DESC",
                Tuple.of(placement, status));
        List<Listed> out = new ArrayList<>();
        rows.forEach(r -> out.add(new Listed(
                new Organization(r.getLong("organization_id"), r.getString("org_slug"), r.getString("org_name")),
                island(r))));
        return out;
    }

    public void deleteIsland(UUID id, String actor) {
        query("UPDATE miot_trama.island SET deleted_at = now(), deleted_by = $2 WHERE id = $1 AND deleted_at IS NULL",
                Tuple.of(id, actor));
    }

    /** A new install: the agent state of an earlier one is cleared. */
    public void enrolled(UUID id, UUID serviceAccountId, byte[] encryptionKey, String encryptionKeyId,
            String version, Map<String, Object> description) {
        query("""
                UPDATE miot_trama.island SET status = 'ENROLLED', service_account_id = $2, encryption_key = $3,
                    encryption_key_id = $4, enrolled_at = now(), agent_version = $5,
                    agent_description = $6::text::jsonb, instance_uid = NULL, health = NULL, effective_config = NULL,
                    applied_hash = NULL, apply_status = NULL, apply_error = NULL, connection_id = NULL,
                    transport = NULL, restart_requested_at = NULL,""" + NEW_SESSION + "WHERE id = $1",
                Tuple.tuple().addUUID(id).addUUID(serviceAccountId).addBuffer(Buffer.buffer(encryptionKey))
                        .addString(encryptionKeyId).addString(version).addString(json(description)));
    }

    /**
     * Makes {@code connectionId} the island's current connection if the island accepts signing key {@code keyId}.
     * The stored poll state belongs to the previous connection and is cleared.
     */
    public boolean claim(UUID id, UUID connectionId, UUID keyId, String transport) {
        return query("UPDATE miot_trama.island i SET connection_id = $2, transport = $4," + NEW_SESSION
                + "WHERE i.id = $1 AND i.deleted_at IS NULL" + MAY_ACT + signedBy(3),
                Tuple.of(id, connectionId, keyId, transport)).rowCount() > 0;
    }

    /** The island's poll state, locked until the transaction ends, if the island accepts signing key {@code keyId}. */
    public Optional<Poll> poll(UUID id, UUID keyId) {
        return first(query("SELECT i.connection_id, i.poll_instance_uid, i.poll_sequence, i.poll_capabilities,"
                + " i.poll_status_reported, i.poll_reported_hash" + FROM_ISLAND + BY_ID + MAY_ACT
                + signedBy(2) + PgTx.lock(), Tuple.of(id, keyId)))
                .map(r -> new Poll(r.getUUID("connection_id"), pollState(r)));
    }

    /** Stores the session state the next poll continues from. */
    public void savePoll(UUID id, OpampSession.State state) {
        query("""
                UPDATE miot_trama.island SET poll_instance_uid = $2, poll_sequence = $3, poll_capabilities = $4,
                    poll_status_reported = $5, poll_reported_hash = $6
                WHERE id = $1""",
                Tuple.tuple().addUUID(id).addUUID(state.instanceUid() == null ? null
                                : AgentReport.uuid(state.instanceUid().toByteArray()))
                        .addLong(state.lastSequence()).addLong(state.capabilities()).addBoolean(state.statusReported())
                        .addBuffer(Buffer.buffer(state.reportedHash().toByteArray())));
    }

    /** A restart that waits until a reply on either transport carries it. */
    public void requestRestart(UUID id) {
        query("UPDATE miot_trama.island SET restart_requested_at = now() WHERE id = $1", Tuple.of(id));
    }

    /**
     * Clears the waiting restart when {@code connectionId}, signed with {@code keyId}, is the island's current
     * connection; true when the restart was requested less than {@code maxAge} ago.
     */
    public boolean takeRestart(UUID id, UUID connectionId, UUID keyId, Duration maxAge) {
        return first(query("WITH waiting AS (SELECT i.id, i.restart_requested_at AS requested_at" + FROM_ISLAND + BY_ID
                + " AND i.connection_id = $2 AND i.restart_requested_at IS NOT NULL" + MAY_ACT + signedBy(3)
                + " FOR UPDATE OF i)"
                + " UPDATE miot_trama.island i SET restart_requested_at = NULL FROM waiting w WHERE i.id = w.id"
                + " RETURNING w.requested_at > now() - make_interval(secs => $4::float8) AS fresh",
                Tuple.of(id, connectionId, keyId, (double) maxAge.toSeconds())))
                .map(r -> r.getBoolean("fresh")).orElse(false);
    }

    /** Records an OpAMP message of the island's current connection; otherwise records nothing and says why. */
    public ConnectionState seen(UUID id, UUID connectionId, UUID keyId, AgentReport report) {
        boolean recorded = query("""
                UPDATE miot_trama.island i SET last_seen_at = now(), instance_uid = $2,
                    agent_version = COALESCE($3, agent_version),
                    agent_description = COALESCE($4::text::jsonb, agent_description),
                    health = COALESCE($5::text::jsonb, health),
                    effective_config = COALESCE($6::text::jsonb, effective_config),
                    applied_hash = CASE WHEN $7 THEN $8 ELSE applied_hash END,
                    apply_status = CASE WHEN $7 THEN $9 ELSE apply_status END,
                    apply_error = CASE WHEN $7 THEN $10 ELSE apply_error END
                WHERE i.id = $1 AND i.deleted_at IS NULL AND i.connection_id = $11""" + MAY_ACT + signedBy(12),
                Tuple.tuple().addUUID(id).addUUID(report.instanceUid()).addString(report.version())
                        .addString(report.description()).addString(report.health()).addString(report.effective())
                        .addBoolean(report.statusReported()).addString(report.appliedHash())
                        .addString(report.applyStatus()).addString(report.applyError()).addUUID(connectionId)
                        .addUUID(keyId))
                .rowCount() > 0;
        return recorded ? ConnectionState.CURRENT : connectionState(id, connectionId, keyId);
    }

    /** {@code REVOKED} when the island no longer accepts the key, else whether the connection is still its own. */
    public ConnectionState connectionState(UUID id, UUID connectionId, UUID keyId) {
        return first(query("SELECT i.connection_id" + FROM_ISLAND + BY_ID + MAY_ACT + signedBy(2),
                Tuple.of(id, keyId)))
                .map(r -> connectionId.equals(r.getUUID("connection_id"))
                        ? ConnectionState.CURRENT
                        : ConnectionState.REPLACED)
                .orElse(ConnectionState.REVOKED);
    }

    /** The signing key in parameter {@code $n} is an unrevoked key of the service account of island {@code i}. */
    private static String signedBy(int n) {
        return " AND EXISTS (SELECT 1 FROM miot_iam.iam_service_account_key k WHERE k.id = $" + n
                + " AND k.service_account_id = i.service_account_id AND k.revoked_at IS NULL)";
    }

    public void revokeOpenTokens(UUID islandId) {
        query("UPDATE miot_trama.island_enrollment_token SET revoked_at = now()"
                + " WHERE island_id = $1 AND used_at IS NULL AND revoked_at IS NULL", Tuple.of(islandId));
    }

    /** Stores a token's hash; returns when it expires. */
    public Instant insertToken(UUID islandId, String tokenHash, Duration ttl, String actor) {
        return query("INSERT INTO miot_trama.island_enrollment_token"
                + " (island_id, token_hash, created_by, expires_at)"
                + " VALUES ($1, $2, $3, now() + make_interval(secs => $4::float8)) RETURNING expires_at",
                Tuple.of(islandId, tokenHash, actor, (double) ttl.toSeconds())).iterator().next()
                .getOffsetDateTime("expires_at").toInstant();
    }

    /** The island a token was made for, whatever the token's state; nothing is locked. */
    public Optional<UUID> tokenIsland(String tokenHash) {
        return first(query("SELECT island_id FROM miot_trama.island_enrollment_token WHERE token_hash = $1",
                Tuple.of(tokenHash))).map(r -> r.getUUID(ISLAND_ID));
    }

    /**
     * An unused, unexpired, unrevoked token of an island that exists in an active organization, locked until the
     * transaction ends. Lock the island first: every other change of the two locks them in that order.
     */
    public Optional<Token> openToken(String tokenHash) {
        return first(query("SELECT t.id, t.island_id FROM miot_trama.island_enrollment_token t"
                + " JOIN miot_trama.island i ON i.id = t.island_id"
                + " WHERE t.token_hash = $1 AND t.used_at IS NULL AND t.revoked_at IS NULL AND t.expires_at > now()"
                + " AND i.deleted_at IS NULL" + ACTIVE_ORGANIZATION + " FOR UPDATE OF t", Tuple.of(tokenHash)))
                .map(r -> new Token(r.getUUID("id"), r.getUUID(ISLAND_ID)));
    }

    public void useToken(UUID tokenId) {
        query("UPDATE miot_trama.island_enrollment_token SET used_at = now() WHERE id = $1", Tuple.of(tokenId));
    }

    public Map<UUID, PlanVersion> currentPlans(Collection<UUID> islandIds) {
        Map<UUID, PlanVersion> out = new HashMap<>();
        query("SELECT DISTINCT ON (island_id) island_id, number, document, created_at, created_by"
                + " FROM miot_trama.island_plan_version WHERE island_id = ANY($1)"
                + " ORDER BY island_id, number DESC", ids(islandIds))
                .forEach(r -> out.put(r.getUUID(ISLAND_ID), new PlanVersion(r.getInteger("number"),
                        r.getString("document"), instant(r, "created_at"), r.getString("created_by"))));
        return out;
    }

    public Optional<PlanVersion> currentPlan(UUID islandId) {
        return Optional.ofNullable(currentPlans(List.of(islandId)).get(islandId));
    }

    public void insertPlan(UUID islandId, int number, String document, String actor) {
        query("INSERT INTO miot_trama.island_plan_version (island_id, number, document, created_by)"
                + " VALUES ($1, $2, $3, $4)", Tuple.of(islandId, number, document, actor));
    }

    /** The ids among {@code requestIds} that a reported run carries. */
    public Set<UUID> reportedRequests(UUID islandId, Collection<UUID> requestIds) {
        Set<UUID> out = new HashSet<>();
        if (requestIds.isEmpty()) {
            return out;
        }
        query("SELECT DISTINCT request_id FROM miot_trama.island_run WHERE island_id = $1 AND request_id = ANY($2)",
                Tuple.tuple().addUUID(islandId).addArrayOfUUID(requestIds.toArray(UUID[]::new)))
                .forEach(r -> out.add(r.getUUID("request_id")));
        return out;
    }

    public Map<UUID, List<Connection>> connections(Collection<UUID> islandIds) {
        Map<UUID, List<Connection>> out = new HashMap<>();
        query("SELECT island_id, name, type, sealed, encryption_key_id, updated_at FROM miot_trama.island_connection"
                + " WHERE island_id = ANY($1) ORDER BY island_id, name", ids(islandIds))
                .forEach(r -> out.computeIfAbsent(r.getUUID(ISLAND_ID), k -> new ArrayList<>())
                        .add(new Connection(r.getString("name"), r.getString("type"), r.getString("sealed"),
                                r.getString(ENCRYPTION_KEY_ID), instant(r, "updated_at"))));
        return out;
    }

    public void putConnection(UUID islandId, Connection c, String actor) {
        query("""
                INSERT INTO miot_trama.island_connection (island_id, name, type, sealed, encryption_key_id, updated_by)
                VALUES ($1, $2, $3, $4, $5, $6)
                ON CONFLICT (island_id, name) DO UPDATE SET type = EXCLUDED.type, sealed = EXCLUDED.sealed,
                    encryption_key_id = EXCLUDED.encryption_key_id, updated_at = now(),
                    updated_by = EXCLUDED.updated_by""",
                Tuple.tuple().addUUID(islandId).addString(c.name()).addString(c.type()).addString(c.sealed())
                        .addString(c.encryptionKeyId()).addString(actor));
    }

    public boolean deleteConnection(UUID islandId, String name) {
        return query("DELETE FROM miot_trama.island_connection WHERE island_id = $1 AND name = $2",
                Tuple.of(islandId, name)).rowCount() > 0;
    }

    public Map<UUID, BoardServer> boardServers(Collection<UUID> islandIds) {
        Map<UUID, BoardServer> out = new HashMap<>();
        query("SELECT island_id, runner_id, sealed, encryption_key_id, updated_at FROM miot_trama.island_board_server"
                + " WHERE island_id = ANY($1)", ids(islandIds))
                .forEach(r -> out.put(r.getUUID(ISLAND_ID), new BoardServer(r.getString("runner_id"),
                        r.getString("sealed"), r.getString(ENCRYPTION_KEY_ID), instant(r, "updated_at"))));
        return out;
    }

    public void putBoardServer(UUID islandId, BoardServer b, String actor) {
        query("""
                INSERT INTO miot_trama.island_board_server (island_id, runner_id, sealed, encryption_key_id, updated_by)
                VALUES ($1, $2, $3, $4, $5)
                ON CONFLICT (island_id) DO UPDATE SET runner_id = EXCLUDED.runner_id, sealed = EXCLUDED.sealed,
                    encryption_key_id = EXCLUDED.encryption_key_id, updated_at = now(),
                    updated_by = EXCLUDED.updated_by""",
                Tuple.tuple().addUUID(islandId).addString(b.runnerId()).addString(b.sealed())
                        .addString(b.encryptionKeyId()).addString(actor));
    }

    public boolean deleteBoardServer(UUID islandId) {
        return query("DELETE FROM miot_trama.island_board_server WHERE island_id = $1", Tuple.of(islandId))
                .rowCount() > 0;
    }

    /** Stores the runs not stored yet; a run id already stored is skipped. */
    public void insertRuns(UUID islandId, List<Run> runs) {
        if (runs.isEmpty()) {
            return;
        }
        List<Tuple> batch = new ArrayList<>();
        for (Run r : runs) {
            batch.add(Tuple.tuple().addUUID(r.id()).addUUID(islandId).addString(r.recipe()).addUUID(r.requestId())
                    .addOffsetDateTime(odt(r.scheduledAt())).addOffsetDateTime(odt(r.startedAt()))
                    .addOffsetDateTime(odt(r.finishedAt())).addString(r.status()).addDouble(r.seconds())
                    .addLong(r.rowsRead()).addLong(r.bytesRead()).addString(r.sources()).addString(r.tables())
                    .addInteger(r.findingsOpen()).addString(r.error()));
        }
        try {
            PgTx.client(pool.get()).preparedQuery("""
                    INSERT INTO miot_trama.island_run (id, island_id, recipe, request_id, scheduled_at, started_at,
                        finished_at, status, seconds, rows_read, bytes_read, sources, tables, findings_open, error)
                    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::text::jsonb, $13::text::jsonb, $14,
                        $15::text::jsonb)
                    ON CONFLICT (id) DO NOTHING""").executeBatch(batch).await().atMost(TIMEOUT);
        } catch (PgException e) {
            PgTx.statementFailed();
            throw translate(e);
        }
    }

    /**
     * Newest first, by start then id. {@code before} null means from the newest; otherwise the runs after
     * ({@code before}, {@code beforeId}) in that order, or, with {@code beforeId} null, the runs that started before
     * {@code before}.
     */
    public List<Run> runs(UUID islandId, int limit, Instant before, UUID beforeId) {
        List<Run> out = new ArrayList<>();
        query("SELECT " + RUN_COLUMNS + " FROM miot_trama.island_run WHERE island_id = $1"
                + " AND ($2::timestamptz IS NULL OR (started_at, id) < ($2::timestamptz, $3::uuid))"
                + " ORDER BY started_at DESC, id DESC LIMIT $4",
                Tuple.tuple().addUUID(islandId).addOffsetDateTime(odt(before)).addUUID(beforeId).addInteger(limit))
                .forEach(r -> out.add(run(r)));
        return out;
    }

    public Map<UUID, Run> lastRuns(Collection<UUID> islandIds) {
        Map<UUID, Run> out = new LinkedHashMap<>();
        query("SELECT DISTINCT ON (island_id) " + RUN_COLUMNS + " FROM miot_trama.island_run"
                + " WHERE island_id = ANY($1) ORDER BY island_id, started_at DESC, id DESC", ids(islandIds))
                .forEach(r -> out.put(r.getUUID(ISLAND_ID), run(r)));
        return out;
    }

    /** Delivered to every pod's listener when the transaction commits. */
    public void notify(UUID islandId, String event, Map<String, Object> extra) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("island", islandId.toString());
        payload.put("event", event);
        payload.putAll(extra);
        query("SELECT pg_notify('" + CHANNEL + "', $1)", Tuple.of(json(payload)));
    }

    public void notify(UUID islandId, String event) {
        notify(islandId, event, Map.of());
    }

    private static Island island(Row r) {
        Buffer key = r.getBuffer("encryption_key");
        return new Island(r.getUUID("id"), r.getLong("organization_id"), r.getString("name"),
                r.getString("placement"), r.getString("status"), r.getUUID("service_account_id"),
                key == null ? null : IslandKeys.encodeKey(key.getBytes()), r.getString(ENCRYPTION_KEY_ID),
                instant(r, "enrolled_at"), r.getString("agent_version"), instant(r, "last_seen_at"),
                r.getString("transport"), r.getString("health"), r.getString("effective"), r.getString("applied_hash"),
                r.getString("apply_status"), r.getString("apply_error"), instant(r, "created_at"));
    }

    private static List<Island> islands(RowSet<Row> rows) {
        List<Island> out = new ArrayList<>();
        rows.forEach(r -> out.add(island(r)));
        return out;
    }

    private static Run run(Row r) {
        return new Run(r.getUUID("id"), r.getString("recipe"), r.getUUID("request_id"), instant(r, "scheduled_at"),
                instant(r, "started_at"), instant(r, "finished_at"), r.getString("status"), r.getDouble("seconds"),
                r.getLong("rows_read"), r.getLong("bytes_read"), r.getString("sources"), r.getString("tables"),
                r.getInteger("findings_open"), r.getString("error"));
    }

    private static OpampSession.State pollState(Row r) {
        UUID uid = r.getUUID("poll_instance_uid");
        Long capabilities = r.getLong("poll_capabilities");
        return new OpampSession.State(uid == null ? null : ByteString.copyFrom(ByteBuffer.allocate(16)
                .putLong(uid.getMostSignificantBits()).putLong(uid.getLeastSignificantBits()).array()),
                r.getLong("poll_sequence"), capabilities == null ? 0 : capabilities,
                Boolean.TRUE.equals(r.getBoolean("poll_status_reported")), bytes(r.getBuffer("poll_reported_hash")));
    }

    private static ByteString bytes(Buffer b) {
        return b == null ? ByteString.EMPTY : ByteString.copyFrom(b.getBytes());
    }

    private static Optional<Row> first(RowSet<Row> rows) {
        var it = rows.iterator();
        return it.hasNext() ? Optional.of(it.next()) : Optional.empty();
    }

    private static Tuple ids(Collection<UUID> ids) {
        return Tuple.tuple().addArrayOfUUID(ids.toArray(UUID[]::new));
    }

    private static Instant instant(Row r, String column) {
        OffsetDateTime t = r.getOffsetDateTime(column);
        return t == null ? null : t.toInstant();
    }

    private static OffsetDateTime odt(Instant t) {
        return t == null ? null : t.atOffset(ZoneOffset.UTC);
    }

    private static String json(Object value) {
        try {
            return JSON.writeValueAsString(value);
        } catch (JsonProcessingException e) {
            throw new IllegalArgumentException(e);
        }
    }

    private RowSet<Row> query(String sql, Tuple params) {
        try {
            return PgTx.client(pool.get()).preparedQuery(sql).execute(params).await().atMost(TIMEOUT);
        } catch (PgException e) {
            PgTx.statementFailed();
            throw translate(e);
        }
    }

    private static RuntimeException translate(PgException e) {
        if ("23505".equals(e.getSqlState()) && "ux_island_name".equals(e.getConstraint())) {
            return IslandRefused.conflict("name_taken", "Ya existe una isla con ese nombre.");
        }
        return PgTx.conflictOr(e);
    }
}
