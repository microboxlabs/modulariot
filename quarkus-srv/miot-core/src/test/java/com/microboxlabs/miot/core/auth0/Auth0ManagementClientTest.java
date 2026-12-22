package com.microboxlabs.miot.core.auth0;

import static com.github.tomakehurst.wiremock.client.WireMock.delete;
import static com.github.tomakehurst.wiremock.client.WireMock.deleteRequestedFor;
import static com.github.tomakehurst.wiremock.client.WireMock.jsonResponse;
import static com.github.tomakehurst.wiremock.client.WireMock.noContent;
import static com.github.tomakehurst.wiremock.client.WireMock.okJson;
import static com.github.tomakehurst.wiremock.client.WireMock.post;
import static com.github.tomakehurst.wiremock.client.WireMock.urlEqualTo;
import static com.github.tomakehurst.wiremock.core.WireMockConfiguration.options;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.github.tomakehurst.wiremock.WireMockServer;
import com.microboxlabs.miot.core.auth.PlatformTestProfile;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.junit.TestProfile;
import io.smallrye.mutiny.Uni;
import java.time.Duration;
import java.util.Optional;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** The production REST client against a local Auth0: the exception mapper is registered and reads the body. */
@QuarkusTest
@TestProfile(PlatformTestProfile.class)
class Auth0ManagementClientTest {

    private final WireMockServer auth0 = new WireMockServer(options().dynamicPort());

    @BeforeEach
    void start() {
        auth0.start();
        auth0.stubFor(post("/oauth/token")
                .willReturn(okJson("{\"access_token\":\"t\",\"expires_in\":3600}")));
    }

    @AfterEach
    void stop() {
        auth0.stop();
    }

    @Test
    void aRefusedApplicationKeepsAuth0sReason() {
        auth0.stubFor(post("/api/v2/clients").willReturn(jsonResponse(
                "{\"statusCode\":403,\"message\":\"You reached the limit of entities of this type\"}", 403)));

        assertEquals("HTTP 403: You reached the limit of entities of this type", refusedCreation().reason());
    }

    @Test
    void aMissingGpsApiKeepsAuth0sReason() {
        auth0.stubFor(post("/api/v2/clients")
                .willReturn(okJson("{\"client_id\":\"c1\",\"name\":\"acme\"}")));
        auth0.stubFor(post("/api/v2/client-grants").willReturn(jsonResponse(
                "{\"statusCode\":404,\"message\":\"Resource server not found\"}", 404)));
        auth0.stubFor(delete("/api/v2/clients/c1").willReturn(noContent()));

        assertEquals("HTTP 404: Resource server not found", refusedCreation().reason());
        auth0.verify(deleteRequestedFor(urlEqualTo("/api/v2/clients/c1")));
    }

    private Auth0Management.RefusedException refusedCreation() {
        Auth0Management management = new Auth0Management(Optional.of(auth0.baseUrl()), Optional.of("id"),
                Optional.of("secret"), Optional.of("https://gps.test/track"), "asset:track:write", Optional.empty());

        Uni<?> call = management.createM2mClient("acme", "Acme");
        return assertThrows(Auth0Management.RefusedException.class,
                () -> call.await().atMost(Duration.ofSeconds(10)));
    }
}
