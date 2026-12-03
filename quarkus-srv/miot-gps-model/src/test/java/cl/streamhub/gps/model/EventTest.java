package cl.streamhub.gps.model;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

class EventTest {

    private static final String FRAME = """
            {"requestId":"r-1","clientId":"c-1","timestamp":"2026-11-05T12:00:00Z",
             "payload":{"asset_id":"TEST01","timestamp":"2026-11-05T12:00:00Z",
                        "gps":{"latitude":-33.45,"longitude":-70.66},
                        "events":[{"event_type":"speeding","timestamp":"2026-11-05T12:00:00Z",
                                   "severity":"medium","description":"Speeding over limit"%s,
                                   "additional_info":{"speed_at_event":95.0}}]}}
            """;

    @Test
    void absentThresholdExceededStaysAbsent() {
        AssetTrackingData data = EnvelopedMessage.fromJson(FRAME.formatted("")).getPayload();
        Event event = data.getEvents().get(0);

        assertNull(event.getThresholdExceeded());
        assertFalse(event.isThresholdExceeded());
        String json = data.toJson();
        assertFalse(json.contains("threshold_exceeded"));
        assertTrue(json.contains("\"event_type\":\"speeding\""));
    }

    @Test
    void nullThresholdExceededStaysAbsent() {
        AssetTrackingData data = EnvelopedMessage.fromJson(FRAME.formatted(",\"threshold_exceeded\":null"))
                .getPayload();

        assertNull(data.getEvents().get(0).getThresholdExceeded());
        assertFalse(data.toJson().contains("threshold_exceeded"));
    }

    @Test
    void thresholdExceededValuesAreKept() {
        AssetTrackingData yes = EnvelopedMessage.fromJson(FRAME.formatted(",\"threshold_exceeded\":true"))
                .getPayload();
        AssetTrackingData no = EnvelopedMessage.fromJson(FRAME.formatted(",\"threshold_exceeded\":false"))
                .getPayload();

        assertTrue(yes.getEvents().get(0).isThresholdExceeded());
        assertTrue(yes.toJson().contains("\"threshold_exceeded\":true"));
        assertEquals(Boolean.FALSE, no.getEvents().get(0).getThresholdExceeded());
        assertTrue(no.toJson().contains("\"threshold_exceeded\":false"));
    }

    @Test
    void dataKeepsItsFieldsThroughARoundTrip() {
        String frame = FRAME.formatted(",\"data\":{\"limit_kph\":60.0,\"lookup\":{\"source\":\"cache\"}}");
        AssetTrackingData data = EnvelopedMessage.fromJson(frame).getPayload();

        Event event = data.getEvents().get(0);
        assertEquals(60.0, event.getData().get("limit_kph"));
        assertTrue(data.toJson().contains("\"data\":{\"limit_kph\":60.0,\"lookup\":{\"source\":\"cache\"}}"));
    }

    @Test
    void absentDataStaysAbsent() {
        AssetTrackingData data = EnvelopedMessage.fromJson(FRAME.formatted("")).getPayload();

        assertNull(data.getEvents().get(0).getData());
        assertFalse(data.toJson().contains("\"data\""));
    }
}
