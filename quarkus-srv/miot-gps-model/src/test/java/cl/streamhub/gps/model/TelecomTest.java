package cl.streamhub.gps.model;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

class TelecomTest {

    private static final String FRAME = """
            {"requestId":"r-1","clientId":"c-1","timestamp":"2026-11-17T12:00:00Z",
             "payload":{"asset_id":"ABCD12","timestamp":"2026-11-17T12:00:00Z",
                        "gps":{"latitude":-33.45,"longitude":-70.66},
                        "telecom":{"iccid":"8956012345678901234"%s}}}
            """;

    @Test
    void imeiSurvivesTheRoundTrip() {
        AssetTrackingData data =
                EnvelopedMessage.fromJson(FRAME.formatted(",\"imei\":\"863719062160560\"")).getPayload();

        assertEquals("863719062160560", data.getTelecom().getImei());
        assertEquals("8956012345678901234", data.getTelecom().getIccid());
        assertTrue(data.toJson().contains("\"imei\":\"863719062160560\""));
    }

    @Test
    void absentImeiStaysAbsent() {
        AssetTrackingData data = EnvelopedMessage.fromJson(FRAME.formatted("")).getPayload();

        assertNull(data.getTelecom().getImei());
        assertFalse(data.toJson().contains("imei"));
    }

    @Test
    void absentImeiIsNotWrittenByAMapperThatWritesNulls() throws Exception {
        ObjectMapper json = new ObjectMapper();
        Telecom telecom = json.readValue("{\"iccid\":\"8956012345678901234\"}", Telecom.class);

        assertFalse(json.writeValueAsString(telecom).contains("imei"));
    }
}
