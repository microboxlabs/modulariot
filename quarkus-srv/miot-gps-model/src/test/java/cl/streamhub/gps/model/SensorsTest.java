package cl.streamhub.gps.model;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

class SensorsTest {

    private static final String FRAME = """
            {"requestId":"r-1","clientId":"c-1","timestamp":"2026-10-21T12:00:00Z",
             "payload":{"asset_id":"ABCD12","timestamp":"2026-10-21T12:00:00Z",
                        "gps":{"latitude":-33.45,"longitude":-70.66},
                        "sensors":{"engine_status":true,"panic_button":%s}}}
            """;

    @Test
    void panicButtonSurvivesTheRoundTrip() {
        AssetTrackingData data = EnvelopedMessage.fromJson(FRAME.formatted("true")).getPayload();

        assertTrue(data.getSensors().isPanicButton());
        assertTrue(data.toJson().contains("\"panic_button\":true"));
    }

    @Test
    void panicButtonFalseIsKept() {
        AssetTrackingData data = EnvelopedMessage.fromJson(FRAME.formatted("false")).getPayload();

        assertEquals(Boolean.FALSE, data.getSensors().getPanicButton());
        assertTrue(data.toJson().contains("\"panic_button\":false"));
    }

    @Test
    void absentPanicButtonStaysAbsent() {
        String frame = FRAME.replace(",\"panic_button\":%s", "");
        AssetTrackingData data = EnvelopedMessage.fromJson(frame).getPayload();

        assertNull(data.getSensors().getPanicButton());
        assertFalse(data.getSensors().isPanicButton());
        assertFalse(data.toJson().contains("panic_button"));
    }

    @Test
    void legacyButtonPanicIsReadAsPanicButton() {
        String frame = FRAME.replace("panic_button", "button_panic").formatted("true");
        AssetTrackingData data = EnvelopedMessage.fromJson(frame).getPayload();

        assertTrue(data.getSensors().isPanicButton());
        assertTrue(data.toJson().contains("\"panic_button\":true"));
        assertFalse(data.toJson().contains("button_panic"));
    }

    @Test
    void absentEngineStatusStaysAbsent() {
        String frame = FRAME.replace("\"engine_status\":true,", "").formatted("true");
        AssetTrackingData data = EnvelopedMessage.fromJson(frame).getPayload();

        assertNull(data.getSensors().getEngineStatus());
        assertFalse(data.getSensors().isEngineStatus());
        assertFalse(data.toJson().contains("engine_status"));
    }

    @Test
    void nullEngineStatusStaysAbsent() {
        String frame = FRAME.replace("\"engine_status\":true", "\"engine_status\":null").formatted("true");
        AssetTrackingData data = EnvelopedMessage.fromJson(frame).getPayload();

        assertNull(data.getSensors().getEngineStatus());
        assertFalse(data.toJson().contains("engine_status"));
    }
}
