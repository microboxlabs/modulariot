package com.microboxlabs.miot.cli;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.quarkus.test.common.http.TestHTTPResource;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.junit.QuarkusTestProfile;
import io.quarkus.test.junit.TestProfile;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.jose4j.jws.AlgorithmIdentifiers;
import org.jose4j.jws.JsonWebSignature;
import org.jose4j.jwt.JwtClaims;
import org.jose4j.keys.HmacKey;
import org.junit.jupiter.api.Test;

/**
 * Starts the modulith as the ingest edge Deployment runs it: only the edge component, no API, and the datasources
 * inactive although their URLs are set. No database, broker or Docker: the frames channel is off, so publishing
 * answers 503, and the API key exchange points at a closed port.
 */
@QuarkusTest
@TestProfile(EdgeOnlyPodTest.Profile.class)
class EdgeOnlyPodTest {

    static final String SECRET = "edge-test-secret-with-thirty-two-bytes!";
    static final String ISSUER = "https://auth.example/";
    static final String AUDIENCE = "https://ingest.example/v1";
    private static final ObjectMapper JSON = new ObjectMapper();

    @TestHTTPResource
    URI baseUri;

    @Test
    void readyWithoutADatabase() throws Exception {
        HttpResponse<String> ready = send("GET", "/q/health/ready", null, null);
        assertEquals(200, ready.statusCode(), ready.body());
        assertTrue(ready.body().contains("\"edge\""), ready.body());
        assertEquals(200, send("GET", "/q/health/live", null, null).statusCode());
    }

    @Test
    void onlyTheEdgeRoutesAreServed() throws Exception {
        assertEquals(404, send("GET", "/api/v1/platform/orgs", null, null).statusCode());
        assertEquals(404, send("POST", "/api/v1/asset/track", "{}", null).statusCode());
        HttpResponse<String> drivers = send("GET", "/v1/drivers", null, null);
        assertEquals(200, drivers.statusCode());
        JsonNode zonar = JSON.readTree(drivers.body()).get(0);
        assertEquals("zonar.v1", zonar.path("format").asText());
        assertEquals("/v1/zonar/readings", zonar.path("path").asText());
        assertEquals("/v1/zonar/openapi", zonar.path("openapi").asText());
        assertEquals("/v1/zonar/docs", zonar.path("docs").asText());
    }

    @Test
    void theZonarDocsPageLoadsItsOpenApiDocument() throws Exception {
        HttpResponse<String> docs = send("GET", "/v1/zonar/docs", null, null);
        assertEquals(200, docs.statusCode());
        assertTrue(docs.body().contains("url: \"/v1/zonar/openapi\""), docs.body());
    }

    @Test
    void aReadingWithoutCredentialsIs401() throws Exception {
        assertEquals(401, send("POST", "/v1/zonar/readings", reading(), null).statusCode());
    }

    @Test
    void aReadingThatCannotBePublishedIs503() throws Exception {
        HttpResponse<String> response = send("POST", "/v1/zonar/readings", reading(), "Bearer " + token());
        assertEquals(503, response.statusCode(), response.body());
        assertEquals("30", response.headers().firstValue("Retry-After").orElse(null));
        assertEquals("publish_failed", JSON.readTree(response.body()).path("reason").asText());
        String metrics = send("GET", "/q/metrics", null, null).body();
        assertTrue(metrics.lines().anyMatch(l -> l.startsWith("miot_edge_frames_total{")
                && l.contains("format=\"zonar.v1\"") && l.contains("reason=\"publish_failed\"")
                && l.contains("result=\"unavailable\"")), metrics);
    }

    @Test
    void anApiKeyWhileTheExchangeIsDownIs503() throws Exception {
        HttpResponse<String> response = send("POST", "/v1/zonar/readings", reading(),
                "Bearer miot_sk_AbCdEf123456_" + "a".repeat(40));
        assertEquals(503, response.statusCode(), response.body());
        assertEquals("30", response.headers().firstValue("Retry-After").orElse(null));
        assertEquals("auth.exchange_unavailable", JSON.readTree(response.body()).path("reason").asText());
    }

    @Test
    void validateReturnsTheFrameOrTheRejection() throws Exception {
        HttpResponse<String> ok = send("POST", "/v1/zonar/validate", reading(), "Bearer " + token());
        assertEquals(200, ok.statusCode(), ok.body());
        JsonNode body = JSON.readTree(ok.body());
        assertEquals("valid", body.path("status").asText());
        assertEquals("zn:170000005659", body.path("request_id").asText());
        assertEquals("client-a", body.path("client_id").asText());
        assertEquals("VEH-001", body.path("frames").get(0).path("asset_id").asText());

        HttpResponse<String> bad = send("POST", "/v1/zonar/validate",
                reading().replace("\"4.123456789\"", "\"abc\""), "Bearer " + token());
        assertEquals(400, bad.statusCode(), bad.body());
        assertEquals("format.invalid_type:payload.Latitude", JSON.readTree(bad.body()).path("code").asText());
    }

    @Test
    void theZonarDocumentHasOnlyZonarPathsAndTheirSchemas() throws Exception {
        HttpResponse<String> response = send("GET", "/q/openapi-zonar?format=json", null, null);
        assertEquals(200, response.statusCode(), response.body());
        JsonNode doc = JSON.readTree(response.body());
        List<String> paths = new ArrayList<>();
        doc.path("paths").fieldNames().forEachRemaining(paths::add);
        assertEquals(List.of("/v1/zonar/readings", "/v1/zonar/validate"), paths.stream().sorted().toList());
        assertEquals("https://ingest.streamhub.cl", doc.path("servers").get(0).path("url").asText());
        List<String> schemes = new ArrayList<>();
        doc.path("components").path("securitySchemes").fieldNames().forEachRemaining(schemes::add);
        assertEquals(List.of("bearer"), schemes);

        Set<String> schemas = new HashSet<>();
        doc.path("components").path("schemas").fieldNames().forEachRemaining(schemas::add);
        Set<String> referenced = refs(doc.path("paths").toString());
        for (String name : List.copyOf(referenced)) {
            referenced.addAll(refs(doc.path("components").path("schemas").path(name).toString()));
        }
        assertTrue(schemas.contains("ZonarReading"), schemas.toString());
        assertEquals(referenced, schemas);

        HttpResponse<String> main = send("GET", "/q/openapi?format=json", null, null);
        assertEquals("ModularIoT API", JSON.readTree(main.body()).path("info").path("title").asText());
    }

    private static Set<String> refs(String text) {
        Set<String> names = new HashSet<>();
        Matcher m = Pattern.compile("#/components/schemas/([A-Za-z0-9_.-]+)").matcher(text);
        while (m.find()) {
            names.add(m.group(1));
        }
        return names;
    }

    private static String reading() {
        long now = System.currentTimeMillis();
        return """
                {"entityName":"DeviceReading","entityId":"200000001","event":"created","payload":{
                "Latitude":"4.123456789","Longitude":"-74.123456789","deviceLabel":"VEH-001","speed":0,
                "heading":141,"ignitionStatus":"on","eventName":"Idle","unitTime":"%d","rowId":170000005659,
                "driverId":0,"engineOdometer":15000.0}}""".formatted(now);
    }

    private static String token() throws Exception {
        JwtClaims claims = new JwtClaims();
        claims.setIssuer(ISSUER);
        claims.setAudience(AUDIENCE);
        claims.setSubject("client-a@clients");
        claims.setClaim("scope", "asset:track:write");
        claims.setExpirationTimeMinutesInTheFuture(5);
        JsonWebSignature jws = new JsonWebSignature();
        jws.setPayload(claims.toJson());
        jws.setAlgorithmHeaderValue(AlgorithmIdentifiers.HMAC_SHA256);
        jws.setKey(new HmacKey(SECRET.getBytes(StandardCharsets.UTF_8)));
        return jws.getCompactSerialization();
    }

    private HttpResponse<String> send(String method, String path, String body, String authorization)
            throws Exception {
        try (HttpClient client = HttpClient.newHttpClient()) {
            HttpRequest.Builder request = HttpRequest.newBuilder(baseUri.resolve(path))
                    .timeout(Duration.ofSeconds(15))
                    .header("Content-Type", "application/json")
                    .method(method, body == null ? HttpRequest.BodyPublishers.noBody()
                            : HttpRequest.BodyPublishers.ofString(body));
            if (authorization != null) {
                request.header("Authorization", authorization);
            }
            return client.send(request.build(), HttpResponse.BodyHandlers.ofString());
        }
    }

    public static class Profile implements QuarkusTestProfile {
        @Override
        public Map<String, String> getConfigOverrides() {
            return Map.ofEntries(
                    Map.entry("miot.component.all.enabled", "false"),
                    Map.entry("miot.component.fleet.enabled", "false"),
                    Map.entry("miot.component.tracking.enabled", "false"),
                    Map.entry("miot.component.gateway.enabled", "false"),
                    Map.entry("miot.component.integrations.enabled", "false"),
                    Map.entry("miot.component.conversational.enabled", "false"),
                    Map.entry("miot.component.trips.enabled", "false"),
                    Map.entry("miot.component.places.enabled", "false"),
                    Map.entry("miot.component.trama.enabled", "false"),
                    Map.entry("miot.component.symptoms.enabled", "false"),
                    Map.entry("miot.component.edge.enabled", "true"),
                    Map.entry("miot.api.enabled", "false"),
                    Map.entry("MIOT_DB_ACTIVE", "false"),
                    // The Helm chart sets these on every pod; inactive datasources must not use them.
                    Map.entry("quarkus.devservices.enabled", "false"),
                    Map.entry("quarkus.datasource.jdbc.url", "jdbc:postgresql://127.0.0.1:1/edge_test"),
                    Map.entry("quarkus.datasource.reactive.url", "postgresql://127.0.0.1:1/edge_test"),
                    Map.entry("quarkus.datasource.username", "test"),
                    Map.entry("quarkus.datasource.password", "test"),
                    Map.entry("miot.auth.hs256-secret", SECRET),
                    Map.entry("miot.auth.hs256-issuer", ISSUER),
                    Map.entry("miot.auth.hs256-audience", AUDIENCE),
                    Map.entry("miot.edge.iam-base-url", "http://127.0.0.1:1"),
                    Map.entry("miot.edge.iam-timeout", "2s"),
                    // No broker in tests.
                    Map.entry("mp.messaging.outgoing.edge-frames.enabled", "false"),
                    Map.entry("quarkus.http.test-port", "0"));
        }
    }
}
