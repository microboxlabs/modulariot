package com.microboxlabs.miot.edge.zonar;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import cl.streamhub.gps.model.EnvelopedMessage;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.microboxlabs.miot.edge.auth.EdgeCaller;
import com.microboxlabs.miot.edge.driver.EdgeIngest;
import com.microboxlabs.miot.edge.driver.FrameChecks;
import com.microboxlabs.miot.edge.driver.Rejection;
import com.microboxlabs.miot.edge.publish.FrameChannel;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Random;
import java.util.stream.Stream;
import org.hibernate.validator.messageinterpolation.ParameterMessageInterpolator;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;

class ZonarDriverTest {

    static final Instant NOW = Instant.ofEpochMilli(1_700_000_100_000L);
    static final List<String> SAMPLES = List.of("1-idle", "2-drive", "3-travel-stop", "4-trip-info",
            "5-ignition-off");
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final EdgeCaller CALLER = new EdgeCaller("client-a", null);

    private final Validator validator = Validation.byDefaultProvider().configure()
            .messageInterpolator(new ParameterMessageInterpolator())
            .buildValidatorFactory().getValidator();
    private final ZonarReader reader = new ZonarReader(validator);
    private final ZonarDriver driver = new ZonarDriver(reader, "deviceLabel", "test");
    private final EdgeIngest ingest = new EdgeIngest(
            new FrameChecks(validator, Clock.fixed(NOW, ZoneOffset.UTC), Duration.ofDays(7), Duration.ofMinutes(5)),
            null, new SimpleMeterRegistry());

    static Stream<String> samples() {
        return SAMPLES.stream();
    }

    @ParameterizedTest
    @MethodSource("samples")
    void eachSampleBecomesItsExpectedFrame(String sample) throws IOException {
        assertEquals(JSON.readTree(resource(sample + ".expected.json")), JSON.readTree(wire(resource(sample + ".json"))));
    }

    @ParameterizedTest
    @MethodSource("samples")
    void keyCaseDoesNotChangeTheFrame(String sample) throws IOException {
        byte[] expected = wire(resource(sample + ".json"));
        Random random = new Random(sample.hashCode());
        for (int i = 0; i < 25; i++) {
            ObjectNode body = (ObjectNode) JSON.readTree(resource(sample + ".json"));
            ObjectNode recased = recase((ObjectNode) body.get("payload"), random);
            body.set("payload", recased);
            assertEquals(JSON.readTree(expected), JSON.readTree(wire(JSON.writeValueAsBytes(body))),
                    "payload keys " + names(recased));
        }
    }

    static Stream<Arguments> numericFields() {
        return Stream.of(Arguments.of("Latitude", "4.5", 4.5), Arguments.of("Longitude", "-74.25", -74.25),
                Arguments.of("unitTime", "1700000050000", 1_700_000_050_000L), Arguments.of("speed", "12", 12),
                Arguments.of("heading", "220.74", 220.74), Arguments.of("engineOdometer", "15", 15),
                Arguments.of("rowId", "123", 123), Arguments.of("unitId", "860", 860));
    }

    @ParameterizedTest
    @MethodSource("numericFields")
    void aNumberAndTheSameNumberAsAStringGiveTheSameFrame(String field, String text, Number number)
            throws IOException {
        ObjectNode asText = sample("1-idle");
        ((ObjectNode) asText.get("payload")).put(field, text);
        ObjectNode asNumber = sample("1-idle");
        ((ObjectNode) asNumber.get("payload")).set(field, JSON.valueToTree(number));
        assertEquals(JSON.readTree(wire(JSON.writeValueAsBytes(asText))),
                JSON.readTree(wire(JSON.writeValueAsBytes(asNumber))));
    }

    static Stream<Arguments> badRequiredValues() {
        List<Arguments> cases = new ArrayList<>();
        for (String field : List.of("Latitude", "Longitude", "unitTime")) {
            cases.add(Arguments.of(field, "\"\"", Rejection.INVALID_TYPE));
            cases.add(Arguments.of(field, "\"abc\"", Rejection.INVALID_TYPE));
            cases.add(Arguments.of(field, "\"NaN\"", Rejection.INVALID_TYPE));
            cases.add(Arguments.of(field, "{}", Rejection.INVALID_TYPE));
            cases.add(Arguments.of(field, "null", Rejection.MISSING_FIELD));
        }
        return cases.stream();
    }

    @ParameterizedTest
    @MethodSource("badRequiredValues")
    void emptyNullOrNonNumericCoordinatesAndTimesAreRejected(String field, String value, String reason)
            throws IOException {
        ObjectNode body = sample("1-idle");
        ((ObjectNode) body.get("payload")).set(field, JSON.readTree(value));
        Rejection r = reject(JSON.writeValueAsBytes(body));
        assertEquals(reason, r.reason());
        assertEquals("payload." + field, r.field());
    }

    @ParameterizedTest
    @ValueSource(strings = {"Latitude", "Longitude", "unitTime", "rowId", "speed"})
    void aMissingRequiredFieldIsNamed(String field) throws IOException {
        ObjectNode body = sample("1-idle");
        ((ObjectNode) body.get("payload")).remove(field);
        Rejection r = reject(JSON.writeValueAsBytes(body));
        assertEquals(Rejection.MISSING_FIELD, r.reason());
        assertEquals("missing_field:payload." + field, r.code());
    }

    @Test
    void theNestedDetailNeverOverridesTheReading() throws IOException {
        JsonNode frame = JSON.readTree(wire(resource("3-travel-stop.json")));
        assertEquals("zn:170000032050", frame.path("requestId").asText());
        assertEquals(1_700_000_020.5, frame.path("payload").path("timestamp").asDouble());
        assertEquals("Travel Stop", frame.path("payload").path("events").get(0).path("event_type").asText());
        ArrayNode events = (ArrayNode) frame.path("payload").path("events");
        for (int i = events.size() - 1; i >= 0; i--) {
            if ("trip.travel_state".equals(events.get(i).path("event_type").asText())) {
                events.remove(i);
            }
        }
        String wire = frame.toString();
        assertFalse(wire.contains("170000033024"));
        assertFalse(wire.contains("2023-11-14T22:13:33Z"));
    }

    @Test
    void aSpeedOverTheLimitExceedsTheThreshold() throws IOException {
        ObjectNode body = sample("2-drive");
        ((ObjectNode) body.get("payload")).put("speed", 75);
        JsonNode limit = event(JSON.readTree(wire(JSON.writeValueAsBytes(body))), "context.speed_limit");
        assertTrue(limit.path("threshold_exceeded").asBoolean());
        assertEquals(60.0, limit.path("data").path("limit_kph").asDouble());
    }

    @Test
    void deviceDataValuesOfTheWrongTypeAreLeftOut() throws IOException {
        ObjectNode body = sample("4-trip-info");
        ObjectNode data = (ObjectNode) body.get("payload").get("deviceData");
        data.put("accumulatedDistance", "far");
        data.put("LastIgnitionOn", "yesterday");
        data.putObject("idleStatus");
        JsonNode payload = JSON.readTree(wire(JSON.writeValueAsBytes(body))).path("payload");
        assertTrue(payload.path("sensors").path("odometer").path("trip_distance").isMissingNode());
        JsonNode ignition = event(JSON.readTree(wire(JSON.writeValueAsBytes(body))), "ignition.history");
        assertFalse(ignition.path("data").has("last_on"));
        assertTrue(ignition.path("data").has("last_off"));
        assertTrue(event(JSON.readTree(wire(JSON.writeValueAsBytes(body))), "idle.status").isMissingNode());
    }

    @Test
    void onlyAFifteenDigitUnitIdBecomesTheImei() throws IOException {
        assertEquals("860000000000001",
                JSON.readTree(wire(resource("1-idle.json"))).path("payload").path("telecom").path("imei").asText());
        assertTrue(JSON.readTree(wire(resource("4-trip-info.json"))).path("payload").path("telecom").isMissingNode());
    }

    @Test
    void everyFrameNamesItsDriver() throws IOException {
        JsonNode metrics = JSON.readTree(wire(resource("2-drive.json"))).path("payload").path("metrics");
        JsonNode driver = metrics.path("items").get(0);
        assertEquals("x.ingest.driver", driver.path("k").asText());
        assertEquals("zonar", driver.path("v").path("name").asText());
        assertEquals("zonar.v1", driver.path("v").path("format").asText());
        assertEquals("test", driver.path("v").path("version").asText());
        assertEquals("zonar", metrics.path("capabilities").path("ingest.driver").asText());
    }

    private static JsonNode event(JsonNode frame, String type) {
        for (JsonNode e : frame.path("payload").path("events")) {
            if (type.equals(e.path("event_type").asText())) {
                return e;
            }
        }
        return com.fasterxml.jackson.databind.node.MissingNode.getInstance();
    }

    @Test
    void theDetailWinsNothingEvenWhenTopLevelValuesAreAbsent() throws IOException {
        ObjectNode body = (ObjectNode) JSON.readTree(resource("3-travel-stop.json"));
        ((ObjectNode) body.get("payload")).remove(List.of("eventName", "unitTime", "rowId"));
        Rejection r = reject(JSON.writeValueAsBytes(body));
        assertEquals(Rejection.MISSING_FIELD, r.reason());
    }

    static Stream<Arguments> invalidBodies() {
        return Stream.of(
                Arguments.of("{\"Latitude\": \"abc\"}", "Latitude"),
                Arguments.of("{\"latitude\": 95}", "latitude"),
                Arguments.of("{\"LONGITUDE\": -181}", "LONGITUDE"),
                Arguments.of("{\"Latitude\": 0, \"Longitude\": 0}", "Latitude"),
                Arguments.of("{\"UNITTIME\": \"1600000000000\"}", "UNITTIME"),
                Arguments.of("{\"unittime\": 1800000000000}", "unittime"),
                Arguments.of("{\"rowid\": \"123456789012345678901234567890\"}", "rowid"),
                Arguments.of("{\"speed\": \"fast\"}", "speed"),
                Arguments.of("{\"heading\": []}", "heading"),
                Arguments.of("{\"speed\": \"1e1000\"}", "speed"),
                Arguments.of("{\"heading\": \"-1e1000\"}", "heading"),
                Arguments.of("{\"engineOdometer\": \"1e1000\"}", "engineOdometer"));
    }

    @ParameterizedTest
    @MethodSource("invalidBodies")
    void everyRejectedFieldPathExistsInTheSentJson(String override, String key) throws IOException {
        ObjectNode body = sample("1-idle");
        ObjectNode payload = (ObjectNode) body.get("payload");
        JsonNode changes = JSON.readTree(override);
        for (Iterator<String> it = changes.fieldNames(); it.hasNext(); ) {
            String name = it.next();
            payload.remove(List.of("Latitude", "latitude", "Longitude", "unitTime", "rowId").stream()
                    .filter(k -> k.equalsIgnoreCase(name)).toList());
            payload.set(name, changes.get(name));
        }
        Rejection r = reject(JSON.writeValueAsBytes(body));
        assertNotNull(r.field(), r.code());
        assertTrue(exists(body, r.field()), r.code() + " not in " + body);
        assertEquals("payload." + key, r.field());
    }

    @Test
    void rejectionsNameThePayloadKeyAsSent() throws IOException {
        ObjectNode body = sample("1-idle");
        ObjectNode payload = (ObjectNode) body.remove("payload");
        body.set("PAYLOAD", payload);
        payload.put("Latitude", 95);
        assertEquals("PAYLOAD.Latitude", reject(JSON.writeValueAsBytes(body)).field());
        payload.remove("rowId");
        assertEquals("PAYLOAD.rowId", reject(JSON.writeValueAsBytes(body)).field());
        payload.put("speed", "fast");
        assertEquals("PAYLOAD.speed", reject(JSON.writeValueAsBytes(body)).field());
        body.put("PAYLOAD", "text");
        assertEquals("PAYLOAD", reject(JSON.writeValueAsBytes(body)).field());
    }

    @Test
    void keysThatDifferOnlyInCaseAreRejected() {
        String body = "{\"entityName\":\"DeviceReading\",\"event\":\"created\",\"payload\":"
                + "{\"Latitude\":4.1,\"latitude\":4.2,\"Longitude\":-74,\"deviceLabel\":\"A\",\"unitTime\":1,\"rowId\":1}}";
        Rejection r = reject(body.getBytes(StandardCharsets.UTF_8));
        assertEquals("format.duplicate_key:payload.latitude", r.code());
    }

    @Test
    void anExactDuplicateKeyIsRejected() {
        String body = "{\"entityName\":\"DeviceReading\",\"event\":\"created\",\"payload\":"
                + "{\"rowId\":1,\"rowId\":2}}";
        assertEquals("format.duplicate_key:payload.rowId", reject(body.getBytes(StandardCharsets.UTF_8)).code());
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "not json", "[1,2]", "\"text\"", "{\"a\":1} {\"b\":2}"})
    void anUnreadableBodyIsUnparseable(String body) {
        Rejection r = reject(body.getBytes(StandardCharsets.UTF_8));
        assertEquals(Rejection.UNPARSEABLE, r.reason());
        assertEquals("format.unparseable", r.code());
    }

    @ParameterizedTest
    @ValueSource(strings = {
        "{\"entityName\":\"Device\",\"event\":\"created\",\"payload\":{}}",
        "{\"entityName\":\"DeviceReading\",\"event\":\"updated\",\"payload\":{\"Latitude\":\"x\"}}",
        "{\"entityName\":\"DeviceReading\",\"event\":\"deleted\"}"})
    void otherEventsAreIgnored(String body) {
        assertTrue(prepare(body.getBytes(StandardCharsets.UTF_8)).isEmpty());
    }

    @Test
    void theEnvelopeNeedsEntityNameAndEvent() {
        assertEquals("missing_field:entityName",
                reject("{\"event\":\"created\",\"payload\":{}}".getBytes(StandardCharsets.UTF_8)).code());
    }

    @Test
    void driverZeroAndEmptyNamesAreNoDriver() throws IOException {
        JsonNode idle = JSON.readTree(wire(resource("1-idle.json")));
        assertTrue(idle.path("payload").path("driver_info").isMissingNode());
        ObjectNode body = sample("1-idle");
        ((ObjectNode) body.get("payload")).put("driverId", "D-7").put("driverName", "Ana");
        JsonNode frame = JSON.readTree(wire(JSON.writeValueAsBytes(body)));
        assertEquals("D-7", frame.path("payload").path("driver_info").path("driver_id").asText());
        assertEquals("Ana", frame.path("payload").path("driver_info").path("name").asText());
    }

    @ParameterizedTest
    @ValueSource(strings = {"deviceId", "unitId"})
    void theAssetIdFieldIsConfigurable(String field) throws IOException {
        ZonarDriver other = new ZonarDriver(reader, field, "test");
        var envelopes = ingest.prepare(other, reader.read(resource("4-trip-info.json")), CALLER, NOW);
        assertEquals("deviceId".equals(field) ? "200000004" : "8B00000R",
                envelopes.getFirst().getPayload().getAssetId());
    }

    @Test
    void anUnknownAssetIdFieldIsAConfigurationError() {
        assertThrows(IllegalArgumentException.class, () -> new ZonarDriver(reader, "label", "test"));
    }

    private byte[] wire(byte[] body) {
        List<EnvelopedMessage> envelopes = prepare(body);
        assertEquals(1, envelopes.size());
        return FrameChannel.encode(envelopes.getFirst());
    }

    private List<EnvelopedMessage> prepare(byte[] body) {
        return ingest.prepare(driver, reader.read(body), CALLER, NOW);
    }

    private Rejection reject(byte[] body) {
        return assertThrows(Rejection.class, () -> prepare(body));
    }

    static ObjectNode sample(String name) throws IOException {
        return (ObjectNode) JSON.readTree(resource(name + ".json"));
    }

    static byte[] resource(String name) throws IOException {
        try (InputStream in = ZonarDriverTest.class.getResourceAsStream("/zonar/" + name)) {
            return in.readAllBytes();
        }
    }

    private static ObjectNode recase(ObjectNode payload, Random random) {
        ObjectNode out = JSON.createObjectNode();
        payload.properties().forEach(e -> {
            StringBuilder name = new StringBuilder();
            for (char c : e.getKey().toCharArray()) {
                name.append(random.nextBoolean() ? Character.toUpperCase(c) : Character.toLowerCase(c));
            }
            out.set(name.toString(), e.getValue());
        });
        return out;
    }

    private static String names(ObjectNode node) {
        List<String> names = new ArrayList<>();
        node.fieldNames().forEachRemaining(names::add);
        return String.join(",", names);
    }

    /** Whether a dotted path such as {@code payload.unitTime} names a key present in {@code body}. */
    private static boolean exists(JsonNode body, String path) {
        JsonNode node = body;
        for (String part : path.split("\\.")) {
            if (node == null || !node.has(part)) {
                return false;
            }
            node = node.get(part);
        }
        return true;
    }
}
