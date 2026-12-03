package com.microboxlabs.miot.core.api;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.lessThan;
import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.microboxlabs.miot.core.auth.PlatformTestProfile;
import com.microboxlabs.miot.core.auth.TestMembers;
import com.microboxlabs.miot.core.auth.TestTokenFactory;
import com.microboxlabs.miot.core.auth0.FakeAuth0Management;
import com.microboxlabs.miot.core.iam.SelfServiceOrganizations;
import com.microboxlabs.miot.core.model.OrganizationSlugs;
import io.agroal.api.AgroalDataSource;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.junit.TestProfile;
import io.restassured.http.ContentType;
import io.restassured.response.Response;
import io.restassured.specification.RequestSpecification;
import jakarta.inject.Inject;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.stream.IntStream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

/** {@code POST /api/v1/me/organizations}: who may create, slug rules, and what is created. */
@QuarkusTest
@TestProfile(PlatformTestProfile.class)
class MyOrganizationsApiTest {

    private static final String PATH = "/api/v1/me/organizations";
    private static final String PREFIX = "selfsvc-";
    private static final String DOMAIN = "@selfsvc.test";

    @Inject
    AgroalDataSource ds;

    @Inject
    FakeAuth0Management auth0;

    @AfterEach
    void clean() throws SQLException {
        exec("DELETE FROM miot_iam.iam_audit_event WHERE target LIKE '" + PREFIX + "%' OR actor LIKE '%" + DOMAIN
                + "'");
        exec("DELETE FROM miot_core.organizations WHERE slug LIKE '" + PREFIX + "%' AND parent_id IS NOT NULL");
        exec("DELETE FROM miot_core.organizations WHERE slug LIKE '" + PREFIX + "%'");
        exec("DELETE FROM miot_iam.iam_user WHERE email LIKE '%" + DOMAIN + "'");
    }

    @Test
    void aVerifiedPersonCreatesAnOrganizationAndOwnsIt() throws SQLException {
        String email = "ana" + DOMAIN;
        int clients = auth0.api().clientCount();
        int grants = auth0.api().grants().size();

        given().header("Authorization", verified(email)).contentType(ContentType.JSON)
                .body(Map.of("slug", PREFIX + "ana", "name", " Ana Ltda "))
                .when().post(PATH)
                .then().log().ifValidationFails().statusCode(201)
                .body("slug", is(PREFIX + "ana"))
                .body("displayName", is("Ana Ltda"))
                .body("role", is("OWNER"))
                .body("isParent", is(true))
                .body("taxId", nullValue());

        given().header("Authorization", verified(email))
                .when().get("/api/v1/me/scopes")
                .then().statusCode(200)
                .body("find { it.slug == '" + PREFIX + "ana' }.role", is("OWNER"));

        assertEquals("SELF_SERVICE|NATIVE|true", query("SELECT origin || '|' || membership_source || '|' "
                + "|| (created_by_user_id = (SELECT id FROM miot_iam.iam_user WHERE email = '" + email + "')) "
                + "FROM miot_core.organizations WHERE slug = '" + PREFIX + "ana'"));
        assertEquals("OWNER", query("SELECT m.base_role FROM miot_iam.iam_membership m "
                + "JOIN miot_core.organizations o ON o.id = m.organization_id WHERE o.slug = '" + PREFIX + "ana'"));
        assertEquals("1", query("SELECT count(*) FROM miot_iam.iam_audit_event "
                + "WHERE action = 'organization.created' AND target = '" + PREFIX + "ana'"));

        String tenant = query("SELECT tenant_client_id FROM miot_core.organizations WHERE slug = '" + PREFIX
                + "ana'");
        assertTrue(tenant.matches("org-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"), tenant);
        assertEquals(clients, auth0.api().clientCount(), "no Auth0 application is created");
        assertEquals(grants, auth0.api().grants().size(), "no Auth0 grant is made");
    }

    @Test
    void aSecondSelfServiceOrganizationIsRefused() {
        String email = "bo" + DOMAIN;
        create(email, PREFIX + "bo-1").then().statusCode(201);
        create(email, PREFIX + "bo-2").then().statusCode(409)
                .body("code", is(SelfServiceOrganizations.ALREADY_CREATED));
    }

    @Test
    void platformOrganizationsDoNotCount() throws SQLException {
        String email = "cy" + DOMAIN;
        exec("INSERT INTO miot_core.organizations (slug, name, tenant_client_id, active, membership_source) "
                + "VALUES ('" + PREFIX + "platform', 'P', 'selfsvc-platform-client', true, 'NATIVE')");
        try (Connection c = ds.getConnection()) {
            TestMembers.addMember(c, PREFIX + "platform", email, "OWNER");
        }
        create(email, PREFIX + "cy").then().statusCode(201);
    }

    @Test
    void onlyAVerifiedPersonMayCreate() {
        body(given().header("Authorization", token("dee" + DOMAIN, Map.of("email_verified", false))))
                .then().statusCode(403).body("code", is(SelfServiceOrganizations.EMAIL_UNVERIFIED));
        body(given().header("Authorization", token("dee" + DOMAIN, Map.of())))
                .then().statusCode(403).body("code", is(SelfServiceOrganizations.EMAIL_UNVERIFIED));
        body(given().header("Authorization", token(null, Map.of("gty", "client-credentials"))))
                .then().statusCode(403).body("code", is(SelfServiceOrganizations.USER_TOKEN_REQUIRED));
        body(given().header("Authorization", token("dee" + DOMAIN,
                Map.of("email_verified", true, "gty", "client-credentials"))))
                .then().statusCode(403).body("code", is(SelfServiceOrganizations.USER_TOKEN_REQUIRED));
        // An HS256 M2M token is not accepted on this path at all.
        body(given().header("Authorization", "Bearer " + TestTokenFactory.signM2mToken("selfsvc-m2m")))
                .then().statusCode(401);
    }

    @Test
    void aServiceAccountKeyIsRefused() throws SQLException {
        String owner = "eve" + DOMAIN;
        create(owner, PREFIX + "eve").then().statusCode(201);
        String key = given().header("Authorization", verified(owner)).contentType(ContentType.JSON)
                .body("{\"name\":\"Bot\",\"roles\":[]}")
                .when().post("/api/v1/orgs/" + PREFIX + "eve/team/service-accounts")
                .then().log().ifValidationFails().statusCode(201).extract().path("secret");

        body(given().header("Authorization", "Bearer " + key))
                .then().statusCode(403).body("code", is(SelfServiceOrganizations.USER_TOKEN_REQUIRED));
        assertEquals("1", query("SELECT count(*) FROM miot_core.organizations WHERE slug LIKE '" + PREFIX
                + "eve%'"));
    }

    @Test
    void slugRulesAnswerWithSpecificCodes() throws SQLException {
        exec("INSERT INTO miot_core.organizations (slug, name, tenant_client_id, active, membership_source) "
                + "VALUES ('" + PREFIX + "live', 'L', 'selfsvc-live-client', true, 'NATIVE'), "
                + "('" + PREFIX + "gone', 'G', 'selfsvc-gone-client', false, 'NATIVE')");

        create("fay" + DOMAIN, "admin").then().statusCode(400).body("code", is(OrganizationSlugs.RESERVED_CODE));
        create("fay" + DOMAIN, "Bad_Slug").then().statusCode(400).body("code", is(OrganizationSlugs.INVALID));
        create("gus" + DOMAIN, PREFIX + "live").then().statusCode(409).body("code", is(OrganizationSlugs.TAKEN));
        create("gus" + DOMAIN, PREFIX + "gone").then().statusCode(409).body("code", is(OrganizationSlugs.TAKEN));
        given().header("Authorization", verified("hal" + DOMAIN)).contentType(ContentType.JSON)
                .body(Map.of("slug", PREFIX + "hal")).when().post(PATH)
                .then().statusCode(400).body("code", is(SelfServiceOrganizations.NAME_INVALID));
    }

    @Test
    void theOtherCreationPathsRefuseADeletedSlugWith409() throws SQLException {
        exec("INSERT INTO miot_core.organizations (slug, name, tenant_client_id, active, membership_source) "
                + "VALUES ('" + PREFIX + "gone', 'G', 'selfsvc-gone-client', false, 'NATIVE')");
        given().header("Authorization", "Bearer " + TestTokenFactory.signWebToken(PlatformTestProfile.OWNER_EMAIL))
                .contentType(ContentType.JSON)
                .body(Map.of("slug", PREFIX + "gone", "name", "G", "tenantClientId", "selfsvc-other-client"))
                .when().post("/api/v1/platform/orgs")
                .then().statusCode(409);

        create("ian" + DOMAIN, PREFIX + "ian").then().statusCode(201);
        given().header("Authorization", verified("ian" + DOMAIN)).contentType(ContentType.JSON)
                .body(Map.of("slug", PREFIX + "gone", "name", "Child", "taxId", "76.086.428-5"))
                .when().post("/api/v1/orgs/" + PREFIX + "ian/children")
                .then().log().ifValidationFails().statusCode(409);
    }

    @Test
    void callsArePerPersonRateLimited() {
        String email = "jo" + DOMAIN;
        for (int i = 0; i < 5; i++) {
            create(email, "admin").then().statusCode(400);
        }
        create(email, PREFIX + "jo").then().statusCode(429).body("code", is(SelfServiceOrganizations.RATE_LIMITED));
        create("kim" + DOMAIN, PREFIX + "kim").then().statusCode(201);
    }

    @Test
    void aTokenForTheSecondAudienceIsAcceptedAndAnUnlistedOneIsNot() {
        given().header("Authorization", "Bearer " + TestTokenFactory.signWebToken("lu" + DOMAIN,
                        TestTokenFactory.SECOND_WEB_AUDIENCE, Map.of("email_verified", true)))
                .contentType(ContentType.JSON).body(Map.of("slug", PREFIX + "lu", "name", "Lu"))
                .when().post(PATH)
                .then().statusCode(201);
        given().header("Authorization", "Bearer " + TestTokenFactory.signWebToken("lu" + DOMAIN,
                        "https://api.miot.test/unlisted", Map.of("email_verified", true)))
                .when().get("/api/v1/me/scopes")
                .then().statusCode(401);
        given().header("Authorization", "Bearer " + TestTokenFactory.signWebToken("lu" + DOMAIN,
                        TestTokenFactory.SECOND_WEB_AUDIENCE, Map.of("email_verified", true)))
                .when().get("/api/v1/me/scopes")
                .then().statusCode(200).body("slug", hasItem(PREFIX + "lu"));
    }

    @Test
    void theNewOrganizationWorksOnOrganizationEndpoints() {
        String email = "mo" + DOMAIN;
        create(email, PREFIX + "mo").then().statusCode(201);
        given().header("Authorization", verified(email))
                .when().get("/api/v1/orgs/" + PREFIX + "mo/me/access")
                .then().statusCode(200).body("baseRole", is("OWNER"));
        given().header("Authorization", verified(email))
                .when().get("/api/v1/orgs/" + PREFIX + "mo/team/members")
                .then().statusCode(200).body(containsString(email));
        given().header("Authorization", verified(email))
                .when().get("/api/v1/orgs/" + PREFIX + "mo/gps/integration")
                .then().log().ifValidationFails().statusCode(lessThan(500));
    }

    @Test
    void simultaneousRequestsOfOnePersonCreateOneOrganization() throws Exception {
        List<Response> answers = parallel(IntStream.range(0, 4)
                .mapToObj(i -> (Callable<Response>) () -> create("pia" + DOMAIN, PREFIX + "pia-" + i)).toList());

        assertEquals(1, answers.stream().filter(r -> r.statusCode() == 201).count(), statuses(answers));
        answers.stream().filter(r -> r.statusCode() != 201).forEach(r -> {
            assertEquals(409, r.statusCode(), r.asString());
            assertEquals(SelfServiceOrganizations.ALREADY_CREATED, r.path("code"));
        });
        assertEquals("1", query("SELECT count(*) FROM miot_core.organizations WHERE slug LIKE '" + PREFIX + "pia-%'"));
    }

    @Test
    void simultaneousRequestsForOneSlugCreateOneOrganization() throws Exception {
        List<Response> answers = parallel(IntStream.range(0, 4)
                .mapToObj(i -> (Callable<Response>) () -> create("quin" + i + DOMAIN, PREFIX + "quin")).toList());

        assertEquals(1, answers.stream().filter(r -> r.statusCode() == 201).count(), statuses(answers));
        answers.stream().filter(r -> r.statusCode() != 201).forEach(r -> {
            assertEquals(409, r.statusCode(), r.asString());
            assertEquals(OrganizationSlugs.TAKEN, r.path("code"));
        });
    }

    private static List<Response> parallel(List<Callable<Response>> calls) throws Exception {
        // Loads the test JWKS first: concurrent first fetches against this same server block its event loop.
        given().header("Authorization", verified("warm" + DOMAIN)).when().get("/api/v1/me/scopes")
                .then().statusCode(200);
        ExecutorService pool = Executors.newFixedThreadPool(calls.size());
        try {
            List<Response> answers = new ArrayList<>();
            for (Future<Response> f : pool.invokeAll(calls)) {
                answers.add(f.get());
            }
            return answers;
        } finally {
            pool.shutdownNow();
        }
    }

    private static String statuses(List<Response> answers) {
        return answers.stream().map(r -> r.statusCode() + " " + r.asString()).toList().toString();
    }

    private Response create(String email, String slug) {
        return given().header("Authorization", verified(email)).contentType(ContentType.JSON)
                .body(Map.of("slug", slug, "name", "Org " + slug))
                .when().post(PATH);
    }

    private static Response body(RequestSpecification spec) {
        return spec.contentType(ContentType.JSON).body(Map.of("slug", PREFIX + "nope", "name", "N")).when()
                .post(PATH);
    }

    static String verified(String email) {
        return token(email, Map.of("email_verified", true));
    }

    private static String token(String email, Map<String, Object> claims) {
        return "Bearer " + TestTokenFactory.signWebToken(email, TestTokenFactory.WEB_AUDIENCE, claims);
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
