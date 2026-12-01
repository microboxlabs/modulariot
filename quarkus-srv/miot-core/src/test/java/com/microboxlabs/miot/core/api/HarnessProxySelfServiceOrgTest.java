package com.microboxlabs.miot.core.api;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.is;

import com.github.tomakehurst.wiremock.client.WireMock;
import com.microboxlabs.miot.core.auth.HarnessProxyTestProfile;
import com.microboxlabs.miot.core.auth.HarnessProxyTestProfile.WireMockLifecycle;
import com.microboxlabs.miot.core.auth.TestTokenFactory;
import io.agroal.api.AgroalDataSource;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.junit.TestProfile;
import io.restassured.http.ContentType;
import jakarta.inject.Inject;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

/** An organization created through self-service reaches the harness with its generated tenant code. */
@QuarkusTest
@TestProfile(HarnessProxyTestProfile.class)
class HarnessProxySelfServiceOrgTest {

    private static final String SLUG = "selfsvc-harness";
    private static final String EMAIL = "owner@selfsvc-harness.test";

    @Inject
    AgroalDataSource ds;

    @AfterEach
    void clean() throws SQLException {
        try (Connection c = ds.getConnection(); var st = c.createStatement()) {
            st.executeUpdate("DELETE FROM miot_core.organizations WHERE slug = '" + SLUG + "'");
            st.executeUpdate("DELETE FROM miot_iam.iam_audit_event WHERE target = '" + SLUG + "'");
            st.executeUpdate("DELETE FROM miot_iam.iam_user WHERE email = '" + EMAIL + "'");
        }
    }

    @Test
    void listingRunsSendsTheGeneratedTenantCode() {
        WireMockLifecycle.server().resetAll();
        WireMockLifecycle.server().stubFor(WireMock.get(WireMock.urlPathEqualTo("/runs"))
                .willReturn(WireMock.aResponse().withStatus(200)
                        .withHeader("Content-Type", "application/json").withBody("[]")));
        String token = "Bearer " + TestTokenFactory.signWebToken(EMAIL, TestTokenFactory.WEB_AUDIENCE,
                Map.of("email_verified", true));

        given().header("Authorization", token).contentType(ContentType.JSON)
                .body(Map.of("slug", SLUG, "name", "Harness"))
                .when().post("/api/v1/me/organizations")
                .then().statusCode(201);
        given().header("Authorization", token)
                .when().get("/api/v1/orgs/" + SLUG + "/harness/runs")
                .then().statusCode(200).body("size()", is(0));

        WireMockLifecycle.server().verify(WireMock.getRequestedFor(WireMock.urlPathEqualTo("/runs"))
                .withHeader("X-Miot-Tenant-Client-Id", WireMock.matching("org-[0-9a-f-]{36}")));
    }
}
