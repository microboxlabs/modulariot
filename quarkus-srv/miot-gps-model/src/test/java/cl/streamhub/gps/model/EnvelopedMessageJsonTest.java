package cl.streamhub.gps.model;

import static org.junit.jupiter.api.Assertions.assertEquals;

import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;

class EnvelopedMessageJsonTest {

    /** Same settings as the Quarkus default ObjectMapper that consumers serialize frames with. */
    private static final ObjectMapper QUARKUS_LIKE = new ObjectMapper()
            .registerModule(new JavaTimeModule())
            .disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS)
            .disable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
            .disable(DeserializationFeature.ADJUST_DATES_TO_CONTEXT_TIME_ZONE);

    @Test
    void fullFrameSerializesToTheRecordedJson() throws IOException {
        EnvelopedMessage frame = QUARKUS_LIKE.readValue(resource("frames/full.json"), EnvelopedMessage.class);

        assertEquals(resource("frames/full.expected.json").strip(), QUARKUS_LIKE.writeValueAsString(frame));
    }

    private static String resource(String path) throws IOException {
        try (InputStream in = EnvelopedMessageJsonTest.class.getClassLoader().getResourceAsStream(path)) {
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        }
    }
}
