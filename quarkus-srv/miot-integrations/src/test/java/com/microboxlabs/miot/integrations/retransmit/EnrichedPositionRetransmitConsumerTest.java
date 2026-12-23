package com.microboxlabs.miot.integrations.retransmit;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.Optional;
import org.apache.pulsar.client.api.Authentication;
import org.apache.pulsar.client.api.ClientBuilder;
import org.apache.pulsar.client.impl.ClientBuilderImpl;
import org.junit.jupiter.api.Test;

class EnrichedPositionRetransmitConsumerTest {

    private static final String URL = "pulsar://localhost:6650";

    @Test
    void sendsTheTokenWhenConfigured() throws Exception {
        Authentication authentication = authentication(EnrichedPositionRetransmitConsumer.clientBuilder(URL, Optional.of("a.b.c")));

        assertEquals("token", authentication.getAuthMethodName());
        assertEquals("a.b.c", authentication.getAuthData().getCommandData());
    }

    @Test
    void connectsWithoutAuthenticationByDefault() {
        assertEquals("none", authentication(EnrichedPositionRetransmitConsumer.clientBuilder(URL, Optional.empty())).getAuthMethodName());
    }

    private static Authentication authentication(ClientBuilder builder) {
        return ((ClientBuilderImpl) builder).getClientConfigurationData().getAuthentication();
    }
}
