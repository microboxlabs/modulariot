package com.microboxlabs.miot.trama.api;

import static org.awaitility.Awaitility.await;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.google.protobuf.ByteString;
import com.microboxlabs.miot.trama.service.IslandKeys;
import com.microboxlabs.miot.trama.service.IslandService;
import com.microboxlabs.miot.trama.store.PgIslandStore;
import io.quarkus.test.common.http.TestHTTPResource;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.junit.TestProfile;
import io.quarkus.websockets.next.BasicWebSocketConnector;
import io.quarkus.websockets.next.CloseReason;
import io.quarkus.websockets.next.WebSocketClientConnection;
import io.vertx.core.http.UpgradeRejectedException;
import io.vertx.mutiny.sqlclient.Pool;
import io.vertx.mutiny.sqlclient.Row;
import io.vertx.mutiny.sqlclient.SqlConnection;
import io.vertx.mutiny.sqlclient.Transaction;
import io.vertx.mutiny.sqlclient.Tuple;
import jakarta.inject.Inject;
import java.io.UncheckedIOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.UUID;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import opamp.proto.v1.Anyvalue;
import opamp.proto.v1.Opamp;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** The island endpoints and the OpAMP WebSocket on a real database. */
@QuarkusTest
@TestProfile(TramaTestProfile.class)
class IslandsApiTest {

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final String ORG = "trama-islands-test";
    private static final String OWNER = "owner@trama.example.test";
    private static final String MEMBER = "member@trama.example.test";
    private static final String BASE = "/api/v1/orgs/" + ORG + "/trama/islands";
    private static final String ENROLL = "/api/v1/trama/islands/enroll";
    private static final String ISLAND_RUNS = "/api/v1/trama/islands/runs";
    private static final String OPAMP = "/api/v1/trama/opamp";
    private static final String OPAMP_TYPE = "application/x-protobuf";
    private static final String CUSTOMER = "CUSTOMER_NETWORK";
    private static final String REVOKED = "1008 revoked";
    private static final String REPLACED = "1000 replaced";
    private static final String PLAN = """
            {"document": {"format": 1, "recipes": [{"recipe": "embudo-ventas", "connections": {"crm": "erp"},
             "schedule": {"every": "6h"}}], "limits": {"concurrentRuns": 1}, "serveTables": true}}""";
    private static final String SEALED = Base64.getEncoder().encodeToString(new byte[80]);
    private static final long ISLAND_CAPABILITIES = 0x1C07;

    @Inject
    Pool pool;

    @Inject
    IslandService islands;

    @TestHTTPResource("/")
    URI base;

    private final HttpClient http = HttpClient.newHttpClient();

    record Answer(int status, JsonNode body) {
        String code() {
            return body == null ? null : body.path("code").asText(null);
        }
    }

    /** The answer to an OpAMP POST; {@code reply} is null unless the body is protobuf. */
    record Polled(int status, String type, int length, Opamp.ServerToAgent reply) {
    }

    /** An enrolled island and the keys its agent holds. */
    record Enrolled(UUID id, UUID account, UUID keyId, KeyPair signing, KeyPair encryption) {
        String jwt() {
            return TestAuth.island(signing.getPrivate(), account, keyId);
        }
    }

    @BeforeEach
    void seed() {
        exec("INSERT INTO miot_core.organizations (slug, name, tenant_client_id, active, membership_source)"
                + " VALUES ('" + ORG + "', 'Bodegas del Sur', 'trama-test-client', true, 'NATIVE')"
                + " ON CONFLICT (slug) DO NOTHING");
        for (String[] m : new String[][] {{OWNER, "OWNER"}, {MEMBER, "MEMBER"}}) {
            exec("INSERT INTO miot_iam.iam_user (email) VALUES ('" + m[0] + "') ON CONFLICT DO NOTHING");
            exec("INSERT INTO miot_iam.iam_membership (organization_id, user_id, base_role)"
                    + " SELECT o.id, u.id, '" + m[1] + "' FROM miot_core.organizations o, miot_iam.iam_user u"
                    + " WHERE o.slug = '" + ORG + "' AND u.email = '" + m[0] + "' ON CONFLICT DO NOTHING");
        }
    }

    @AfterEach
    void clean() {
        exec("DELETE FROM miot_iam.iam_audit_event WHERE organization_id IN"
                + " (SELECT id FROM miot_core.organizations WHERE slug = '" + ORG + "')");
        exec("DELETE FROM miot_core.organizations WHERE slug = '" + ORG + "'");
    }

    @Test
    void aCustomerIslandEnrollsOnceWithItsToken() throws Exception {
        Answer created = call("POST", BASE, owner(), "{\"name\": \"Bodega Norte\", \"placement\": \"CUSTOMER_NETWORK\"}");
        assertEquals(201, created.status());
        assertEquals("PENDING", created.body().at("/island/status").asText());
        String token = created.body().at("/enrollment/token").asText();
        assertTrue(token.startsWith("mti_"));
        Instant expires = Instant.parse(created.body().at("/enrollment/expiresAt").asText());
        Instant week = Instant.now().plus(Duration.ofDays(7));
        assertTrue(expires.isAfter(week.minusSeconds(60)) && expires.isBefore(week.plusSeconds(60)), "7 days");
        String island = created.body().at("/island/id").asText();

        Answer plan = call("PUT", BASE + "/" + island + "/plan", owner(), PLAN);
        assertEquals(200, plan.status(), plan.body().toString());
        assertEquals(1, plan.body().path("number").asInt());

        KeyPair signing = TestAuth.generate("Ed25519");
        KeyPair encryption = TestAuth.generate("X25519");
        Answer enrolled = call("POST", ENROLL, null, enrollBody(token, signing, encryption));
        assertEquals(200, enrolled.status(), String.valueOf(enrolled.body()));
        assertEquals(island, enrolled.body().at("/island/id").asText());
        assertEquals("Bodega Norte", enrolled.body().at("/island/name").asText());
        assertEquals(ORG, enrolled.body().at("/organization/slug").asText());
        assertEquals("Bodegas del Sur", enrolled.body().at("/organization/name").asText());

        Answer again = call("POST", ENROLL, null, enrollBody(token, signing, encryption));
        assertEquals(401, again.status());
        assertEquals("enrollment_invalid", again.code());
        Answer badKey = call("POST", ENROLL, null, enrollBody(token, signing, encryption)
                .replace(TestAuth.raw(signing), "c2hvcnQ"));
        assertEquals(400, badKey.status());
        assertEquals("invalid_key", badKey.code());

        JsonNode view = call("GET", BASE + "/" + island, owner(), null).body();
        assertEquals("ENROLLED", view.path("status").asText());
        assertEquals(TestAuth.raw(encryption), view.path("encryptionKey").asText());
        assertEquals(IslandKeys.encryptionKeyId(IslandKeys.decodeKey(TestAuth.raw(encryption)).orElseThrow()),
                view.path("encryptionKeyId").asText());
        assertFalse(view.path("online").asBoolean());
    }

    @Test
    void anEnrolledIslandSyncsItsPlanOverOpamp() throws Exception {
        Enrolled e = enroll("Bodega Norte", CUSTOMER);
        String island = e.id().toString();
        call("PUT", BASE + "/" + island + "/plan", owner(), PLAN);
        String hash = call("GET", BASE + "/" + island, owner(), null).body().at("/plan/hash").asText();

        assertEquals(401, rejectedUpgrade(null));
        assertEquals(401, rejectedUpgrade(owner()));
        String apiKey = apiKey(e);
        assertEquals("invalid_runs", call("POST", ISLAND_RUNS, apiKey, "{\"runs\": []}").code(),
                "the API key signs in");
        assertEquals(401, rejectedUpgrade(apiKey), "an OpAMP connection needs the island's signing key");

        OpampClient client = connect(e);
        client.send(fullState(0, ByteString.EMPTY, Opamp.RemoteConfigStatuses.RemoteConfigStatuses_UNSET));
        Opamp.ServerToAgent first = client.next();
        assertEquals(0x7, first.getCapabilities());
        assertEquals(ByteString.copyFrom(OpampClient.bytes(client.instance)), first.getInstanceUid());
        assertEquals(hash, HexFormat.of().formatHex(first.getRemoteConfig().getConfigHash().toByteArray()));
        String planJson = first.getRemoteConfig().getConfig().getConfigMapMap().get("plan.json").getBody()
                .toStringUtf8();
        assertTrue(planJson.startsWith("{\"format\":1,\"number\":1,\"recipes\":[{\"recipe\":\"embudo-ventas\""),
                planJson);

        client.send(heartbeat(5));
        assertEquals(1, client.next().getFlags(), "a sequence gap asks for the full state");

        ByteString applied = first.getRemoteConfig().getConfigHash();
        client.send(fullState(6, applied, Opamp.RemoteConfigStatuses.RemoteConfigStatuses_APPLIED));
        assertFalse(client.next().hasRemoteConfig());

        JsonNode view = call("GET", BASE + "/" + island, owner(), null).body();
        assertTrue(view.path("online").asBoolean());
        assertEquals("0.1.0", view.path("version").asText());
        assertEquals(hash, view.at("/plan/appliedHash").asText());
        assertEquals("APPLIED", view.at("/plan/applyStatus").asText());
        assertTrue(view.at("/health/healthy").asBoolean());
        assertEquals("none", view.at("/effective/boardServer").asText());
        client.connection.closeAndAwait();
    }

    @Test
    void aConnectedIslandGetsItsConnectionsTheRestartAndTheRevocation() throws Exception {
        Enrolled e = enroll("Bodega Norte", CUSTOMER);
        String island = e.id().toString();
        call("PUT", BASE + "/" + island + "/plan", owner(), PLAN);
        OpampClient client = connect(e);
        client.send(fullState(0, ByteString.EMPTY, Opamp.RemoteConfigStatuses.RemoteConfigStatuses_UNSET));
        ByteString applied = client.next().getRemoteConfig().getConfigHash();
        client.send(fullState(1, applied, Opamp.RemoteConfigStatuses.RemoteConfigStatuses_APPLIED));
        client.next();

        String keyId = call("GET", BASE + "/" + island, owner(), null).body().path("encryptionKeyId").asText();
        Answer stale = call("PUT", BASE + "/" + island + "/connections/erp", owner(),
                "{\"type\": \"POSTGRESQL\", \"sealed\": \"" + SEALED + "\", \"encryptionKeyId\": \"0000000000000000\"}");
        assertEquals(409, stale.status());
        assertEquals("stale_key", stale.code());
        assertEquals(204, call("PUT", BASE + "/" + island + "/connections/erp", owner(),
                "{\"type\": \"POSTGRESQL\", \"sealed\": \"" + SEALED + "\", \"encryptionKeyId\": \"" + keyId + "\"}")
                .status());
        Opamp.ServerToAgent pushed = client.next();
        assertTrue(pushed.getRemoteConfig().getConfig().getConfigMapMap().get("connections.json").getBody()
                .toStringUtf8().contains("{\"name\":\"erp\",\"type\":\"POSTGRESQL\",\"sealed\":\"" + SEALED + "\"}"));
        assertNotEquals(applied, pushed.getRemoteConfig().getConfigHash());
        assertEquals(HexFormat.of().formatHex(pushed.getRemoteConfig().getConfigHash().toByteArray()),
                call("GET", BASE + "/" + island, owner(), null).body().at("/plan/hash").asText());

        assertEquals(202, call("POST", BASE + "/" + island + "/restart", owner(), null).status());
        assertEquals(Opamp.CommandType.CommandType_Restart, client.next().getCommand().getType());

        assertEquals(204, call("DELETE", BASE + "/" + island, owner(), null).status());
        CloseReason closed = client.closed.get(10, TimeUnit.SECONDS);
        assertEquals(1008, closed.getCode());
        assertEquals("revoked", closed.getMessage());
        assertEquals(401, call("POST", ISLAND_RUNS, e.jwt(), "{\"runs\": []}").status());
        assertEquals(404, call("GET", BASE + "/" + island, owner(), null).status());
    }

    @Test
    void runsAreStoredOnceAndListedNewestFirst() throws Exception {
        Enrolled e = enroll("Bodega Runs", CUSTOMER);
        String older = run("01940000-0000-7000-8000-000000000001", "2026-12-24T10:00:00Z", null);
        String newer = run("01940000-0000-7000-8000-000000000002", "2026-12-24T11:00:00Z", null);

        for (int i = 0; i < 2; i++) {
            assertEquals(204, call("POST", ISLAND_RUNS, e.jwt(),
                    "{\"runs\": [" + older + "," + newer + "]}").status());
        }
        Answer forbidden = call("POST", ISLAND_RUNS, owner(), "{\"runs\": [" + older + "]}");
        assertEquals(403, forbidden.status());
        assertEquals("island_required", forbidden.code());
        Answer invalid = call("POST", ISLAND_RUNS, e.jwt(), "{\"runs\": []}");
        assertEquals("invalid_runs", invalid.code());

        JsonNode runs = call("GET", BASE + "/" + e.id() + "/runs", owner(), null).body().path("items");
        assertEquals(2, runs.size());
        assertEquals("01940000-0000-7000-8000-000000000002", runs.get(0).path("id").asText());
        assertEquals(12.5, runs.get(0).path("seconds").asDouble());
        assertEquals("pedidos", runs.get(0).at("/tables/0/table").asText());
        assertEquals("source_failed", runs.get(0).at("/error/code").asText());
        JsonNode page = call("GET", BASE + "/" + e.id() + "/runs?limit=1&before=2026-12-24T11:00:00Z", owner(), null)
                .body().path("items");
        assertEquals(1, page.size());
        assertEquals("01940000-0000-7000-8000-000000000001", page.get(0).path("id").asText());
        assertEquals("invalid_request", call("GET", BASE + "/" + e.id() + "/runs?limit=201", owner(), null).code());
        assertEquals("01940000-0000-7000-8000-000000000002",
                call("GET", BASE + "/" + e.id(), owner(), null).body().at("/lastRun/id").asText());
    }

    @Test
    void runsThatStartTogetherPageByIdAndLoseTheirNulCharacters() throws Exception {
        Enrolled e = enroll("Bodega Turno Doble", CUSTOMER);
        String first = "01940000-0000-7000-8000-000000000011";
        String second = "01940000-0000-7000-8000-000000000012";
        String startedAt = "2026-12-24T12:00:00Z";
        String withNul = run(second, startedAt, null).replace("\"pedidos\"", "\"pedi\\u0000dos\"")
                .replace("\"stage\": \"source\"}", "\"stage\": \"source\", \"message\": \"sin\\u0000red\"}");
        assertEquals(204, call("POST", ISLAND_RUNS, e.jwt(),
                "{\"runs\": [" + run(first, startedAt, null) + "," + withNul + "]}").status());

        String runs = BASE + "/" + e.id() + "/runs?limit=1";
        JsonNode page = call("GET", runs, owner(), null).body().path("items");
        assertEquals(second, page.get(0).path("id").asText());
        assertEquals("pedidos", page.get(0).at("/tables/0/table").asText());
        assertEquals("sinred", page.get(0).at("/error/message").asText());
        JsonNode next = call("GET", runs + "&before=" + startedAt + "&beforeId=" + second, owner(), null).body()
                .path("items");
        assertEquals(1, next.size());
        assertEquals(first, next.get(0).path("id").asText());
        assertEquals(0, call("GET", runs + "&before=" + startedAt, owner(), null).body().path("items").size(),
                "before alone: the runs that started earlier");
        assertEquals("invalid_request", call("GET", runs + "&beforeId=" + second, owner(), null).code());
        assertEquals("invalid_request", call("GET", runs + "&before=" + startedAt + "&beforeId=uno", owner(), null)
                .code());
    }

    @Test
    void runRequestsAddToThePlanUntilTheirRunIsReported() throws Exception {
        Enrolled e = enroll("Bodega Pedidos", CUSTOMER);
        String path = BASE + "/" + e.id();
        assertEquals("no_plan", call("GET", path + "/plan", owner(), null).code());
        assertEquals("no_plan", call("POST", path + "/run-requests", owner(), "{\"recipe\": \"embudo-ventas\"}").code());
        Answer invalid = call("PUT", path + "/plan", owner(), "{\"document\": {\"recipes\": [{\"recipe\": \"A\"}]}}");
        assertEquals(400, invalid.status());
        assertEquals("invalid_plan", invalid.code());

        assertEquals(1, call("PUT", path + "/plan", owner(), PLAN).body().path("number").asInt());
        assertEquals("unknown_recipe", call("POST", path + "/run-requests", owner(), "{\"recipe\": \"otra\"}").code());
        Answer requested = call("POST", path + "/run-requests", owner(), "{\"recipe\": \"embudo-ventas\"}");
        assertEquals(202, requested.status());
        assertEquals(2, requested.body().path("number").asInt());
        String requestId = requested.body().path("requestId").asText();

        Answer current = call("GET", path + "/plan", owner(), null);
        assertEquals(2, current.body().path("number").asInt());
        assertEquals(2, current.body().at("/document/number").asInt());
        assertEquals(requestId, current.body().at("/document/requests/0/id").asText());
        assertEquals(OWNER, current.body().path("createdBy").asText());
        assertEquals(current.body().path("hash").asText(),
                call("GET", path, owner(), null).body().at("/plan/hash").asText());

        call("PUT", path + "/plan", owner(), PLAN);
        assertEquals(requestId, call("GET", path + "/plan", owner(), null).body().at("/document/requests/0/id")
                .asText(), "a new version keeps the pending request");
        call("POST", ISLAND_RUNS, e.jwt(),
                "{\"runs\": [" + run(UUID.randomUUID().toString(), "2026-12-24T11:00:00Z", requestId) + "]}");
        assertEquals(4, call("PUT", path + "/plan", owner(), PLAN).body().path("number").asInt());
        assertEquals(0, call("GET", path + "/plan", owner(), null).body().at("/document/requests").size(),
                "a request with a reported run is dropped");
    }

    @Test
    void aSecondEnrollmentClosesTheConnectionOfTheOldKeyOnly() throws Exception {
        Enrolled first = enroll("Bodega Sur", CUSTOMER);
        OpampClient old = connect(first);
        old.send(fullState(0, ByteString.EMPTY, Opamp.RemoteConfigStatuses.RemoteConfigStatuses_UNSET));
        old.next();

        Enrolled second = enrollAgain(first);
        assertEquals(first.account(), second.account(), "the same service account");
        assertNotEquals(first.keyId(), second.keyId());
        assertEquals(REVOKED, reason(old), "closed before the new install connects");
        assertEquals(401, call("POST", ISLAND_RUNS, first.jwt(), "{\"runs\": []}").status());

        OpampClient replacement = connect(second);
        replacement.send(fullState(0, ByteString.EMPTY, Opamp.RemoteConfigStatuses.RemoteConfigStatuses_UNSET));
        assertEquals(0x7, replacement.next().getCapabilities());
        notice(first.id(), "{\"event\": \"revoked\", \"keys\": [\"" + first.keyId() + "\"]}");
        assertEquals(202, call("POST", BASE + "/" + first.id() + "/restart", owner(), null).status());
        assertEquals(Opamp.CommandType.CommandType_Restart, replacement.next().getCommand().getType(),
                "a late notice for the old key leaves the new connection open");
        assertFalse(replacement.closed.isDone());
        replacement.connection.closeAndAwait();
    }

    @Test
    void aRemovalThatCommitsWhileTheConnectionOpensClosesIt() throws Exception {
        Enrolled e = enroll("Bodega Este", CUSTOMER);
        SqlConnection removal = pool.getConnectionAndAwait();
        try {
            Transaction tx = removal.beginAndAwait();
            removal.preparedQuery("UPDATE miot_trama.island SET deleted_at = now() WHERE id = $1")
                    .executeAndAwait(Tuple.of(e.id()));
            CompletableFuture<OpampClient> opening = CompletableFuture.supplyAsync(() -> connect(e));
            awaitALockWait();
            tx.commitAndAwait();
            assertEquals(REVOKED, reason(opening.get(10, TimeUnit.SECONDS)));
        } finally {
            removal.closeAndAwait();
        }
    }

    @Test
    void aConnectionThatIsNoLongerTheIslandsCurrentOneCloses() throws Exception {
        Enrolled e = enroll("Bodega Oeste", CUSTOMER);
        String otherConnection = "UPDATE miot_trama.island SET connection_id = gen_random_uuid() WHERE id = '"
                + e.id() + "'";
        assertEquals(REPLACED, cutOff(e, otherConnection), "at its next message");

        OpampClient client = connect(e);
        client.send(fullState(0, ByteString.EMPTY, Opamp.RemoteConfigStatuses.RemoteConfigStatuses_UNSET));
        client.next();
        exec(otherConnection);
        assertEquals(202, call("POST", BASE + "/" + e.id() + "/restart", owner(), null).status());
        assertEquals(REPLACED, reason(client), "instead of the restart command");
        assertTrue(client.messages.isEmpty());

        OpampClient quiet = connect(e);
        quiet.send(fullState(0, ByteString.EMPTY, Opamp.RemoteConfigStatuses.RemoteConfigStatuses_UNSET));
        quiet.next();
        exec(otherConnection);
        notice(e.id(), "{\"event\": \"connected\", \"connection\": \"" + UUID.randomUUID() + "\"}");
        assertEquals(REPLACED, reason(quiet), "a connection opened on another pod");
    }

    @Test
    void aDisabledOrDeletedServiceAccountOrAnInactiveOrganizationCutsTheIslandOff() throws Exception {
        Enrolled disabled = enroll("Bodega Uno", CUSTOMER);
        assertEquals(REVOKED, cutOff(disabled, "UPDATE miot_iam.iam_service_account SET disabled = true WHERE id = '"
                + disabled.account() + "'"));
        Enrolled deleted = enroll("Bodega Dos", CUSTOMER);
        assertEquals(REVOKED, cutOff(deleted, "DELETE FROM miot_iam.iam_service_account WHERE id = '"
                + deleted.account() + "'"));

        Enrolled inactive = enroll("Bodega Tres", CUSTOMER);
        String token = call("POST", BASE + "/" + inactive.id() + "/enrollment", owner(), null).body().path("token")
                .asText();
        assertEquals(REVOKED, cutOff(inactive, "UPDATE miot_core.organizations SET active = false WHERE slug = '"
                + ORG + "'"));
        assertEquals(401, rejectedUpgrade(inactive.jwt()));
        Answer enrollment = call("POST", ENROLL, null,
                enrollBody(token, TestAuth.generate("Ed25519"), TestAuth.generate("X25519")));
        assertEquals(401, enrollment.status());
        assertEquals("enrollment_invalid", enrollment.code());
    }

    @Test
    void aReportOver256KiBInOneFrameIsStoredAndValuesTheRowCannotHoldAreLeftOut() throws Exception {
        Enrolled e = enroll("Bodega Grande", CUSTOMER);
        call("PUT", BASE + "/" + e.id() + "/plan", owner(), PLAN);
        OpampClient client = connect(e);
        String head = "{\"format\":1,\"plan\":1,\"boardServer\":\"none\",\"nota\":\"";
        String note = "x".repeat(256 * 1024 - head.length() - 2);
        Opamp.AgentToServer large = fullState(0, ByteString.EMPTY,
                Opamp.RemoteConfigStatuses.RemoteConfigStatuses_UNSET).toBuilder()
                .setEffectiveConfig(effective(head + note + "\"}")).build();
        assertTrue(large.getSerializedSize() > 256 * 1024);
        client.send(large);
        assertEquals(0x7, client.next().getCapabilities());
        assertEquals(note, call("GET", BASE + "/" + e.id(), owner(), null).body().at("/effective/nota").asText());

        Opamp.AgentToServer.Builder odd = fullState(1, ByteString.copyFrom(new byte[40]),
                Opamp.RemoteConfigStatuses.RemoteConfigStatuses_APPLIED).toBuilder();
        odd.getAgentDescriptionBuilder().setIdentifyingAttributes(1, attribute("service.version", "1".repeat(101)));
        client.send(odd.build());
        assertEquals(0x7, client.next().getCapabilities(), "answered after the report was stored");
        JsonNode view = call("GET", BASE + "/" + e.id(), owner(), null).body();
        assertEquals("0.1.0", view.path("version").asText());
        assertEquals("APPLIED", view.at("/plan/applyStatus").asText());
        assertNull(view.at("/plan/appliedHash").asText(null));
        client.connection.closeAndAwait();
    }

    @Test
    void theConfigSentToTheIslandLeavesOutExpiredAndReportedRequests() throws Exception {
        Enrolled e = enroll("Bodega Turnos", CUSTOMER);
        String path = BASE + "/" + e.id();
        call("PUT", path + "/plan", owner(), PLAN);
        String reported = requestRun(path, "embudo-ventas");
        String pending = requestRun(path, "embudo-ventas");
        exec("UPDATE miot_trama.island_plan_version SET document = replace(document, '\"requests\":[',"
                + " '\"requests\":[{\"id\":\"" + UUID.randomUUID() + "\",\"recipe\":\"embudo-ventas\","
                + "\"at\":\"2026-12-01T00:00:00Z\"},') WHERE island_id = '" + e.id() + "' AND number = 3");
        call("POST", ISLAND_RUNS, e.jwt(), "{\"runs\": [" + run(UUID.randomUUID().toString(),
                "2026-12-24T11:00:00Z", reported) + "]}");

        OpampClient client = connect(e);
        client.send(fullState(0, ByteString.EMPTY, Opamp.RemoteConfigStatuses.RemoteConfigStatuses_UNSET));
        JsonNode plan = JSON.readTree(client.next().getRemoteConfig().getConfig().getConfigMapMap().get("plan.json")
                .getBody().toStringUtf8());
        assertEquals(4, plan.path("number").asInt());
        assertEquals(1, plan.path("requests").size());
        assertEquals(pending, plan.at("/requests/0/id").asText());
        Answer current = call("GET", path + "/plan", owner(), null);
        assertEquals(4, current.body().path("number").asInt());
        assertEquals("trama-platform", current.body().path("createdBy").asText());
        client.connection.closeAndAwait();
    }

    @Test
    void aNewPlanKeepsOnlyTheRequestsOfItsRecipesAndTheDigitsOfItsNumbers() throws Exception {
        Enrolled e = enroll("Bodega Recetas", CUSTOMER);
        String path = BASE + "/" + e.id();
        call("PUT", path + "/plan", owner(),
                PLAN.replace("}], \"limits\"", "}, {\"recipe\": \"inventario\"}], \"limits\""));
        String kept = requestRun(path, "embudo-ventas");
        requestRun(path, "inventario");

        String numbers = PLAN.replace("\"connections\"",
                "\"parameters\": {\"umbral\": 1.0, \"monto\": 12345678901234567.89}, \"connections\"");
        assertEquals(200, call("PUT", path + "/plan", owner(), numbers).status());
        JsonNode requests = call("GET", path + "/plan", owner(), null).body().at("/document/requests");
        assertEquals(1, requests.size());
        assertEquals(kept, requests.get(0).path("id").asText());
        String stored = row("SELECT document FROM miot_trama.island_plan_version WHERE island_id = '" + e.id()
                + "' ORDER BY number DESC LIMIT 1").getString(0);
        assertTrue(stored.contains("\"parameters\":{\"umbral\":1.0,\"monto\":12345678901234567.89}"), stored);
    }

    @Test
    void anEnrollmentWaitsForTheIslandAndThenFindsItsTokenRevoked() throws Exception {
        Answer created = call("POST", BASE, owner(),
                "{\"name\": \"Bodega Lenta\", \"placement\": \"" + CUSTOMER + "\"}");
        UUID island = UUID.fromString(created.body().at("/island/id").asText());
        String body = enrollBody(created.body().at("/enrollment/token").asText(), TestAuth.generate("Ed25519"),
                TestAuth.generate("X25519"));
        SqlConnection holder = pool.getConnectionAndAwait();
        try {
            Transaction tx = holder.beginAndAwait();
            holder.preparedQuery("SELECT id FROM miot_trama.island WHERE id = $1 FOR UPDATE")
                    .executeAndAwait(Tuple.of(island));
            CompletableFuture<Answer> enrollment = callLater("POST", ENROLL, null, body);
            awaitALockWait();
            holder.preparedQuery("UPDATE miot_trama.island_enrollment_token SET revoked_at = now()"
                    + " WHERE island_id = $1").executeAndAwait(Tuple.of(island));
            tx.commitAndAwait();
            Answer answer = enrollment.get(20, TimeUnit.SECONDS);
            assertEquals(401, answer.status());
            assertEquals("enrollment_invalid", answer.code());
        } finally {
            holder.closeAndAwait();
        }
    }

    @Test
    void accessAndPlacements() throws Exception {
        assertEquals(403, call("GET", BASE, member(), null).status());

        Answer managed = call("POST", BASE, owner(), "{\"name\": \"Nube\", \"placement\": \"MICROBOXLABS_CLOUD\"}");
        assertEquals(201, managed.status());
        assertTrue(managed.body().path("enrollment").isNull());
        String id = managed.body().at("/island/id").asText();
        assertEquals("managed_install", call("POST", BASE + "/" + id + "/enrollment", owner(), null).code());
        assertEquals("name_taken",
                call("POST", BASE, owner(), "{\"name\": \"nube\", \"placement\": \"CUSTOMER_NETWORK\"}").code());
        assertEquals("invalid_request",
                call("POST", BASE, owner(), "{\"name\": \"Otra\", \"placement\": \"LAPTOP\"}").code());
        assertEquals("not_found", call("GET", BASE + "/" + UUID.randomUUID(), owner(), null).code());

        String staffList = "/api/v1/platform/trama/islands?placement=MICROBOXLABS_CLOUD&status=PENDING";
        assertEquals("platform_owner_required", call("GET", staffList, owner(), null).code());
        JsonNode items = call("GET", staffList, staff(), null).body().path("items");
        JsonNode mine = null;
        for (JsonNode item : items) {
            if (item.at("/island/id").asText().equals(id)) {
                mine = item;
            }
        }
        assertNotNull(mine);
        assertEquals(ORG, mine.at("/organization/slug").asText());

        String staffEnrollment = "/api/v1/platform/orgs/" + ORG + "/trama/islands/" + id + "/enrollment";
        assertEquals("platform_owner_required", call("POST", staffEnrollment, owner(), null).code());
        Answer token = call("POST", staffEnrollment, staff(), null);
        assertEquals(201, token.status());
        KeyPair signing = TestAuth.generate("Ed25519");
        assertEquals(200, call("POST", ENROLL, null,
                enrollBody(token.body().path("token").asText(), signing, TestAuth.generate("X25519"))).status());

        String customer = call("POST", BASE, owner(), "{\"name\": \"Planta\", \"placement\": \"CUSTOMER_NETWORK\"}")
                .body().at("/island/id").asText();
        assertEquals("customer_install", call("POST", "/api/v1/platform/orgs/" + ORG + "/trama/islands/" + customer
                + "/enrollment", staff(), null).code());
        assertEquals(2, call("GET", BASE, owner(), null).body().path("items").size());
    }

    @Test
    void anIslandWhoseProxyBlocksWebSocketPollsOverHttp() throws Exception {
        Enrolled e = enroll("Bodega Proxy", CUSTOMER);
        String island = BASE + "/" + e.id();
        call("PUT", island + "/plan", owner(), PLAN);
        JsonNode before = call("GET", island, owner(), null).body();
        assertTrue(before.path("transport").isNull());
        String hash = before.at("/plan/hash").asText();

        Polled first = poll(e, fullState(0, ByteString.EMPTY, Opamp.RemoteConfigStatuses.RemoteConfigStatuses_UNSET));
        assertEquals(200, first.status());
        assertEquals(OPAMP_TYPE, first.type());
        assertEquals(0x7, first.reply().getCapabilities());
        assertEquals(0, first.reply().getFlags());
        assertEquals(ByteString.copyFrom(OpampClient.bytes(OpampClient.INSTANCE)), first.reply().getInstanceUid());
        ByteString sent = first.reply().getRemoteConfig().getConfigHash();
        assertEquals(hash, HexFormat.of().formatHex(sent.toByteArray()));

        Opamp.ServerToAgent lost = poll(e, fullState(1, ByteString.EMPTY,
                Opamp.RemoteConfigStatuses.RemoteConfigStatuses_UNSET)).reply();
        assertEquals(0, lost.getFlags());
        assertEquals(sent, lost.getRemoteConfig().getConfigHash(), "the island did not report it: the reply was lost");

        Opamp.ServerToAgent applied = poll(e, fullState(2, sent,
                Opamp.RemoteConfigStatuses.RemoteConfigStatuses_APPLIED)).reply();
        assertFalse(applied.hasRemoteConfig());
        Opamp.ServerToAgent next = poll(e, heartbeat(3)).reply();
        assertEquals(0, next.getFlags());
        assertFalse(next.hasRemoteConfig());

        Opamp.ServerToAgent gap = poll(e, heartbeat(7)).reply();
        assertEquals(1, gap.getFlags(), "a sequence gap asks for the full state");
        assertFalse(gap.hasRemoteConfig());
        assertEquals(1, poll(e, heartbeat(8).toBuilder().setInstanceUid(ByteString.copyFrom(new byte[16])).build())
                .reply().getFlags(), "a new instance uid");

        exec("UPDATE miot_trama.island SET poll_sequence = 40, poll_instance_uid = '" + OpampClient.INSTANCE
                + "' WHERE id = '" + e.id() + "'");
        assertEquals(0, poll(e, heartbeat(41)).reply().getFlags(), "the next request continues from the stored state");

        JsonNode view = call("GET", island, owner(), null).body();
        assertTrue(view.path("online").asBoolean());
        assertEquals("http", view.path("transport").asText());
        assertEquals("0.1.0", view.path("version").asText());
        assertEquals(hash, view.at("/plan/appliedHash").asText());
        assertEquals("APPLIED", view.at("/plan/applyStatus").asText());
    }

    @Test
    void anHttpPollNeedsAnEnrolledIslandSigningWithItsKeyAndOneBareMessage() throws Exception {
        Enrolled e = enroll("Bodega Cortafuegos", CUSTOMER);
        byte[] message = fullState(0, ByteString.EMPTY, Opamp.RemoteConfigStatuses.RemoteConfigStatuses_UNSET)
                .toByteArray();
        for (String caller : new String[] {null, owner(), apiKey(e)}) {
            Polled refused = poll(caller, OPAMP_TYPE, message);
            assertEquals(401, refused.status());
            assertEquals(0, refused.length());
        }
        assertEquals(415, poll(e.jwt(), "application/json", message).status());
        assertEquals(413, poll(e.jwt(), OPAMP_TYPE, new byte[1024 * 1024 + 1]).status());
        assertEquals(413, poll(e.jwt(), OPAMP_TYPE, new byte[3 * 1024 * 1024]).status(), "read up to the limit");

        Polled garbage = poll(e.jwt(), OPAMP_TYPE, new byte[] {(byte) 0xff, 0x01});
        assertEquals(400, garbage.status());
        assertEquals(Opamp.ServerErrorResponseType.ServerErrorResponseType_BadRequest,
                garbage.reply().getErrorResponse().getType());
        byte[] framed = new byte[message.length + 1];
        System.arraycopy(message, 0, framed, 1, message.length);
        assertEquals(400, poll(e.jwt(), OPAMP_TYPE, framed).status(), "a body with the WebSocket header byte");
        Polled shortUid = poll(e, heartbeat(0).toBuilder().setInstanceUid(ByteString.copyFrom(new byte[3])).build());
        assertEquals(400, shortUid.status());
        assertEquals("instance_uid must have 16 bytes", shortUid.reply().getErrorResponse().getErrorMessage());
        assertTrue(call("GET", BASE + "/" + e.id(), owner(), null).body().path("lastSeenAt").isNull());

        Enrolled again = enrollAgain(e);
        assertEquals(401, poll(e.jwt(), OPAMP_TYPE, message).status(), "a revoked key");
        assertEquals(200, poll(again.jwt(), OPAMP_TYPE, message).status());
        exec("UPDATE miot_iam.iam_service_account SET disabled = true WHERE id = '" + again.account() + "'");
        assertEquals(401, poll(again.jwt(), OPAMP_TYPE, message).status(), "a disabled service account");
    }

    @Test
    void theLastConnectionWinsAcrossWebSocketAndHttp() throws Exception {
        Enrolled e = enroll("Bodega Mixta", CUSTOMER);
        String island = BASE + "/" + e.id();
        OpampClient webSocket = connect(e);
        webSocket.send(fullState(0, ByteString.EMPTY, Opamp.RemoteConfigStatuses.RemoteConfigStatuses_UNSET));
        webSocket.next();
        assertEquals("websocket", call("GET", island, owner(), null).body().path("transport").asText());

        assertEquals(200, poll(e, fullState(1, ByteString.EMPTY,
                Opamp.RemoteConfigStatuses.RemoteConfigStatuses_UNSET)).status());
        assertEquals(REPLACED, reason(webSocket));
        assertEquals("http", call("GET", island, owner(), null).body().path("transport").asText());

        OpampClient back = connect(e);
        back.send(fullState(2, ByteString.EMPTY, Opamp.RemoteConfigStatuses.RemoteConfigStatuses_UNSET));
        assertEquals(0x7, back.next().getCapabilities());
        assertEquals("websocket", call("GET", island, owner(), null).body().path("transport").asText());
        back.connection.closeAndAwait();
    }

    @Test
    void aRestartRequestedBetweenPollsGoesInTheNextReplyOnce() throws Exception {
        Enrolled e = enroll("Bodega Reinicio", CUSTOMER);
        poll(e, fullState(0, ByteString.EMPTY, Opamp.RemoteConfigStatuses.RemoteConfigStatuses_UNSET));
        assertEquals(202, call("POST", BASE + "/" + e.id() + "/restart", owner(), null).status());

        Opamp.ServerToAgent restart = poll(e, heartbeat(1)).reply();
        assertEquals(Opamp.ServerToAgent.newBuilder().setInstanceUid(restart.getInstanceUid()).setCapabilities(0x7)
                .setCommand(Opamp.ServerToAgentCommand.newBuilder()
                        .setType(Opamp.CommandType.CommandType_Restart)).build(), restart, "the command alone");
        assertFalse(poll(e, heartbeat(2)).reply().hasCommand(), "once");
    }

    @Test
    void onlyTheCurrentConnectionSignedWithItsKeyTakesARestart() throws Exception {
        Enrolled e = enroll("Bodega Relevo", CUSTOMER);
        poll(e, fullState(0, ByteString.EMPTY, Opamp.RemoteConfigStatuses.RemoteConfigStatuses_UNSET));
        assertEquals(202, call("POST", BASE + "/" + e.id() + "/restart", owner(), null).status());
        UUID polls = IslandService.pollConnection(e.id());
        UUID other = UUID.fromString("01940000-0000-7000-8000-0000000000cc");

        assertFalse(islands.takeRestart(e.id(), other, e.keyId()), "a replaced connection");
        assertFalse(islands.takeRestart(e.id(), polls, other), "another key");
        assertTrue(restartWaits(e));
        assertTrue(islands.takeRestart(e.id(), polls, e.keyId()));
        assertFalse(restartWaits(e));
    }

    @Test
    void aRestartRequestedOverHttpReachesTheIslandAfterItReconnectsByWebSocket() throws Exception {
        Enrolled e = enroll("Bodega Vuelta", CUSTOMER);
        poll(e, fullState(0, ByteString.EMPTY, Opamp.RemoteConfigStatuses.RemoteConfigStatuses_UNSET));
        assertEquals(202, call("POST", BASE + "/" + e.id() + "/restart", owner(), null).status());

        OpampClient client = connect(e);
        client.send(fullState(1, ByteString.EMPTY, Opamp.RemoteConfigStatuses.RemoteConfigStatuses_UNSET));
        Opamp.ServerToAgent first = client.next();
        assertEquals(Opamp.CommandType.CommandType_Restart, first.getCommand().getType(), "the first reply");
        assertFalse(first.hasRemoteConfig(), "the command alone");
        client.send(heartbeat(2));
        assertFalse(client.next().hasCommand(), "once");
        assertFalse(restartWaits(e));

        assertFalse(poll(e, heartbeat(3)).reply().hasCommand(), "nor again over HTTP");
        assertEquals(REPLACED, reason(client));
    }

    @Test
    void aRestartRequestedWhileTheIslandIsAwayWaitsForItsNextConnection() throws Exception {
        Enrolled e = enroll("Bodega Ausente", CUSTOMER);
        OpampClient gone = connect(e);
        gone.send(fullState(0, ByteString.EMPTY, Opamp.RemoteConfigStatuses.RemoteConfigStatuses_UNSET));
        gone.next();
        gone.connection.closeAndAwait();
        assertEquals(202, call("POST", BASE + "/" + e.id() + "/restart", owner(), null).status());

        Opamp.ServerToAgent polled = poll(e, heartbeat(1)).reply();
        assertEquals(Opamp.CommandType.CommandType_Restart, polled.getCommand().getType());
    }

    @Test
    void anHttpDisconnectChangesNothingAsAClosedWebSocketDoes() throws Exception {
        Enrolled e = enroll("Bodega Cierre", CUSTOMER);
        poll(e, fullState(0, ByteString.EMPTY, Opamp.RemoteConfigStatuses.RemoteConfigStatuses_UNSET));
        assertEquals(202, call("POST", BASE + "/" + e.id() + "/restart", owner(), null).status());
        String before = pollRow(e);

        Opamp.AgentToServer bye = heartbeat(1).toBuilder().setAgentDisconnect(Opamp.AgentDisconnect.newBuilder())
                .build();
        Polled answer = poll(e, bye);
        assertEquals(200, answer.status());
        assertEquals(Opamp.ServerToAgent.newBuilder().setInstanceUid(bye.getInstanceUid()).build(), answer.reply());
        assertEquals(before, pollRow(e), "not seen, not stored, the restart still waits");

        OpampClient client = connect(e);
        client.send(fullState(1, ByteString.EMPTY, Opamp.RemoteConfigStatuses.RemoteConfigStatuses_UNSET));
        assertTrue(client.next().hasCommand(), "the restart the disconnect left");
        assertEquals(200, poll(e, bye).status());
        client.send(heartbeat(2));
        client.next();
        assertFalse(client.closed.isDone(), "the disconnect does not claim the island");
        assertEquals("websocket", call("GET", BASE + "/" + e.id(), owner(), null).body().path("transport").asText());
        client.connection.closeAndAwait();
    }

    @Test
    void aRestartWaitingOverTwoMinutesIsDroppedOnBothTransports() throws Exception {
        Enrolled e = enroll("Bodega Tarde", CUSTOMER);
        String backdate = "UPDATE miot_trama.island SET restart_requested_at = now() - interval '121 seconds'"
                + " WHERE id = '" + e.id() + "'";
        poll(e, fullState(0, ByteString.EMPTY, Opamp.RemoteConfigStatuses.RemoteConfigStatuses_UNSET));
        exec(backdate);
        assertFalse(poll(e, heartbeat(1)).reply().hasCommand());
        assertFalse(restartWaits(e));

        OpampClient client = connect(e);
        client.send(fullState(2, ByteString.EMPTY, Opamp.RemoteConfigStatuses.RemoteConfigStatuses_UNSET));
        client.next();
        exec(backdate);
        client.send(heartbeat(3));
        assertFalse(client.next().hasCommand());
        assertFalse(restartWaits(e));
        client.connection.closeAndAwait();
    }

    @Test
    void aRestartWhoseNoticeIsLostGoesInTheNextWebSocketReplyOnce() throws Exception {
        Enrolled e = enroll("Bodega Aviso", CUSTOMER);
        OpampClient client = connect(e);
        client.send(fullState(0, ByteString.EMPTY, Opamp.RemoteConfigStatuses.RemoteConfigStatuses_UNSET));
        client.next();
        exec("UPDATE miot_trama.island SET restart_requested_at = now() WHERE id = '" + e.id() + "'");

        client.send(heartbeat(1));
        assertEquals(Opamp.CommandType.CommandType_Restart, client.next().getCommand().getType());
        client.send(heartbeat(2));
        assertFalse(client.next().hasCommand(), "once");
        assertFalse(restartWaits(e));
        client.connection.closeAndAwait();
    }

    @Test
    void theIslandsApiAnswersCorsForTheProductPages() throws Exception {
        String island = call("POST", BASE, owner(), "{\"name\": \"Bodega Web\", \"placement\": \"" + CUSTOMER + "\"}")
                .body().at("/island/id").asText();
        HttpResponse<String> preflight = http.send(HttpRequest.newBuilder(base.resolve(BASE + "/" + island + "/plan"))
                .method("OPTIONS", HttpRequest.BodyPublishers.noBody())
                .header("Origin", TramaTestProfile.ORIGIN).header("Access-Control-Request-Method", "PUT")
                .header("Access-Control-Request-Headers", "authorization, content-type").build(),
                HttpResponse.BodyHandlers.ofString());
        assertEquals(204, preflight.statusCode());
        assertEquals(TramaTestProfile.ORIGIN,
                preflight.headers().firstValue("Access-Control-Allow-Origin").orElse(null));
        assertEquals("GET, POST, PUT, DELETE",
                preflight.headers().firstValue("Access-Control-Allow-Methods").orElse(null));

        for (String origin : new String[] {TramaTestProfile.ORIGIN, "https://evil.example.test"}) {
            HttpResponse<String> list = http.send(HttpRequest.newBuilder(base.resolve(BASE)).GET()
                    .header("Origin", origin).header("Authorization", owner()).build(),
                    HttpResponse.BodyHandlers.ofString());
            assertEquals(200, list.statusCode());
            assertEquals(origin.equals(TramaTestProfile.ORIGIN) ? origin : null,
                    list.headers().firstValue("Access-Control-Allow-Origin").orElse(null));
        }
    }

    private boolean restartWaits(Enrolled island) {
        return row("SELECT restart_requested_at IS NOT NULL FROM miot_trama.island WHERE id = '" + island.id() + "'")
                .getBoolean(0);
    }

    /** What an HTTP poll stores on the island row. */
    private String pollRow(Enrolled island) {
        return row("SELECT concat_ws('|', last_seen_at, connection_id, transport, poll_sequence,"
                + " restart_requested_at IS NOT NULL) FROM miot_trama.island WHERE id = '" + island.id() + "'")
                .getString(0);
    }

    /** A new enrollment of the island, with new keys. */
    private Enrolled enrollAgain(Enrolled island) throws Exception {
        String token = call("POST", BASE + "/" + island.id() + "/enrollment", owner(), null).body().path("token")
                .asText();
        KeyPair signing = TestAuth.generate("Ed25519");
        KeyPair encryption = TestAuth.generate("X25519");
        JsonNode body = call("POST", ENROLL, null, enrollBody(token, signing, encryption)).body();
        return new Enrolled(island.id(), UUID.fromString(body.path("serviceAccountId").asText()),
                UUID.fromString(body.path("keyId").asText()), signing, encryption);
    }

    /** An API key of the island's service account. */
    private String apiKey(Enrolled island) {
        String secret = "s".repeat(40);
        exec("INSERT INTO miot_iam.iam_api_key (service_account_id, key_id, secret_hash, name) VALUES ('"
                + island.account() + "', 'islaapikey01', encode(sha256('" + secret + "'::bytea), 'hex'), 'isla')");
        return "Bearer miot_sk_islaapikey01_" + secret;
    }

    private String requestRun(String islandPath, String recipe) throws Exception {
        return call("POST", islandPath + "/run-requests", owner(), "{\"recipe\": \"" + recipe + "\"}").body()
                .path("requestId").asText();
    }

    /** Connects the island, applies {@code change} to the database and sends a heartbeat: how the connection closed. */
    private String cutOff(Enrolled island, String change) throws Exception {
        OpampClient client = connect(island);
        client.send(fullState(0, ByteString.EMPTY, Opamp.RemoteConfigStatuses.RemoteConfigStatuses_UNSET));
        client.next();
        exec(change);
        client.send(heartbeat(1));
        return reason(client);
    }

    private static String reason(OpampClient client) throws Exception {
        CloseReason closed = client.closed.get(10, TimeUnit.SECONDS);
        return closed.getCode() + " " + closed.getMessage();
    }

    private void notice(UUID island, String event) {
        exec("SELECT pg_notify('" + PgIslandStore.CHANNEL + "', '{\"island\": \"" + island + "\", "
                + event.substring(1) + "')");
    }

    /** Waits until a statement of this database waits for a row lock. */
    private void awaitALockWait() {
        await().atMost(Duration.ofSeconds(10)).pollInterval(Duration.ofMillis(20))
                .until(() -> row("SELECT count(*) FROM pg_stat_activity WHERE datname = current_database()"
                        + " AND wait_event_type = 'Lock'").getLong(0) > 0);
    }

    private Enrolled enroll(String name, String placement) throws Exception {
        Answer created = call("POST", BASE, owner(), "{\"name\": \"" + name + "\", \"placement\": \"" + placement + "\"}");
        KeyPair signing = TestAuth.generate("Ed25519");
        KeyPair encryption = TestAuth.generate("X25519");
        JsonNode body = call("POST", ENROLL, null,
                enrollBody(created.body().at("/enrollment/token").asText(), signing, encryption)).body();
        return new Enrolled(UUID.fromString(body.at("/island/id").asText()),
                UUID.fromString(body.path("serviceAccountId").asText()), UUID.fromString(body.path("keyId").asText()),
                signing, encryption);
    }

    private static String enrollBody(String token, KeyPair signing, KeyPair encryption) {
        return "{\"token\": \"" + token + "\", \"signingKey\": \"" + TestAuth.raw(signing) + "\", \"encryptionKey\": \""
                + TestAuth.raw(encryption) + "\", \"agent\": {\"version\": \"0.1.0\", \"os\": \"linux\","
                + " \"arch\": \"x86_64\"}}";
    }

    private static String run(String id, String startedAt, String requestId) {
        return "{\"id\": \"" + id + "\", \"recipe\": \"embudo-ventas\", \"requestId\": "
                + (requestId == null ? "null" : "\"" + requestId + "\"") + ", \"scheduledAt\": null,"
                + " \"startedAt\": \"" + startedAt + "\", \"finishedAt\": \"" + startedAt + "\", \"status\": \"error\","
                + " \"seconds\": 12.5, \"rowsRead\": 100, \"bytesRead\": 2048,"
                + " \"sources\": [{\"source\": \"ventas\", \"connection\": \"erp\", \"rows\": 100, \"bytes\": 2048}],"
                + " \"tables\": [{\"table\": \"pedidos\", \"rows\": 80, \"bytes\": 1024}], \"findingsOpen\": 2,"
                + " \"error\": {\"code\": \"source_failed\", \"stage\": \"source\"}}";
    }

    private Polled poll(Enrolled island, Opamp.AgentToServer message) throws Exception {
        return poll(island.jwt(), OPAMP_TYPE, message.toByteArray());
    }

    private Polled poll(String authorization, String contentType, byte[] body) throws Exception {
        HttpRequest.Builder request = HttpRequest.newBuilder(base.resolve(OPAMP))
                .POST(HttpRequest.BodyPublishers.ofByteArray(body)).header("Content-Type", contentType)
                .timeout(Duration.ofSeconds(20));
        if (authorization != null) {
            request.header("Authorization", authorization);
        }
        HttpResponse<byte[]> response = http.send(request.build(), HttpResponse.BodyHandlers.ofByteArray());
        String type = response.headers().firstValue("Content-Type").orElse(null);
        return new Polled(response.statusCode(), type, response.body().length,
                OPAMP_TYPE.equals(type) ? Opamp.ServerToAgent.parseFrom(response.body()) : null);
    }

    private Answer call(String method, String path, String authorization, String body) throws Exception {
        return answer(http.send(request(method, path, authorization, body), HttpResponse.BodyHandlers.ofString()));
    }

    private CompletableFuture<Answer> callLater(String method, String path, String authorization, String body) {
        return http.sendAsync(request(method, path, authorization, body), HttpResponse.BodyHandlers.ofString())
                .thenApply(IslandsApiTest::answer);
    }

    private HttpRequest request(String method, String path, String authorization, String body) {
        HttpRequest.Builder request = HttpRequest.newBuilder(base.resolve(path))
                .method(method, body == null ? HttpRequest.BodyPublishers.noBody()
                        : HttpRequest.BodyPublishers.ofString(body))
                .header("Content-Type", "application/json")
                .timeout(Duration.ofSeconds(20));
        if (authorization != null) {
            request.header("Authorization", authorization);
        }
        return request.build();
    }

    private static Answer answer(HttpResponse<String> response) {
        String text = response.body();
        try {
            return new Answer(response.statusCode(), text == null || text.isBlank() ? null : JSON.readTree(text));
        } catch (JsonProcessingException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static String owner() {
        return TestAuth.user(OWNER);
    }

    private static String member() {
        return TestAuth.user(MEMBER);
    }

    private static String staff() {
        return TestAuth.user(TramaTestProfile.STAFF);
    }

    private int rejectedUpgrade(String authorization) {
        BasicWebSocketConnector connector = BasicWebSocketConnector.create().baseUri(base)
                .path("/api/v1/trama/opamp");
        if (authorization != null) {
            connector.addHeader("Authorization", authorization);
        }
        try {
            connector.connectAndAwait().closeAndAwait();
            return 101;
        } catch (RuntimeException e) {
            for (Throwable t = e; t != null; t = t.getCause()) {
                if (t instanceof UpgradeRejectedException rejected) {
                    return rejected.getStatus();
                }
            }
            throw e;
        }
    }

    private OpampClient connect(Enrolled island) {
        OpampClient client = new OpampClient();
        client.connection = BasicWebSocketConnector.create().baseUri(base).path("/api/v1/trama/opamp")
                .addHeader("Authorization", island.jwt())
                .executionModel(BasicWebSocketConnector.ExecutionModel.NON_BLOCKING)
                .onBinaryMessage((c, frame) -> client.received(frame.getBytes()))
                .onClose((c, reason) -> client.closed.complete(reason))
                .connectAndAwait();
        return client;
    }

    private static Opamp.AgentToServer fullState(long sequence, ByteString hash, Opamp.RemoteConfigStatuses status) {
        return heartbeat(sequence).toBuilder()
                .setAgentDescription(Opamp.AgentDescription.newBuilder()
                        .addIdentifyingAttributes(attribute("service.name", "trama-island"))
                        .addIdentifyingAttributes(attribute("service.version", "0.1.0"))
                        .addNonIdentifyingAttributes(attribute("os.type", "linux"))
                        .addNonIdentifyingAttributes(attribute("host.arch", "x86_64")))
                .setHealth(Opamp.ComponentHealth.newBuilder().setHealthy(true))
                .setEffectiveConfig(effective("{\"format\":1,\"plan\":1,\"boardServer\":\"none\"}"))
                .setRemoteConfigStatus(Opamp.RemoteConfigStatus.newBuilder().setLastRemoteConfigHash(hash)
                        .setStatus(status))
                .build();
    }

    private static Opamp.EffectiveConfig effective(String json) {
        return Opamp.EffectiveConfig.newBuilder().setConfigMap(Opamp.AgentConfigMap.newBuilder()
                .putConfigMap("effective.json", Opamp.AgentConfigObject.newBuilder().setContentType("application/json")
                        .setBody(ByteString.copyFrom(json, StandardCharsets.UTF_8)).build())).build();
    }

    private static Opamp.AgentToServer heartbeat(long sequence) {
        return Opamp.AgentToServer.newBuilder()
                .setInstanceUid(ByteString.copyFrom(OpampClient.bytes(OpampClient.INSTANCE)))
                .setSequenceNum(sequence)
                .setCapabilities(ISLAND_CAPABILITIES)
                .build();
    }

    private static Anyvalue.KeyValue attribute(String key, String value) {
        return Anyvalue.KeyValue.newBuilder().setKey(key)
                .setValue(Anyvalue.AnyValue.newBuilder().setStringValue(value)).build();
    }

    private void exec(String sql) {
        pool.query(sql).execute().await().atMost(Duration.ofSeconds(10));
    }

    private Row row(String sql) {
        return pool.query(sql).execute().await().atMost(Duration.ofSeconds(10)).iterator().next();
    }

    /** The island side of an OpAMP connection. */
    static final class OpampClient {
        static final UUID INSTANCE = UUID.fromString("01940000-0000-7000-8000-0000000000aa");
        final UUID instance = INSTANCE;
        final BlockingQueue<Opamp.ServerToAgent> messages = new LinkedBlockingQueue<>();
        final CompletableFuture<CloseReason> closed = new CompletableFuture<>();
        WebSocketClientConnection connection;

        void received(byte[] frame) {
            try {
                assertEquals(0, frame[0], "header byte");
                messages.add(Opamp.ServerToAgent.parser().parseFrom(frame, 1, frame.length - 1));
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
        }

        void send(Opamp.AgentToServer message) {
            byte[] body = message.toByteArray();
            byte[] frame = new byte[body.length + 1];
            System.arraycopy(body, 0, frame, 1, body.length);
            connection.sendBinaryAndAwait(frame);
        }

        Opamp.ServerToAgent next() throws InterruptedException {
            Opamp.ServerToAgent message = messages.poll(10, TimeUnit.SECONDS);
            assertNotNull(message, "no message from the platform");
            return message;
        }

        static byte[] bytes(UUID id) {
            return ByteBuffer.allocate(16).putLong(id.getMostSignificantBits())
                    .putLong(id.getLeastSignificantBits()).array();
        }
    }
}
