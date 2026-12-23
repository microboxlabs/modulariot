package com.microboxlabs.miot.tracking.messaging;

import java.util.Optional;
import java.util.concurrent.TimeUnit;
import org.apache.pulsar.client.api.AuthenticationFactory;
import org.apache.pulsar.client.api.ClientBuilder;
import org.apache.pulsar.client.api.PulsarClient;

public final class PulsarClients {

    private PulsarClients() {}

    public static ClientBuilder builder(String serviceUrl, Optional<String> token) {
        ClientBuilder builder = PulsarClient.builder()
                .serviceUrl(serviceUrl)
                .connectionTimeout(5, TimeUnit.SECONDS)
                .operationTimeout(10, TimeUnit.SECONDS);
        token.ifPresent(value -> builder.authentication(AuthenticationFactory.token(value)));
        return builder;
    }
}
