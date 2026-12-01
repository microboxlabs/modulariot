package cl.streamhub.gps.model;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;

import org.junit.jupiter.api.Test;

/**
 * The asset-positions topic registered these fields as non-null doubles and the broker requires FULL compatibility.
 * Pulsar derives the schema from the field types, so a nullable Double here makes every producer fail to connect.
 */
class TopicSchemaTest {

    @Test
    void fieldsRegisteredAsNonNullDoublesStayPrimitive() throws Exception {
        assertEquals(double.class, Gps.class.getDeclaredField("heading").getType());
        assertEquals(double.class, Accuracy.class.getDeclaredField("horizontal").getType());
        assertEquals(double.class, Accuracy.class.getDeclaredField("vertical").getType());
    }

    @Test
    void absentPrimitiveReadingsStayAbsentInJson() {
        String frame = """
                {"requestId":"r-1","clientId":"c-1","timestamp":"2026-11-05T12:00:00Z",
                 "payload":{"asset_id":"TEST01","timestamp":"2026-11-05T12:00:00Z",
                            "gps":{"latitude":-33.45,"longitude":-70.66,"accuracy":{"hdop":0.8}}}}
                """;
        AssetTrackingData data = EnvelopedMessage.fromJson(frame).getPayload();

        assertNull(data.getGps().headingOrNull());
        assertNull(data.getGps().getAccuracy().getVertical());
        String json = data.toJson();
        assertFalse(json.contains("heading"));
        assertFalse(json.contains("horizontal"));
        assertFalse(json.contains("NaN"));
    }
}
