package com.microboxlabs.miot.core.product;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasKey;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.not;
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
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** The plan in force, the platform {@code PUT} that sets it, and the offers catalog. */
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
    private static final String OWNER_DOMAIN = PlatformTestProfile.OWNER_EMAIL.substring(
            PlatformTestProfile.OWNER_EMAIL.indexOf('@') + 1);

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
        exec("DELETE FROM miot_iam.iam_audit_event WHERE target LIKE 'plan-%' OR target = 'trama/STARTER'");
        exec("DELETE FROM miot_core.organizations WHERE slug LIKE 'plan-%' AND parent_id IS NOT NULL");
        exec("DELETE FROM miot_core.organizations WHERE slug LIKE 'plan-%'");
        exec("DELETE FROM miot_iam.iam_user WHERE email LIKE '%" + DOMAIN + "'");
    }

    @Test
    void anOrganizationWithNoPlanHasNone() {
        assertEquals("{\"product\":\"trama\",\"status\":\"NONE\",\"offer\":null,\"limits\":null,"
                + "\"features\":null,\"validUntil\":null,\"trialEndsAt\":null,\"introUntil\":null,"
                + "\"introPrice\":null,\"source\":null}", get(MEMBER, ORG).then().statusCode(200).extract().asString());
    }

    @Test
    void thePlatformSetsTeamAndMembersReadIt() throws SQLException {
        String until = Instant.now().plus(30, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS).toString();
        put(PlatformTestProfile.OWNER_EMAIL, ORG, Map.of("offer", "team", "source", "PROMO", "validUntil", until))
                .then().log().ifValidationFails().statusCode(200).body("offer.code", is("TEAM"));

        get(MEMBER, ORG).then().statusCode(200)
                .body("status", is("ACTIVE"))
                .body("offer.code", is("TEAM"))
                .body("offer.name", is("Equipo"))
                .body("source", is("PROMO"))
                .body("validUntil", is(until))
                .body("limits.members", is(5))
                .body("limits.sharedBoards", nullValue())
                .body("limits.invitedReaders", nullValue())
                .body("limits.minRefreshSeconds", is(10))
                .body("limits", not(hasKey("boards")))
                .body("limits", not(hasKey("nodesPerBoard")))
                .body("features.platformConnection", is(true))
                .body("features.teams", is(true))
                .body("features.earlyAccess", is(true))
                .body("features.saml", is(false));

        assertEquals("TEAM|PROMO|" + PlatformTestProfile.OWNER_EMAIL, query("SELECT concat_ws('|', d->>'offer', "
                + "d->>'source', actor) FROM (SELECT (detail #>> '{}')::jsonb AS d, * FROM miot_iam.iam_audit_event) e "
                + "WHERE action = 'product-plan.updated' AND target = '" + ORG + "'"));
    }

    @Test
    void theOrganizationOwnerAndAdminCannotSetThePlan() throws SQLException {
        put(OWNER, ORG, Map.of("offer", "ENTERPRISE")).then().statusCode(403);
        put(ADMIN, ORG, Map.of("offer", "ENTERPRISE")).then().statusCode(403);
        assertEquals("0", query("SELECT count(*) FROM miot_core.organization_product_plan p "
                + "JOIN miot_core.organizations o ON o.id = p.organization_id WHERE o.slug = '" + ORG + "'"));
        get(OWNER, ORG).then().statusCode(200).body("status", is("NONE"));
    }

    @Test
    void anExpiredPlanIsNone() throws SQLException {
        exec("INSERT INTO miot_core.organization_product_plan (organization_id, product, offer, source, valid_until) "
                + "SELECT id, 'trama', 'TEAM', 'PROMO', now() - interval '1 day' "
                + "FROM miot_core.organizations WHERE slug = '" + ORG + "'");
        get(MEMBER, ORG).then().statusCode(200)
                .body("status", is("NONE"))
                .body("offer", nullValue())
                .body("limits", nullValue());
    }

    @Test
    void aSubAccountAnswersItsParentsPlan() {
        put(PlatformTestProfile.OWNER_EMAIL, ORG, Map.of("offer", "PRO")).then().statusCode(200);
        get(MEMBER, SUB).then().log().ifValidationFails().statusCode(200)
                .body("offer.code", is("PRO"))
                .body("source", is("MANUAL"))
                .body("limits.sharedBoards", is(20))
                .body("features.platformConnection", is(true));
        put(PlatformTestProfile.OWNER_EMAIL, SUB, Map.of("offer", "TEAM")).then().statusCode(409)
                .body("code", is("not_top_level"));
    }

    @Test
    void aNonMemberCannotReadThePlan() {
        get(STRANGER, ORG).then().statusCode(403);
    }

    @Test
    void thePlatformReadsAPlanWithoutJoiningTheOrganization() throws SQLException {
        exec("INSERT INTO miot_iam.iam_member_domain (organization_id, domain) SELECT id, '" + OWNER_DOMAIN + "' "
                + "FROM miot_core.organizations WHERE slug = '" + ORG + "'");
        put(PlatformTestProfile.OWNER_EMAIL, ORG, Map.of("offer", "PRO")).then().statusCode(200);

        platformGet(PlatformTestProfile.OWNER_EMAIL, ORG, "trama").then().log().ifValidationFails().statusCode(200)
                .body("status", is("ACTIVE"))
                .body("offer.code", is("PRO"))
                .body("source", is("MANUAL"));
        platformGet(PlatformTestProfile.OWNER_EMAIL, SUB, "trama").then().statusCode(200)
                .body("offer.code", is("PRO"));

        assertEquals("0", query("SELECT count(*) FROM miot_iam.iam_membership m "
                + "JOIN miot_iam.iam_user u ON u.id = m.user_id "
                + "JOIN miot_core.organizations o ON o.id = m.organization_id "
                + "WHERE u.email = '" + PlatformTestProfile.OWNER_EMAIL + "' AND o.slug = '" + ORG + "'"));
    }

    @Test
    void onlyThePlatformReadsThePlatformPlanRoute() {
        platformGet(OWNER, ORG, "trama").then().statusCode(403);
        platformGet(PlatformTestProfile.OWNER_EMAIL, "plan-missing", "trama").then().statusCode(404)
                .body("code", is("organization_not_found"));
        platformGet(PlatformTestProfile.OWNER_EMAIL, ORG, "other").then().statusCode(404)
                .body("code", is("product_not_found"));
    }

    @Test
    void badRequestsAreRefused() {
        String owner = PlatformTestProfile.OWNER_EMAIL;
        put(owner, ORG, Map.of()).then().statusCode(400).body("code", is("invalid_request"));
        put(owner, ORG, Map.of("offer", "GOLD")).then().statusCode(404).body("code", is("offer_not_found"));
        put(owner, ORG, Map.of("offer", "FREE")).then().statusCode(404);
        put(owner, ORG, Map.of("offer", "TEAM", "source", "PAYMENT")).then().statusCode(400);
        put(owner, ORG, Map.of("offer", "TEAM", "validUntil", "2020-01-01T00:00:00Z")).then().statusCode(400);
        put(owner, ORG, Map.of("offer", "TEAM", "validUntil", "tomorrow")).then().statusCode(400);
        put(owner, "plan-missing", Map.of("offer", "TEAM")).then().statusCode(404)
                .body("code", is("organization_not_found"));
        given().header("Authorization", bearer(owner)).contentType(ContentType.JSON)
                .body(Map.of("offer", "TEAM"))
                .when().put("/api/v1/platform/orgs/" + ORG + "/products/other/plan")
                .then().statusCode(404).body("code", is("product_not_found"));
        given().header("Authorization", bearer(MEMBER))
                .when().get("/api/v1/orgs/" + ORG + "/products/other/plan")
                .then().statusCode(404);
    }

    @Test
    void theSeededCatalogIsPublic() {
        given().when().get("/api/v1/products/trama/offers").then().log().ifValidationFails().statusCode(200)
                .header("Cache-Control", "public, max-age=300")
                .body("code", contains("STARTER", "PRO", "TEAM", "ENTERPRISE"))
                .body("name", contains("Starter", "Pro", "Equipo", "Enterprise"))
                .body("monthlyPrice", contains(9990, 19990, 59990, null))
                .body("annualPrice", contains(99900, 199900, 599900, null))
                .body("purchasable", contains(true, true, true, false))
                .body("[0].limits.sharedBoards", is(3))
                .body("[0].limits.invitedReaders", is(10))
                .body("[0].limits.minRefreshSeconds", is(60))
                .body("[1].limits.sharedBoards", is(20))
                .body("[1].features.emailSupport", is(true))
                .body("[3].features.saml", is(true))
                .body("[3].features.invoice", is(true));
        given().when().get("/api/v1/products/other/offers").then().statusCode(404);
    }

    @Test
    void thePlatformEditsAnOfferAndOthersCannot() throws SQLException {
        Map<String, Object> body = new HashMap<>();
        body.put("name", "Starter");
        body.put("monthlyPrice", 8990);
        body.put("annualPrice", 89900);
        Map<String, Object> limits = new HashMap<>();
        limits.put("members", 1);
        limits.put("sharedBoards", 4);
        limits.put("invitedReaders", 10);
        limits.put("minRefreshSeconds", 60);
        body.put("limits", limits);
        body.put("features", Map.of("platformConnection", false, "teams", false, "earlyAccess", false,
                "saml", false, "emailSupport", false, "prioritySupport", false, "invoice", false));
        body.put("sortOrder", 10);
        body.put("visible", true);
        body.put("purchasable", true);
        String before = query("SELECT row_to_json(o)::text FROM miot_core.product_offer o "
                + "WHERE product = 'trama' AND code = 'STARTER'");
        String prices = query("SELECT string_agg(id::text, ',') FROM miot_core.product_price "
                + "WHERE product = 'trama' AND offer = 'STARTER' AND active");
        try {
            putOffer(OWNER, body).then().statusCode(403);
            putOffer(PlatformTestProfile.OWNER_EMAIL, body).then().log().ifValidationFails().statusCode(200)
                    .body("monthlyPrice", is(8990)).body("limits.sharedBoards", is(4));
            given().when().get("/api/v1/products/trama/offers").then().body("[0].monthlyPrice", is(8990));

            limits.put("boards", 3);
            putOffer(PlatformTestProfile.OWNER_EMAIL, body).then().statusCode(400);
            limits.remove("boards");
            limits.remove("members");
            putOffer(PlatformTestProfile.OWNER_EMAIL, body).then().statusCode(400);
            limits.put("members", -1);
            putOffer(PlatformTestProfile.OWNER_EMAIL, body).then().statusCode(400);
        } finally {
            exec("UPDATE miot_core.product_offer o SET monthly_price = b.monthly_price, annual_price = b.annual_price,"
                    + " limits = b.limits FROM json_populate_record(NULL::miot_core.product_offer, '"
                    + before + "'::json) b WHERE o.product = b.product AND o.code = b.code");
            exec("DELETE FROM miot_core.product_price WHERE product = 'trama' AND offer = 'STARTER' AND id NOT IN ("
                    + prices + ")");
            exec("UPDATE miot_core.product_price SET active = true WHERE id IN (" + prices + ")");
        }
    }

    @Test
    void trialsAreOffByDefaultAndCheckoutNeedsTheProvider() {
        given().header("Authorization", bearer(OWNER))
                .when().post("/api/v1/orgs/" + ORG + "/products/trama/trial")
                .then().statusCode(409).body("code", is("trial_disabled"));
        given().header("Authorization", bearer(OWNER)).contentType(ContentType.JSON)
                .body(Map.of("offer", "PRO", "payerEmail", OWNER))
                .when().post("/api/v1/orgs/" + ORG + "/products/trama/checkout")
                .then().statusCode(503).body("code", is("billing_unavailable"));
        get(MEMBER, ORG).then().body("status", is("NONE"));
    }

    private static Response putOffer(String email, Map<String, Object> body) {
        return given().header("Authorization", bearer(email)).contentType(ContentType.JSON).body(body)
                .when().put("/api/v1/platform/products/trama/offers/STARTER");
    }

    private static Response get(String email, String slug) {
        return given().header("Authorization", bearer(email))
                .when().get("/api/v1/orgs/" + slug + "/products/trama/plan");
    }

    private static Response platformGet(String email, String slug, String product) {
        return given().header("Authorization", bearer(email))
                .when().get("/api/v1/platform/orgs/{slug}/products/{product}/plan", slug, product);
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
