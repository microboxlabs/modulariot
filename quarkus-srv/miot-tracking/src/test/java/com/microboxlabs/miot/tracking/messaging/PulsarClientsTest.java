package com.microboxlabs.miot.tracking.messaging;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.Optional;
import org.apache.pulsar.client.api.Authentication;
import org.apache.pulsar.client.api.ClientBuilder;
import org.apache.pulsar.client.impl.ClientBuilderImpl;
import org.junit.jupiter.api.Test;

class PulsarClientsTest {

    private static final String URL = "pulsar://localhost:6650";

    @Test
    void sendsTheTokenWhenConfigured() throws Exception {
        Authentication authentication = authentication(PulsarClients.builder(URL, Optional.of("a.b.c")));

        assertEquals("token", authentication.getAuthMethodName());
        assertEquals("a.b.c", authentication.getAuthData().getCommandData());
    }

    @Test
    void connectsWithoutAuthenticationByDefault() {
        assertEquals("none", authentication(PulsarClients.builder(URL, Optional.empty())).getAuthMethodName());
    }

    private static Authentication authentication(ClientBuilder builder) {
        return ((ClientBuilderImpl) builder).getClientConfigurationData().getAuthentication();
    }
}
