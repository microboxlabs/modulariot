package com.microboxlabs.miot.edge.driver;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.time.Instant;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;

class EdgeResponsesTest {

    private static final Instant NOW = Instant.ofEpochSecond(1_700_000_100L, 500_000_000);

    @Test
    void takesTheGatewayTimeInWholeSeconds() {
        assertEquals(Instant.ofEpochSecond(1_700_000_090L), EdgeResponses.receivedAt("1700000090.987", NOW));
    }

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = {"", "abc", "NaN", "Infinity", "-1", "0", "1e300", "9223372036854775807", "1700090000"})
    void fallsBackToNowForAMissingOrImplausibleHeader(String header) {
        assertEquals(Instant.ofEpochSecond(1_700_000_100L), EdgeResponses.receivedAt(header, NOW));
    }
}
