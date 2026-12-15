package com.microboxlabs.miot.integrations.alerce;

import static com.microboxlabs.miot.integrations.alerce.AlerceFixtures.LOGIN_OK;
import static com.microboxlabs.miot.integrations.alerce.AlerceFixtures.STATUS_CLEAR;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.microboxlabs.miot.integrations.auth.CredentialAuthRegistry;
import com.microboxlabs.miot.integrations.jobs.JobHttpTrace;
import com.microboxlabs.miot.integrations.jobs.JobOutcome;
import com.microboxlabs.miot.integrations.jobs.NonRetryableJobException;
import java.net.ConnectException;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

class AlerceArrivalHandlerTest {

    private static final ObjectMapper JSON = new ObjectMapper();

    private final AlerceFixtures.FakeTransport transport = new AlerceFixtures.FakeTransport()
            .reply("fn_status_alerce", 200, STATUS_CLEAR)
            .reply("Login", 200, LOGIN_OK);
    private final AlerceFixtures.FakeConnections connections = new AlerceFixtures.FakeConnections();
    private final AlerceArrivalHandler handler = new AlerceArrivalHandler(connections, AlerceFixtures.client(transport));

    @AfterEach
    void closeTrace() {
        JobHttpTrace.end();
    }

    private JobOutcome runDefault() {
        return run(AlerceFixtures.arrivalPayload());
    }

    private JobOutcome run(Map<String, Object> payload) {
        return handler.handle(AlerceFixtures.job("job-1", AlerceTms.JOB_ARRIVAL, payload, "listener"));
    }

    @Test
    void logsInAndPostsTheArrivalWithTheTokens() throws Exception {
        transport.reply("LlegadaViajes", 200, "{\"code\":\"OK\"}");

        JobOutcome outcome = run(AlerceFixtures.arrivalPayload());

        assertEquals(JobOutcome.SUCCEEDED, outcome.outcome());
        AlerceFixtures.Call login = transport.callsTo("Login").get(0);
        assertEquals("tms-org", JSON.readTree(login.body()).get("organizacion").asText());
        String basic = "Basic " + Base64.getEncoder().encodeToString("tms-user:tms-pass".getBytes(StandardCharsets.UTF_8));
        assertEquals(basic, login.headers().get("Authorization"));

        AlerceFixtures.Call arrival = transport.callsTo("LlegadaViajes").get(0);
        JsonNode body = JSON.readTree(arrival.body());
        assertEquals("S-100", body.get("numero_servicio").asText());
        assertEquals("SCL", body.get("delegacion").asText());
        assertEquals("10/12/2026 12:30", body.get("fecha_llegada").asText());
        assertEquals("S-100", body.get("numero_precinto").asText());
        assertEquals("sin novedad", body.get("Observaciones").asText());
        assertEquals("tok-123", body.get("auth_token").asText());
        assertEquals("key-456", body.get("service_key").asText());
        assertEquals(basic, arrival.headers().get("Authorization"));
    }

    @Test
    void anArrivalAlerceAlreadyHasCountsAsSucceeded() {
        transport.reply("LlegadaViajes", 200,
                "{\"code\":\"ERROR\",\"involvedObject\":{\"respuesta\":\"PARADA LLEGADA EFECTUADA\"}}");

        JobOutcome outcome = run(AlerceFixtures.arrivalPayload());

        assertEquals(JobOutcome.SUCCEEDED, outcome.outcome());
        assertTrue(outcome.detail().contains("already"), outcome.detail());
    }

    @Test
    void rejectionFailsRetryably() {
        transport.reply("LlegadaViajes", 200,
                "{\"code\":\"ERROR\",\"involvedObject\":{\"respuesta\":\"SERVICIO NO EXISTE\"}}");

        AlerceCallException error = assertThrows(AlerceCallException.class, this::runDefault);
        assertTrue(error.getMessage().contains("SERVICIO NO EXISTE"), error.getMessage());
    }

    @Test
    void responseWithoutCodeFails() {
        transport.reply("LlegadaViajes", 200, "{}");

        assertThrows(AlerceCallException.class, this::runDefault);
    }

    @Test
    void missingArrivalStatusStopsBeforeLogin() {
        transport.replies.remove("fn_status_alerce");
        transport.reply("fn_status_alerce", 200, "{\"liquidated_alerce\":0}");

        assertThrows(AlerceCallException.class, this::runDefault);
        assertTrue(transport.callsTo("Login").isEmpty());
    }

    @Test
    void non2xxFails() {
        transport.reply("LlegadaViajes", 503, "unavailable");

        AlerceCallException error = assertThrows(AlerceCallException.class, this::runDefault);
        assertTrue(error.getMessage().contains("HTTP 503"), error.getMessage());
    }

    @Test
    void transportErrorFails() {
        transport.fail("LlegadaViajes", new ConnectException("Connection refused"));

        assertThrows(AlerceCallException.class, this::runDefault);
    }

    @Test
    void loginWithoutTokensFails() {
        transport.replies.remove("Login");
        transport.reply("Login", 200, "{\"code\":\"ERROR\",\"message\":\"bad user\"}");

        assertThrows(AlerceCallException.class, this::runDefault);
        assertTrue(transport.callsTo("LlegadaViajes").isEmpty());
    }

    @Test
    void loginBodiesStayPrivateOnHttpAndParseFailures() {
        transport.replies.remove("Login");
        transport.reply("Login", 401, "{\"credential\":\"private-login-response\"}")
                .reply("Login", 200, "private-login-response is not JSON");
        JobHttpTrace.begin();

        for (String expected : List.of("HTTP 401", "not JSON")) {
            AlerceCallException error = assertThrows(AlerceCallException.class, this::runDefault);
            assertTrue(error.getMessage().contains(expected));
            assertFalse(error.getMessage().contains("private-login-response"));
        }
        assertFalse(JobHttpTrace.end().toString().contains("private-login-response"));
    }

    @Test
    void redactsTokensFromPlainTextArrivalRejections() {
        transport.reply("LlegadaViajes", 502, "Gateway failure for tok-123 and key-456");
        JobHttpTrace.begin();

        AlerceCallException error = assertThrows(AlerceCallException.class, this::runDefault);
        String diagnostic = error.getMessage() + JobHttpTrace.end();
        assertTrue(diagnostic.contains("Gateway failure"));
        assertFalse(diagnostic.contains("tok-123"));
        assertFalse(diagnostic.contains("key-456"));
    }

    @Test
    void transportMessagesAreExcludedFromJobDiagnostics() {
        var client = new AlerceTmsClient((url, headers, body) -> {
            throw new IllegalArgumentException("Invalid header value private-header-value");
        }, new CredentialAuthRegistry(List.of()));
        var settings = AlerceFixtures.settings();
        JobHttpTrace.begin();

        AlerceCallException error = assertThrows(AlerceCallException.class, () -> client.login(settings));
        String diagnostic = error.getMessage() + JobHttpTrace.end();
        assertTrue(diagnostic.contains("IllegalArgumentException"));
        assertFalse(diagnostic.contains("private-header-value"));
    }

    @Test
    void skipsWhenAlerceAlreadyHasTheArrival() {
        transport.replies.remove("fn_status_alerce");
        transport.reply("fn_status_alerce", 200, "{\"arrival_alerce\": 1, \"liquidated_alerce\": 0}");

        assertEquals(JobOutcome.SKIPPED, run(AlerceFixtures.arrivalPayload()).outcome());
        assertTrue(transport.callsTo("Login").isEmpty());
    }

    @Test
    void skipsALiquidatedService() {
        transport.replies.remove("fn_status_alerce");
        transport.reply("fn_status_alerce", 200, "[{\"arrival_alerce\": 0, \"liquidated_alerce\": 1}]");

        JobOutcome outcome = run(AlerceFixtures.arrivalPayload());
        assertEquals(JobOutcome.SKIPPED, outcome.outcome());
        assertTrue(outcome.detail().contains("liquidated"), outcome.detail());
    }

    @Test
    void invalidPayloadFailsWithoutRetry() {
        for (String field : List.of(AlerceTms.PAYLOAD_SERVICE_CODE, AlerceTms.PAYLOAD_DELEGATE_CODE,
                AlerceTms.PAYLOAD_ARRIVAL_AT)) {
            Map<String, Object> payload = AlerceFixtures.arrivalPayload();
            payload.remove(field);
            assertThrows(NonRetryableJobException.class, () -> run(payload), field);
        }
        assertTrue(transport.calls.isEmpty());
    }

    @Test
    void commentIsOptional() throws Exception {
        transport.reply("LlegadaViajes", 200, "{\"code\":\"OK\"}");
        Map<String, Object> payload = AlerceFixtures.arrivalPayload();
        payload.remove(AlerceTms.PAYLOAD_COMMENT);

        assertEquals(JobOutcome.SUCCEEDED, run(payload).outcome());
        assertEquals("", JSON.readTree(transport.callsTo("LlegadaViajes").get(0).body()).get("Observaciones").asText());
    }

    @Test
    void theTraceHidesTokensAndBasicAuth() {
        transport.reply("LlegadaViajes", 200, "{\"code\":\"OK\"}");
        JobHttpTrace.begin();

        run(AlerceFixtures.arrivalPayload());

        List<Map<String, Object>> trace = JobHttpTrace.end();
        assertEquals(3, trace.size());
        String text = trace.toString();
        assertFalse(text.contains("tok-123"), text);
        assertFalse(text.contains("key-456"), text);
        assertFalse(text.contains("tms-pass"), text);
        assertFalse(text.contains(Base64.getEncoder().encodeToString("tms-user:tms-pass".getBytes(StandardCharsets.UTF_8))), text);
    }

    @Test
    void notReadyWithoutAConfiguredConnection() {
        connections.configured = false;
        assertFalse(handler.isReady());
    }
}
