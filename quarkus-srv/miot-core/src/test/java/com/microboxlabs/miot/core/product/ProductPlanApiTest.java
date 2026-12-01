package com.microboxlabs.miot.core.product;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.api.Assertions.assertEquals;

import com.microboxlabs.miot.core.auth.PlatformTestProfile;
import com.microboxlabs.miot.core.auth.TestMembers;
import com.microboxlabs.miot.core.auth.TestTokenFactory;
import io.agroal.api.AgroalDataSource;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.junit.TestProfile;
import io.restassured.http.ContentType;
import io.restassured.response.Response;
import jakarta.inject.Inject;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** {@code GET /api/v1/orgs/{org}/products/trama/plan} and the platform {@code PUT} that sets it. */
@QuarkusTest
@TestProfile(PlatformTestProfile.class)
class ProductPlanApiTest {

    private static final String ORG = "plan-acme";
    private static final String SUB = "plan-acme-sub";
    private static final String DOMAIN = "@plan.test";
    private static final String OWNER = "owner" + DOMAIN;
    private static final String ADMIN = "admin" + DOMAIN;
    private static final String MEMBER = "member" + DOMAIN;
    private static final String STRANGER = "stranger" + DOMAIN;

    @Inject
    AgroalDataSource ds;

    @BeforeEach
    void seed() throws SQLException {
        clean();
        exec("INSERT INTO miot_core.organizations (slug, name, tenant_client_id, active, membership_source) "
                + "VALUES ('" + ORG + "', 'Acme', 'plan-acme-client', true, 'NATIVE'), "
                + "('plan-other', 'Other', 'plan-other-client', true, 'NATIVE')");
        exec("INSERT INTO miot_core.organizations (slug, name, tenant_client_id, active, membership_source, parent_id) "
                + "SELECT '" + SUB + "', 'Sub', 'plan-acme-client', true, 'NATIVE', id "
                + "FROM miot_core.organizations WHERE slug = '" + ORG + "'");
        try (Connection c = ds.getConnection()) {
            TestMembers.addMember(c, ORG, OWNER, "OWNER");
            TestMembers.addMember(c, ORG, ADMIN, "ADMIN");
            TestMembers.addMember(c, ORG, MEMBER, "MEMBER");
            TestMembers.addMember(c, "plan-other", STRANGER, "OWNER");
        }
    }

    @AfterEach
    void clean() throws SQLException {
        exec("DELETE FROM miot_iam.iam_audit_event WHERE target LIKE 'plan-%'");
        exec("DELETE FROM miot_core.organizations WHERE slug LIKE 'plan-%' AND parent_id IS NOT NULL");
        exec("DELETE FROM miot_core.organizations WHERE slug LIKE 'plan-%'");
        exec("DELETE FROM miot_iam.iam_user WHERE email LIKE '%" + DOMAIN + "'");
    }

    @Test
    void anOrganizationWithNoPlanIsFree() {
        get(MEMBER, ORG).then().log().ifValidationFails().statusCode(200)
                .body("product", is("trama"))
                .body("tier", is("FREE"))
                .body("source", is("DEFAULT"))
                .body("validUntil", nullValue())
                .body("limits.members", is(1))
                .body("limits.boards", is(3))
                .body("limits.nodesPerBoard", is(5))
                .body("limits.minRefreshSeconds", is(60))
                .body("limits.sharedBoards", is(1))
                .body("limits.invitedReaders", is(3))
                .body("features.platformConnection", is(false))
                .body("features.teams", is(false))
                .body("features.earlyAccess", is(false))
                .body("features.saml", is(false));
        assertEquals("{\"product\":\"trama\",\"tier\":\"FREE\",\"source\":\"DEFAULT\",\"validUntil\":null,"
                + "\"limits\":{\"members\":1,\"boards\":3,\"nodesPerBoard\":5,\"minRefreshSeconds\":60,"
                + "\"sharedBoards\":1,\"invitedReaders\":3},\"features\":{\"platformConnection\":false,"
                + "\"teams\":false,\"earlyAccess\":false,\"saml\":false}}", get(MEMBER, ORG).asString());
    }

    @Test
    void thePlatformSetsMaxAndMembersReadIt() throws SQLException {
        String until = Instant.now().plus(30, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS).toString();
        put(PlatformTestProfile.OWNER_EMAIL, ORG, Map.of("tier", "MAX", "source", "PROMO", "validUntil", until))
                .then().log().ifValidationFails().statusCode(200).body("tier", is("MAX"));

        get(MEMBER, ORG).then().statusCode(200)
                .body("tier", is("MAX"))
                .body("source", is("PROMO"))
                .body("validUntil", is(until))
                .body("limits.members", is(5))
                .body("limits.boards", nullValue())
                .body("limits.nodesPerBoard", is(100))
                .body("limits.minRefreshSeconds", is(10))
                .body("limits.sharedBoards", nullValue())
                .body("limits.invitedReaders", nullValue())
                .body("features.platformConnection", is(true))
                .body("features.teams", is(true))
                .body("features.earlyAccess", is(true))
                .body("features.saml", is(false));

        assertEquals("MAX|PROMO|" + PlatformTestProfile.OWNER_EMAIL, query("SELECT concat_ws('|', d->>'tier', d->>'source', actor) "
                + "FROM (SELECT (detail #>> '{}')::jsonb AS d, * FROM miot_iam.iam_audit_event) e "
                + "WHERE action = 'product-plan.updated' AND target = '" + ORG + "'"));
    }

    @Test
    void theOrganizationOwnerAndAdminCannotSetThePlan() throws SQLException {
        put(OWNER, ORG, Map.of("tier", "ENTERPRISE")).then().statusCode(403);
        put(ADMIN, ORG, Map.of("tier", "ENTERPRISE")).then().statusCode(403);
        assertEquals("0", query("SELECT count(*) FROM miot_core.organization_product_plan p "
                + "JOIN miot_core.organizations o ON o.id = p.organization_id WHERE o.slug = '" + ORG + "'"));
        get(OWNER, ORG).then().statusCode(200).body("tier", is("FREE"));
    }

    @Test
    void anExpiredPlanIsFree() throws SQLException {
        exec("INSERT INTO miot_core.organization_product_plan (organization_id, product, tier, source, valid_until) "
                + "SELECT id, 'trama', 'MAX', 'PROMO', now() - interval '1 day' "
                + "FROM miot_core.organizations WHERE slug = '" + ORG + "'");
        get(MEMBER, ORG).then().statusCode(200)
                .body("tier", is("FREE"))
                .body("source", is("DEFAULT"))
                .body("validUntil", nullValue())
                .body("limits.boards", is(3));
    }

    @Test
    void aSubAccountAnswersItsParentsPlan() {
        put(PlatformTestProfile.OWNER_EMAIL, ORG, Map.of("tier", "STANDARD")).then().statusCode(200);
        get(MEMBER, SUB).then().log().ifValidationFails().statusCode(200)
                .body("tier", is("STANDARD"))
                .body("source", is("MANUAL"))
                .body("limits.boards", is(30))
                .body("features.platformConnection", is(true));
        put(PlatformTestProfile.OWNER_EMAIL, SUB, Map.of("tier", "MAX")).then().statusCode(409);
    }

    @Test
    void aNonMemberCannotReadThePlan() {
        get(STRANGER, ORG).then().statusCode(403);
    }

    @Test
    void badRequestsAreRefused() {
        String owner = PlatformTestProfile.OWNER_EMAIL;
        put(owner, ORG, Map.of()).then().statusCode(400);
        put(owner, ORG, Map.of("tier", "GOLD")).then().statusCode(400);
        put(owner, ORG, Map.of("tier", "MAX", "source", "GIFT")).then().statusCode(400);
        put(owner, ORG, Map.of("tier", "MAX", "validUntil", "2020-01-01T00:00:00Z")).then().statusCode(400);
        put(owner, ORG, Map.of("tier", "MAX", "validUntil", "tomorrow")).then().statusCode(400);
        put(owner, "plan-missing", Map.of("tier", "MAX")).then().statusCode(404);
        given().header("Authorization", bearer(owner)).contentType(ContentType.JSON)
                .body(Map.of("tier", "MAX"))
                .when().put("/api/v1/platform/orgs/" + ORG + "/products/other/plan")
                .then().statusCode(404);
        given().header("Authorization", bearer(MEMBER))
                .when().get("/api/v1/orgs/" + ORG + "/products/other/plan")
                .then().statusCode(404);
    }

    private static Response get(String email, String slug) {
        return given().header("Authorization", bearer(email))
                .when().get("/api/v1/orgs/" + slug + "/products/trama/plan");
    }

    private static Response put(String email, String slug, Map<String, String> body) {
        return given().header("Authorization", bearer(email)).contentType(ContentType.JSON).body(body)
                .when().put("/api/v1/platform/orgs/" + slug + "/products/trama/plan");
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
