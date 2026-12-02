package com.microboxlabs.miot.integrations.events;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import io.smallrye.mutiny.helpers.test.AssertSubscriber;
import io.vertx.core.json.JsonObject;
import jakarta.ws.rs.ServiceUnavailableException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;

class JobEventBusTest {

    private static JsonObject frame(String tenant, String jobId, String error) {
        return new JsonObject().put("eventType", JobEventEmitter.EVENT_TYPE).put("tenantId", tenant)
                .put("payload", new JsonObject().put("jobId", jobId).put("transition", "failed")
                        .put("lastError", error));
    }

    @Test
    void aNotificationReachesOnlyTheBrowsersOfItsTenant() {
        JobEventBus bus = new JobEventBus(() -> null, null, true);
        AssertSubscriber<String> mine = subscribeToJobIds(bus, "tenant-a");
        AssertSubscriber<String> other = subscribeToJobIds(bus, "tenant-b");

        try {
            bus.dispatch(frame("tenant-a", "job-1", null).encode());
            bus.dispatch("not json");
            bus.dispatch(frame("tenant-b", "job-2", null).encode());

            mine.awaitItems(1, Duration.ofSeconds(5));
            other.awaitItems(1, Duration.ofSeconds(5));
            assertEquals(List.of("job-1"), mine.getItems());
            assertEquals(List.of("job-2"), other.getItems());
        } finally {
            mine.cancel();
            other.cancel();
        }
    }

    private static AssertSubscriber<String> subscribeToJobIds(JobEventBus bus, String tenant) {
        return bus.stream(tenant).filter(f -> !"ping".equals(f.getString("eventType")))
                .map(f -> f.getJsonObject("payload").getString("jobId"))
                .subscribe().withSubscriber(AssertSubscriber.create(10));
    }

    @Test
    void aFrameTooLongForANotificationGoesWithoutItsError() {
        String small = JobEventBus.fit(frame("tenant-a", "job-1", "short"));
        assertEquals("short", new JsonObject(small).getJsonObject("payload").getString("lastError"));

        String big = JobEventBus.fit(frame("tenant-a", "job-2", "x".repeat(JobEventBus.MAX_FRAME)));
        JsonObject payload = new JsonObject(big).getJsonObject("payload");
        assertNull(payload.getString("lastError"));
        assertEquals("job-2", payload.getString("jobId"));
        assertTrue(big.getBytes(StandardCharsets.UTF_8).length <= JobEventBus.MAX_FRAME);
    }

    @Test
    void multibyteErrorsRespectTheByteBudgetWithoutChangingTheOriginalFrame() {
        String error = "界".repeat(3000);
        JsonObject original = frame("tenant-a", "job-utf8", error);
        String fitted = JobEventBus.fit(original);
        assertNull(new JsonObject(fitted).getJsonObject("payload").getString("lastError"));
        assertTrue(fitted.getBytes(StandardCharsets.UTF_8).length <= JobEventBus.MAX_FRAME);
        assertEquals(error, original.getJsonObject("payload").getString("lastError"));
    }

    @Test
    void anUnboundedPayloadOperationCannotOverflowTheNotificationAfterDroppingItsError() {
        JsonObject original = frame("tenant-a", "job-op", "short");
        String operation = "界".repeat(3000);
        original.getJsonObject("payload").put("jobOp", operation);
        String fitted = JobEventBus.fit(original);
        JsonObject payload = new JsonObject(fitted).getJsonObject("payload");
        assertNull(payload.getString("jobOp"));
        assertEquals("job-op", payload.getString("jobId"));
        assertTrue(fitted.getBytes(StandardCharsets.UTF_8).length <= JobEventBus.MAX_FRAME);
        assertEquals(operation, original.getJsonObject("payload").getString("jobOp"));
    }

    @Test
    void aDisabledBusHasNoStream() {
        JobEventBus bus = new JobEventBus(() -> null, null, false);
        assertThrows(ServiceUnavailableException.class, () -> bus.stream("tenant-a"));
    }

    @Test
    void theEmitterPublishesEachTransitionToTheBus() {
        List<JsonObject> published = new ArrayList<>();
        JobEventBus bus = new JobEventBus(() -> null, null, true) {
            @Override
            public void publish(JsonObject frame) {
                published.add(frame);
            }
        };
        JobEventEmitter emitter = new JobEventEmitter(Optional.empty(), bus);

        assertTrue(emitter.isLive());
        emitter.emit(JobEventEmitterTest.job(), "claimed");

        assertEquals(1, published.size());
        assertEquals("claimed", published.get(0).getJsonObject("payload").getString("transition"));
        assertTrue(!new JobEventEmitter(Optional.empty()).isLive(), "without a bus the console is not live");
    }
}
