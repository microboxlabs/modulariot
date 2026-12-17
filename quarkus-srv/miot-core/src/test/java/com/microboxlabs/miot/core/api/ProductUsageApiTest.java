package com.microboxlabs.miot.core.api;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.api.Assertions.assertEquals;

import com.microboxlabs.miot.core.auth.PlatformTestProfile;
import com.microboxlabs.miot.core.auth.TestMembers;
import com.microboxlabs.miot.core.auth.TestTokenFactory;
import com.microboxlabs.miot.core.usage.ProductUsage;
import io.agroal.api.AgroalDataSource;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.junit.TestProfile;
import io.restassured.http.ContentType;
import io.restassured.response.Response;
import jakarta.inject.Inject;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** {@code POST /api/v1/orgs/{org}/products/trama/usage} and the platform read. */
@QuarkusTest
@TestProfile(PlatformTestProfile.class)
class ProductUsageApiTest {

    private static final String PREFIX = "usage-";
    private static final String ORG = PREFIX + "acme";
    private static final String DOMAIN = "@usage.test";
    private static final String MEMBER = "ana" + DOMAIN;
    private static final String PATH = "/api/v1/orgs/" + ORG + "/products/trama/usage";
    private static final String PLATFORM_PATH = "/api/v1/platform/products/trama/usage";
    private static final String INSTALLATION = "0b6f2c1e-6a1d-4d6e-9b0e-2f7a3c1d9e11";

    @Inject
    AgroalDataSource ds;

    @BeforeEach
    void seed() throws SQLException {
        exec("INSERT INTO miot_core.organizations (slug, name, tenant_client_id, active, membership_source) "
                + "VALUES ('" + ORG + "', 'Acme', 'usage-acme-client', true, 'NATIVE')");
        try (Connection c = ds.getConnection()) {
            TestMembers.addMember(c, ORG, MEMBER, "MEMBER");
        }
    }

    @AfterEach
    void clean() throws SQLException {
        exec("DELETE FROM miot_core.organizations WHERE slug LIKE '" + PREFIX + "%'");
        exec("DELETE FROM miot_iam.iam_user WHERE email LIKE '%" + DOMAIN + "'");
    }

    @Test
    void aMemberReportsAndThePlatformOwnerReadsIt() {
        post(MEMBER, report("2026-12-01T10:00:00Z", Map.of("boards", 3, "views.table", 2)))
                .then().log().ifValidationFails().statusCode(204);

        String org = "organizations.find { it.slug == '" + ORG + "' }";
        given().header("Authorization", bearer(PlatformTestProfile.OWNER_EMAIL))
                .when().get(PLATFORM_PATH)
                .then().log().ifValidationFails().statusCode(200)
                .body("product", is("trama"))
                .body(org + ".name", is("Acme"))
                .body(org + ".reports", hasSize(1))
                .body(org + ".reports[0].installation", is(INSTALLATION))
                .body(org + ".reports[0].appVersion", is("0.4.1"))
                .body(org + ".reports[0].platform", is("macos"))
                .body(org + ".reports[0].counters.boards", is(3))
                .body(org + ".reports[0].counters.'views.table'", is(2));
    }

    @Test
    void unknownCounterKeysAreDropped() throws SQLException {
        Map<String, Object> counters = new HashMap<>();
        counters.put("boards", 1);
        counters.put("customerNames", 7);
        counters.put("views.SELECT * FROM t", 1);
        post(MEMBER, report("2026-12-01T10:00:00Z", counters)).then().statusCode(204);

        assertEquals("{\"boards\": 1}", query("SELECT counters::text FROM miot_core.product_usage_report r "
                + "JOIN miot_core.organizations o ON o.id = r.organization_id WHERE o.slug = '" + ORG + "'"));
    }

    @Test
    void dataPreparationCountersAreKept() {
        Map<String, Object> counters = new HashMap<>();
        counters.put("prepSources", 2);
        counters.put("prepSteps", 5);
        counters.put("prepTables", 3);
        counters.put("boardsReadingProject", 4);
        counters.put("prepRuns", 6);
        counters.put("prepRunSeconds", 120);
        counters.put("prepRowsRead", 250000);
        counters.put("prepReadMb", 48);
        counters.put("prepStoredMb", 12);
        counters.put("prepSecretCount", 9);
        post(MEMBER, report("2026-12-01T10:00:00Z", counters)).then().statusCode(204);

        String stored = "organizations.find { it.slug == '" + ORG + "' }.reports[0].counters";
        given().header("Authorization", bearer(PlatformTestProfile.OWNER_EMAIL))
                .when().get(PLATFORM_PATH)
                .then().log().ifValidationFails().statusCode(200)
                .body(stored + ".size()", is(9))
                .body(stored + ".prepSources", is(2))
                .body(stored + ".prepSteps", is(5))
                .body(stored + ".prepTables", is(3))
                .body(stored + ".boardsReadingProject", is(4))
                .body(stored + ".prepRuns", is(6))
                .body(stored + ".prepRunSeconds", is(120))
                .body(stored + ".prepRowsRead", is(250000))
                .body(stored + ".prepReadMb", is(48))
                .body(stored + ".prepStoredMb", is(12))
                .body(stored + ".prepSecretCount", nullValue());
    }

    @Test
    void anythingButIntegerCountersAndTheFixedFieldsIsRefused() throws SQLException {
        post(MEMBER, report("2026-12-01T10:00:00Z", Map.of("boards", "three")))
                .then().statusCode(400).body("code", is(ProductUsage.COUNTER_INVALID));
        post(MEMBER, report("2026-12-01T10:00:00Z", Map.of("unknownKey", "board content")))
                .then().statusCode(400).body("code", is(ProductUsage.COUNTER_INVALID));
        post(MEMBER, report("2026-12-01T10:00:00Z", Map.of("boards", 1.5)))
                .then().statusCode(400).body("code", is(ProductUsage.COUNTER_INVALID));
        post(MEMBER, report("2026-12-01T10:00:00Z", Map.of("boards", -1)))
                .then().statusCode(400).body("code", is(ProductUsage.COUNTER_INVALID));

        Map<String, Object> extra = report("2026-12-01T10:00:00Z", Map.of("boards", 1));
        extra.put("query", "select 1");
        post(MEMBER, extra).then().statusCode(400).body("code", is(ProductUsage.FIELD_UNKNOWN));

        Map<String, Object> badInstallation = report("2026-12-01T10:00:00Z", Map.of("boards", 1));
        badInstallation.put("installation", "a host name.example");
        post(MEMBER, badInstallation).then().statusCode(400).body("code", is(ProductUsage.FIELD_INVALID));

        Map<String, Object> oversized = report("2026-12-01T10:00:00Z", Map.of("boards", 1));
        oversized.put("counters", Map.of("boards", 1, "x".repeat(9000), 1));
        post(MEMBER, oversized).then().statusCode(400).body("code", is(ProductUsage.PAYLOAD_TOO_LARGE));

        assertEquals("0", query("SELECT count(*) FROM miot_core.product_usage_report r "
                + "JOIN miot_core.organizations o ON o.id = r.organization_id WHERE o.slug = '" + ORG + "'"));
    }

    @Test
    void aSecondReportTheSameDayReplacesTheFirst() throws SQLException {
        post(MEMBER, report("2026-12-01T09:00:00Z", Map.of("boards", 1))).then().statusCode(204);
        post(MEMBER, report("2026-12-01T18:00:00Z", Map.of("boards", 5, "sharedBoards", 2)))
                .then().statusCode(204);

        assertEquals("1|{\"boards\": 5, \"sharedBoards\": 2}|2026-12-01 18:00:00+00", query(
                "SELECT count(*) OVER () || '|' || counters::text || '|' || (reported_at AT TIME ZONE 'UTC')::text"
                        + " || '+00' FROM miot_core.product_usage_report r JOIN miot_core.organizations o"
                        + " ON o.id = r.organization_id WHERE o.slug = '" + ORG + "'"));
    }

    @Test
    void onlyMembersReportAndOnlyPlatformOwnersRead() {
        post("stranger" + DOMAIN, report("2026-12-01T10:00:00Z", Map.of("boards", 1)))
                .then().statusCode(403);
        given().header("Authorization", bearer(MEMBER))
                .when().get(PLATFORM_PATH)
                .then().statusCode(403);
        given().header("Authorization", bearer(PlatformTestProfile.NON_OWNER_EMAIL))
                .when().get(PLATFORM_PATH)
                .then().statusCode(403);
    }

    @Test
    void callsArePerPersonRateLimited() {
        String email = "rate" + DOMAIN;
        try (Connection c = ds.getConnection()) {
            TestMembers.addMember(c, ORG, email, "MEMBER");
        } catch (SQLException e) {
            throw new IllegalStateException(e);
        }
        for (int i = 0; i < 30; i++) {
            post(email, "{}").then().statusCode(400);
        }
        post(email, report("2026-12-01T10:00:00Z", Map.of("boards", 1)))
                .then().statusCode(429).body("code", is(ProductUsage.RATE_LIMITED));
        post(MEMBER, report("2026-12-01T10:00:00Z", Map.of("boards", 1))).then().statusCode(204);
    }

    @Test
    void theRangeIsValidated() {
        given().header("Authorization", bearer(PlatformTestProfile.OWNER_EMAIL))
                .when().get(PLATFORM_PATH + "?from=2026-12-02&to=2026-12-01")
                .then().statusCode(400).body("code", is(ProductUsage.RANGE_INVALID));
        given().header("Authorization", bearer(PlatformTestProfile.OWNER_EMAIL))
                .when().get(PLATFORM_PATH + "?from=yesterday")
                .then().statusCode(400).body("code", is(ProductUsage.RANGE_INVALID));
    }

    private static Map<String, Object> report(String at, Map<String, Object> counters) {
        Map<String, Object> body = new HashMap<>();
        body.put("installation", INSTALLATION);
        body.put("appVersion", "0.4.1");
        body.put("platform", "macos");
        body.put("at", at);
        body.put("counters", counters);
        return body;
    }

    private static Response post(String email, Object body) {
        return given().header("Authorization", bearer(email)).contentType(ContentType.JSON).body(body)
                .when().post(PATH);
    }

    private static String bearer(String email) {
        return "Bearer " + TestTokenFactory.signWebToken(email);
    }

    private String query(String sql) throws SQLException {
        try (Connection c = ds.getConnection(); var st = c.createStatement(); var rs = st.executeQuery(sql)) {
            return rs.next() ? rs.getString(1) : null;
        }
    }

    private void exec(String sql) throws SQLException {
        try (Connection c = ds.getConnection(); var st = c.createStatement()) {
            st.executeUpdate(sql);
        }
    }
}
