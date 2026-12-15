package com.microboxlabs.miot.integrations.alerce;

import static com.microboxlabs.miot.integrations.alerce.AlerceFixtures.ORDER_OK;
import static com.microboxlabs.miot.integrations.alerce.AlerceFixtures.ORDER_REJECTED;
import static com.microboxlabs.miot.integrations.alerce.AlerceFixtures.STATUS_CLEAR;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.microboxlabs.miot.integrations.domain.AsyncJob;
import com.microboxlabs.miot.integrations.jobs.JobHttpTrace;
import com.microboxlabs.miot.integrations.jobs.JobOutcome;
import com.microboxlabs.miot.integrations.jobs.NonRetryableJobException;
import com.microboxlabs.miot.integrations.service.ConnectionNotConfiguredException;
import java.io.IOException;
import java.net.ConnectException;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

class AlerceDeliveryHandlerTest {

    private static final ObjectMapper JSON = new ObjectMapper();

    private final AlerceFixtures.FakeTransport transport = new AlerceFixtures.FakeTransport()
            .reply("fn_status_alerce", 200, STATUS_CLEAR);
    private final AlerceFixtures.FakeConnections connections = new AlerceFixtures.FakeConnections();
    private final AlerceFixtures.FakeJobs jobs = new AlerceFixtures.FakeJobs();
    private final AlerceDeliveryHandler handler =
            new AlerceDeliveryHandler(connections, AlerceFixtures.client(transport), jobs);

    @AfterEach
    void closeTrace() {
        JobHttpTrace.end();
    }

    private JobOutcome handleDefault() {
        return handler.handle(job(AlerceFixtures.deliveryPayload()));
    }

    private AsyncJob job(Map<String, Object> payload) {
        return AlerceFixtures.job("job-1", AlerceTms.JOB_DELIVERY, payload, "listener");
    }

    @Test
    void sendsOneOrderPerExpeditionWithServiceCodeDeliveredAtAndToken() throws Exception {
        transport.reply("enviaOrden", 200, ORDER_OK);

        JobOutcome outcome = handler.handle(job(AlerceFixtures.deliveryPayload()));

        assertEquals(JobOutcome.SUCCEEDED, outcome.outcome());
        assertEquals(List.of("3527418", "3527419"), outcome.result().get("expeditions"));
        List<AlerceFixtures.Call> orders = transport.callsTo("enviaOrden");
        assertEquals(2, orders.size());
        String[][] expected = {{"3527418", "E-1"}, {"3527419", "E-2"}};
        for (int i = 0; i < 2; i++) {
            JsonNode body = JSON.readTree(orders.get(i).body());
            assertEquals("SITRANS", body.get("organizacion").asText());
            assertEquals("000", body.get("delegacion").asText());
            assertEquals("ABCD12", body.get("repartidor").asText());
            // md5("000@SITRANS#enviaOrden|ABCD12|s33d"), computed outside the code under test.
            assertEquals("6d6aef96083aab8230a81d6c0d8dc27c", body.get("token").asText());
            JsonNode expedition = body.get("datos").get("expedicion");
            assertEquals(expected[i][0], expedition.get("expedicion").asText());
            assertEquals(expected[i][1], expedition.get("envio").asText());
            assertEquals("S-100", expedition.get("hoja").asText());
            assertEquals("E", expedition.get("operacion").asText());
            // 2026-12-10T15:04:05Z in America/Santiago (UTC-3 in December).
            assertEquals("10-12-2026 12:04:05", expedition.get("fecha_inicio").asText());
            assertEquals("10-12-2026 12:04:05", expedition.get("fecha_fin").asText());
            assertEquals("1-9", expedition.get("nombre_firmante").asText());
            assertEquals("CV", expedition.get("doc_firmante").asText());
            String basic = "Basic " + Base64.getEncoder()
                    .encodeToString("order-user:order-pass".getBytes(StandardCharsets.UTF_8));
            assertEquals(basic, orders.get(i).headers().get("Authorization"));
            assertEquals("/diana/enviaOrden", orders.get(i).url().getPath());
        }
    }

    @Test
    void aRetrySendsTheSameDatesBecauseTheyComeFromThePayload() {
        transport.reply("enviaOrden", 200, ORDER_OK);
        handler.handle(job(AlerceFixtures.deliveryPayload()));
        handler.handle(job(AlerceFixtures.deliveryPayload()));

        List<AlerceFixtures.Call> orders = transport.callsTo("enviaOrden");
        assertEquals(4, orders.size());
        assertEquals(orders.get(0).body(), orders.get(2).body());
    }

    @Test
    void rejectionFailsRetryablyAndKeepsTheResponseInTheTrace() {
        transport.reply("enviaOrden", 200, ORDER_REJECTED);
        JobHttpTrace.begin();

        AlerceCallException error = assertThrows(AlerceCallException.class,
                this::handleDefault);

        assertTrue(error.getMessage().contains("Expedicion no existe"), error.getMessage());
        List<Map<String, Object>> trace = JobHttpTrace.end();
        Map<String, Object> order = trace.get(trace.size() - 1);
        assertEquals(200, order.get("status"));
        assertEquals(ORDER_REJECTED, order.get("responseBody"));
    }

    @Test
    void responseWithoutAcknowledgementFails() {
        transport.reply("enviaOrden", 200, "{\"status\":\"OK\"}");

        AlerceCallException error = assertThrows(AlerceCallException.class,
                this::handleDefault);
        assertTrue(error.getMessage().contains("no acknowledgement"), error.getMessage());
    }

    @Test
    void acknowledgementAsTextIsNotAccepted() {
        transport.reply("enviaOrden", 200, "{\"resultados\":{\"correcto\":\"true\"}}");

        assertThrows(AlerceCallException.class, this::handleDefault);
    }

    @Test
    void non2xxFails() {
        transport.reply("enviaOrden", 500, "{\"resultados\":{\"correcto\":true}}");

        AlerceCallException error = assertThrows(AlerceCallException.class,
                this::handleDefault);
        assertTrue(error.getMessage().contains("HTTP 500"), error.getMessage());
    }

    @Test
    void transportErrorFailsAndIsTraced() {
        transport.fail("enviaOrden", new ConnectException("Connection refused"));
        JobHttpTrace.begin();

        assertThrows(AlerceCallException.class, this::handleDefault);

        List<Map<String, Object>> trace = JobHttpTrace.end();
        Map<String, Object> order = trace.get(trace.size() - 1);
        assertFalse(order.containsKey("status"));
        assertEquals("ConnectException", order.get("error"));
    }

    @Test
    void secondExpeditionFailingFailsTheJob() {
        transport.reply("enviaOrden", 200, ORDER_OK).reply("enviaOrden", 200, ORDER_REJECTED);

        assertThrows(AlerceCallException.class, this::handleDefault);
        assertEquals(2, transport.callsTo("enviaOrden").size());
    }

    @Test
    void skipsWhenTheLedgerAlreadyHasASucceededDeliveryForTheService() {
        jobs.succeeded.add(AlerceFixtures.finishedDelivery("job-0", "SUCCEEDED"));

        JobOutcome outcome = handler.handle(job(AlerceFixtures.deliveryPayload()));

        assertEquals(JobOutcome.SKIPPED, outcome.outcome());
        assertTrue(outcome.detail().contains("job-0"), outcome.detail());
        assertTrue(transport.calls.isEmpty());
        assertEquals(List.of(AlerceFixtures.TENANT, AlerceTms.JOB_DELIVERY, "S-100", "job-1"), jobs.queries.getFirst());
    }

    @Test
    void aSkippedDeliveryDoesNotCountAsAnEarlierSend() {
        jobs.succeeded.add(AlerceFixtures.finishedDelivery("job-0", "SKIPPED"));
        transport.reply("enviaOrden", 200, ORDER_OK);

        assertEquals(JobOutcome.SUCCEEDED, handler.handle(job(AlerceFixtures.deliveryPayload())).outcome());
    }

    @Test
    void theJobItselfDoesNotCountAsAnEarlierSend() {
        jobs.succeeded.add(AlerceFixtures.finishedDelivery("job-1", "SUCCEEDED"));
        transport.reply("enviaOrden", 200, ORDER_OK);

        assertEquals(JobOutcome.SUCCEEDED, handler.handle(job(AlerceFixtures.deliveryPayload())).outcome());
    }

    @Test
    void aManualRetrySendsEvenWhenTheLedgerHasASucceededDelivery() {
        jobs.succeeded.add(AlerceFixtures.finishedDelivery("job-0", "SUCCEEDED"));
        transport.reply("enviaOrden", 200, ORDER_OK);

        JobOutcome outcome = handler.handle(
                AlerceFixtures.job("job-1", AlerceTms.JOB_DELIVERY, AlerceFixtures.deliveryPayload(), "manual"));

        assertEquals(JobOutcome.SUCCEEDED, outcome.outcome());
        assertTrue(jobs.queries.isEmpty());
    }

    @Test
    void anUnreachableLedgerMakesAutomaticDeliveryRetryableWithoutSending() {
        jobs.error = new IllegalStateException("db down");

        assertThrows(AlerceCallException.class, this::handleDefault);
        assertTrue(transport.calls.isEmpty());
    }

    @Test
    void skipsALiquidatedService() {
        transport.replies.clear();
        transport.reply("fn_status_alerce", 200,
                "{\"arrival_alerce\": 1, \"delivered_alerce\": 0, \"liquidated_alerce\": 1}");

        JobOutcome outcome = handler.handle(job(AlerceFixtures.deliveryPayload()));

        assertEquals(JobOutcome.SKIPPED, outcome.outcome());
        assertTrue(outcome.detail().contains("liquidated"), outcome.detail());
        assertTrue(transport.callsTo("enviaOrden").isEmpty());
    }

    @Test
    void aBooleanLiquidatedFlagAlsoSkips() {
        transport.replies.clear();
        transport.reply("fn_status_alerce", 200, "{\"liquidated_alerce\": true}");

        assertEquals(JobOutcome.SKIPPED, handler.handle(job(AlerceFixtures.deliveryPayload())).outcome());
    }

    @Test
    void deliveredAlerceDoesNotSkipTheSend() {
        transport.replies.clear();
        transport.reply("fn_status_alerce", 200,
                "{\"arrival_alerce\": 1, \"delivered_alerce\": 1, \"liquidated_alerce\": 0}")
                .reply("enviaOrden", 200, ORDER_OK);

        assertEquals(JobOutcome.SUCCEEDED, handler.handle(job(AlerceFixtures.deliveryPayload())).outcome());
        assertEquals(2, transport.callsTo("enviaOrden").size());
    }

    @Test
    void statusReadFailureFailsRetryably() {
        transport.replies.clear();
        transport.fail("fn_status_alerce", new IOException("timeout"));

        assertThrows(AlerceCallException.class, this::handleDefault);
        assertTrue(transport.callsTo("enviaOrden").isEmpty());
    }

    @Test
    void missingOrUnreadableStatusStopsBeforeAnyOrder() {
        transport.replies.clear();
        for (String body : List.of("[]", "{}", "{\"error\":\"down\"}", "{\"liquidated_alerce\":2}")) {
            transport.reply("fn_status_alerce", 200, body);
        }

        for (int i = 0; i < 4; i++) {
            assertThrows(AlerceCallException.class, this::handleDefault);
        }
        assertTrue(transport.callsTo("enviaOrden").isEmpty());
    }

    @Test
    void invalidPayloadFailsWithoutRetry() {
        for (String field : List.of(AlerceTms.PAYLOAD_SERVICE_CODE, AlerceTms.PAYLOAD_TRUCK_LICENSE_PLATE,
                AlerceTms.PAYLOAD_DELIVERED_AT, AlerceTms.PAYLOAD_EXPEDITIONS)) {
            Map<String, Object> payload = AlerceFixtures.deliveryPayload();
            payload.remove(field);
            AsyncJob invalid = job(payload);
            assertThrows(NonRetryableJobException.class, () -> handler.handle(invalid), field);
        }
        Map<String, Object> badDate = AlerceFixtures.deliveryPayload();
        badDate.put(AlerceTms.PAYLOAD_DELIVERED_AT, "2026-12-10 15:04");
        AsyncJob badDateJob = job(badDate);
        assertThrows(NonRetryableJobException.class, () -> handler.handle(badDateJob));
        Map<String, Object> noNumber = AlerceFixtures.deliveryPayload();
        noNumber.put(AlerceTms.PAYLOAD_EXPEDITIONS, List.of(Map.of(AlerceTms.EXPEDITION_CODE, 1)));
        AsyncJob noNumberJob = job(noNumber);
        assertThrows(NonRetryableJobException.class, () -> handler.handle(noNumberJob));
        assertTrue(transport.calls.isEmpty());
    }

    @Test
    void rejectsStructuredAndBooleanIdentifiersEvenWhenTheServiceWasAlreadySent() {
        jobs.succeeded.add(AlerceFixtures.finishedDelivery("job-0", "SUCCEEDED"));
        var payload = AlerceFixtures.deliveryPayload();
        payload.put(AlerceTms.PAYLOAD_EXPEDITIONS, List.of(Map.of("code", Map.of("unexpected", 1), "number", "E-1")));
        AsyncJob invalidCode = job(payload);
        assertThrows(NonRetryableJobException.class, () -> handler.handle(invalidCode));
        payload.put(AlerceTms.PAYLOAD_EXPEDITIONS, List.of(Map.of("code", "E-1", "number", false)));
        AsyncJob invalidNumber = job(payload);
        assertThrows(NonRetryableJobException.class, () -> handler.handle(invalidNumber));
        assertTrue(transport.calls.isEmpty());
    }

    @Test
    void notReadyWithoutAConfiguredConnection() {
        connections.configured = false;
        assertFalse(handler.isReady());
    }

    @Test
    void missingConnectionFailsRetryably() {
        connections.settingsError = new ConnectionNotConfiguredException("none");

        RuntimeException error = assertThrows(RuntimeException.class,
                this::handleDefault);
        assertFalse(error instanceof NonRetryableJobException);
    }

    @Test
    void theTraceHidesBasicAuthAndToken() {
        transport.reply("enviaOrden", 200, ORDER_OK);
        JobHttpTrace.begin();

        handler.handle(job(AlerceFixtures.deliveryPayload()));

        String trace = JobHttpTrace.end().toString();
        assertFalse(trace.contains("6d6aef96083aab8230a81d6c0d8dc27c"), trace);
        assertFalse(trace.contains("s33d"), trace);
        assertFalse(trace.contains(Base64.getEncoder().encodeToString(
                "order-user:order-pass".getBytes(StandardCharsets.UTF_8))), trace);
        assertTrue(trace.contains("<redacted>"), trace);
    }

    @Test
    void redactsEchoedOrderCredentialsFromRejectionAndTrace() {
        transport.reply("enviaOrden", 400, """
                {"message":"Expedicion no existe: 6d6aef96083aab8230a81d6c0d8dc27c",
                 "details":["order-pass", "s33d"], "TOKEN":"unexpected-token"}
                """);
        JobHttpTrace.begin();

        AlerceCallException error = assertThrows(AlerceCallException.class, this::handleDefault);
        String diagnostic = error.getMessage() + JobHttpTrace.end();
        assertTrue(diagnostic.contains("Expedicion no existe"));
        for (String secret : List.of("6d6aef96083aab8230a81d6c0d8dc27c", "order-pass", "s33d", "unexpected-token")) {
            assertFalse(diagnostic.contains(secret));
        }
    }
}
