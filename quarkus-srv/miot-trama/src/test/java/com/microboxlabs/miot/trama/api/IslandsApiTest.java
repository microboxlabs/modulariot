package com.microboxlabs.miot.trama.api;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.google.protobuf.ByteString;
import com.microboxlabs.miot.trama.service.IslandKeys;
import io.quarkus.test.common.http.TestHTTPResource;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.junit.TestProfile;
import io.quarkus.websockets.next.BasicWebSocketConnector;
import io.quarkus.websockets.next.CloseReason;
import io.quarkus.websockets.next.WebSocketClientConnection;
import io.vertx.core.http.UpgradeRejectedException;
import io.vertx.mutiny.sqlclient.Pool;
import jakarta.inject.Inject;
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
    private static final String PLAN = """
            {"document": {"format": 1, "recipes": [{"recipe": "embudo-ventas", "connections": {"crm": "erp"},
             "schedule": {"every": "6h"}}], "limits": {"concurrentRuns": 1}, "serveTables": true}}""";
    private static final String SEALED = Base64.getEncoder().encodeToString(new byte[80]);
    private static final long ISLAND_CAPABILITIES = 0x1C07;

    @Inject
    Pool pool;

    @TestHTTPResource("/")
    URI base;

    private final HttpClient http = HttpClient.newHttpClient();

    record Answer(int status, JsonNode body) {
        String code() {
            return body == null ? null : body.path("code").asText(null);
        }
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
        assertTrue(expires.isAfter(Instant.now().plusSeconds(3500)) && expires.isBefore(Instant.now().plusSeconds(3700)));
        String island = created.body().at("/island/id").asText();

        Answer plan = call("PUT", BASE + "/" + island + "/plan", owner(), PLAN);
        assertEquals(200, plan.status(), plan.body().toString());
        assertEquals(1, plan.body().path("number").asInt());

        KeyPair signing = TestAuth.generate("Ed25519");
        KeyPair encryption = TestAuth.generate("X25519");
        Answer enrolled = call("POST", "/api/v1/trama/islands/enroll", null, enrollBody(token, signing, encryption));
        assertEquals(200, enrolled.status(), String.valueOf(enrolled.body()));
        assertEquals(island, enrolled.body().at("/island/id").asText());
        assertEquals("Bodega Norte", enrolled.body().at("/island/name").asText());
        assertEquals(ORG, enrolled.body().at("/organization/slug").asText());
        assertEquals("Bodegas del Sur", enrolled.body().at("/organization/name").asText());

        Answer again = call("POST", "/api/v1/trama/islands/enroll", null, enrollBody(token, signing, encryption));
        assertEquals(401, again.status());
        assertEquals("enrollment_invalid", again.code());
        Answer badKey = call("POST", "/api/v1/trama/islands/enroll", null, enrollBody(token, signing, encryption)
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
        Enrolled e = enroll("Bodega Norte", "CUSTOMER_NETWORK");
        String island = e.id().toString();
        call("PUT", BASE + "/" + island + "/plan", owner(), PLAN);
        String hash = call("GET", BASE + "/" + island, owner(), null).body().at("/plan/hash").asText();

        assertEquals(401, rejectedUpgrade(null));
        assertEquals(401, rejectedUpgrade(owner()));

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
        Enrolled e = enroll("Bodega Norte", "CUSTOMER_NETWORK");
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
        assertEquals(401, call("POST", "/api/v1/trama/islands/runs", e.jwt(), "{\"runs\": []}").status());
        assertEquals(404, call("GET", BASE + "/" + island, owner(), null).status());
    }

    @Test
    void runsAreStoredOnceAndListedNewestFirst() throws Exception {
        Enrolled e = enroll("Bodega Runs", "CUSTOMER_NETWORK");
        String older = run("01940000-0000-7000-8000-000000000001", "2026-12-24T10:00:00Z", null);
        String newer = run("01940000-0000-7000-8000-000000000002", "2026-12-24T11:00:00Z", null);

        for (int i = 0; i < 2; i++) {
            assertEquals(204, call("POST", "/api/v1/trama/islands/runs", e.jwt(),
                    "{\"runs\": [" + older + "," + newer + "]}").status());
        }
        Answer forbidden = call("POST", "/api/v1/trama/islands/runs", owner(), "{\"runs\": [" + older + "]}");
        assertEquals(403, forbidden.status());
        assertEquals("island_required", forbidden.code());
        Answer invalid = call("POST", "/api/v1/trama/islands/runs", e.jwt(), "{\"runs\": []}");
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
    void runRequestsAddToThePlanUntilTheirRunIsReported() throws Exception {
        Enrolled e = enroll("Bodega Pedidos", "CUSTOMER_NETWORK");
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
        call("POST", "/api/v1/trama/islands/runs", e.jwt(),
                "{\"runs\": [" + run(UUID.randomUUID().toString(), "2026-12-24T11:00:00Z", requestId) + "]}");
        assertEquals(4, call("PUT", path + "/plan", owner(), PLAN).body().path("number").asInt());
        assertEquals(0, call("GET", path + "/plan", owner(), null).body().at("/document/requests").size(),
                "a request with a reported run is dropped");
    }

    @Test
    void aSecondEnrollmentReplacesTheKeyAndTheConnection() throws Exception {
        Enrolled first = enroll("Bodega Sur", "CUSTOMER_NETWORK");
        OpampClient old = connect(first);
        old.send(fullState(0, ByteString.EMPTY, Opamp.RemoteConfigStatuses.RemoteConfigStatuses_UNSET));
        old.next();

        String token = call("POST", BASE + "/" + first.id() + "/enrollment", owner(), null).body().path("token")
                .asText();
        KeyPair signing = TestAuth.generate("Ed25519");
        KeyPair encryption = TestAuth.generate("X25519");
        JsonNode again = call("POST", "/api/v1/trama/islands/enroll", null, enrollBody(token, signing, encryption))
                .body();
        Enrolled second = new Enrolled(first.id(), UUID.fromString(again.path("serviceAccountId").asText()),
                UUID.fromString(again.path("keyId").asText()), signing, encryption);
        assertEquals(first.account(), second.account(), "the same service account");
        assertNotEquals(first.keyId(), second.keyId());
        assertEquals(401, call("POST", "/api/v1/trama/islands/runs", first.jwt(), "{\"runs\": []}").status());

        OpampClient replacement = connect(second);
        CloseReason closed = old.closed.get(10, TimeUnit.SECONDS);
        assertEquals(1000, closed.getCode());
        assertEquals("replaced", closed.getMessage());
        replacement.send(fullState(0, ByteString.EMPTY, Opamp.RemoteConfigStatuses.RemoteConfigStatuses_UNSET));
        assertEquals(0x7, replacement.next().getCapabilities());
        replacement.connection.closeAndAwait();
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
        assertEquals(200, call("POST", "/api/v1/trama/islands/enroll", null,
                enrollBody(token.body().path("token").asText(), signing, TestAuth.generate("X25519"))).status());

        String customer = call("POST", BASE, owner(), "{\"name\": \"Planta\", \"placement\": \"CUSTOMER_NETWORK\"}")
                .body().at("/island/id").asText();
        assertEquals("customer_install", call("POST", "/api/v1/platform/orgs/" + ORG + "/trama/islands/" + customer
                + "/enrollment", staff(), null).code());
        assertEquals(2, call("GET", BASE, owner(), null).body().path("items").size());
    }

    private Enrolled enroll(String name, String placement) throws Exception {
        Answer created = call("POST", BASE, owner(), "{\"name\": \"" + name + "\", \"placement\": \"" + placement + "\"}");
        KeyPair signing = TestAuth.generate("Ed25519");
        KeyPair encryption = TestAuth.generate("X25519");
        JsonNode body = call("POST", "/api/v1/trama/islands/enroll", null,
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

    private Answer call(String method, String path, String authorization, String body) throws Exception {
        HttpRequest.Builder request = HttpRequest.newBuilder(base.resolve(path))
                .method(method, body == null ? HttpRequest.BodyPublishers.noBody()
                        : HttpRequest.BodyPublishers.ofString(body))
                .header("Content-Type", "application/json")
                .timeout(Duration.ofSeconds(20));
        if (authorization != null) {
            request.header("Authorization", authorization);
        }
        HttpResponse<String> response = http.send(request.build(), HttpResponse.BodyHandlers.ofString());
        String text = response.body();
        return new Answer(response.statusCode(), text == null || text.isBlank() ? null : JSON.readTree(text));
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
                .setEffectiveConfig(Opamp.EffectiveConfig.newBuilder().setConfigMap(Opamp.AgentConfigMap.newBuilder()
                        .putConfigMap("effective.json", Opamp.AgentConfigObject.newBuilder().setContentType(
                                "application/json").setBody(ByteString.copyFrom(
                                        "{\"format\":1,\"plan\":1,\"boardServer\":\"none\"}",
                                        StandardCharsets.UTF_8)).build())))
                .setRemoteConfigStatus(Opamp.RemoteConfigStatus.newBuilder().setLastRemoteConfigHash(hash)
                        .setStatus(status))
                .build();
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
