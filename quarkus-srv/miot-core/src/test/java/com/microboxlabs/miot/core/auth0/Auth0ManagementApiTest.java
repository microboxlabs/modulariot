package com.microboxlabs.miot.core.auth0;

import static org.junit.jupiter.api.Assertions.assertEquals;

import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.util.Map;
import org.junit.jupiter.api.Test;

class Auth0ManagementApiTest {

    @Test
    void aRefusalCarriesAuth0sMessage() {
        WebApplicationException refused = Auth0ManagementApi.refusal(Response.status(403)
                .entity(Map.of("statusCode", 403, "message", "You reached the limit of entities of this type"))
                .build());

        assertEquals(403, refused.getResponse().getStatus());
        assertEquals("HTTP 403: You reached the limit of entities of this type", refused.getMessage());
    }

    @Test
    void aTokenRefusalCarriesItsDescription() {
        WebApplicationException refused = Auth0ManagementApi.refusal(Response.status(401)
                .entity(Map.of("error", "access_denied", "error_description", "Unauthorized"))
                .build());

        assertEquals("HTTP 401: Unauthorized", refused.getMessage());
    }

    @Test
    void aRefusalWithoutAJsonBodyKeepsTheStatus() {
        WebApplicationException refused = Auth0ManagementApi.refusal(Response.status(502)
                .entity("<html>Bad Gateway</html>")
                .build());

        assertEquals(502, refused.getResponse().getStatus());
        assertEquals("HTTP 502 Bad Gateway", refused.getMessage());
    }
}
