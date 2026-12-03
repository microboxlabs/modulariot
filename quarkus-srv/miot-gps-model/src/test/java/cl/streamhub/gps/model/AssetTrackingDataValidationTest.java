package cl.streamhub.gps.model;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import jakarta.validation.ValidatorFactory;
import java.util.Set;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

class AssetTrackingDataValidationTest {

    private static final String FRAME = """
            {"requestId":"r-1","clientId":"c-1","timestamp":"2026-11-30T12:00:00Z",
             "payload":{%s"timestamp":"2026-11-30T12:00:00Z",
                        "gps":{"latitude":-33.45,"longitude":-70.66}}}
            """;

    private static ValidatorFactory factory;
    private static Validator validator;

    @BeforeAll
    static void setUp() {
        factory = Validation.buildDefaultValidatorFactory();
        validator = factory.getValidator();
    }

    @AfterAll
    static void tearDown() {
        factory.close();
    }

    @Test
    void missingAssetIdIsAViolation() {
        AssetTrackingData data = EnvelopedMessage.fromJson(FRAME.formatted("")).getPayload();

        Set<ConstraintViolation<AssetTrackingData>> violations = validator.validate(data);

        assertEquals(1, violations.size());
        assertEquals("assetId", violations.iterator().next().getPropertyPath().toString());
    }

    @Test
    void frameWithAssetIdIsValid() {
        AssetTrackingData data = EnvelopedMessage.fromJson(FRAME.formatted("\"asset_id\":\"ABCD12\",")).getPayload();

        assertTrue(validator.validate(data).isEmpty());
    }
}
