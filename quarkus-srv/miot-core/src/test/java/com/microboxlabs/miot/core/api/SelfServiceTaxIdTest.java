package com.microboxlabs.miot.core.api;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.is;
import static org.junit.jupiter.api.Assertions.assertNull;

import com.microboxlabs.miot.core.auth.PlatformTestProfile;
import com.microboxlabs.miot.core.auth.TestMembers;
import com.microboxlabs.miot.core.auth.TestTokenFactory;
import com.microboxlabs.miot.core.auth.WriteAuthorizer;
import io.agroal.api.AgroalDataSource;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.junit.TestProfile;
import io.restassured.http.ContentType;
import io.restassured.response.Response;
import jakarta.inject.Inject;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

/** Tax ids in a self-service organization tree are set only by a platform owner. */
@QuarkusTest
@TestProfile(PlatformTestProfile.class)
class SelfServiceTaxIdTest {

    private static final String PREFIX = "sstax-";
    private static final String DOMAIN = "@sstax.test";
    private static final String ORGS = "/api/v1/orgs/";
    private static final String CODE = WriteAuthorizer.TAX_ID_REQUIRES_PLATFORM_REVIEW;

    @Inject
    AgroalDataSource ds;

    @AfterEach
    void clean() throws SQLException {
        exec("DELETE FROM miot_iam.iam_audit_event WHERE target LIKE '" + PREFIX + "%' OR actor LIKE '%" + DOMAIN
                + "'");
        exec("DELETE FROM miot_core.organizations WHERE parent_id IN (SELECT id FROM miot_core.organizations "
                + "WHERE slug LIKE '" + PREFIX + "%')");
        exec("DELETE FROM miot_core.organizations WHERE slug LIKE '" + PREFIX + "%'");
        exec("DELETE FROM miot_iam.iam_user WHERE email LIKE '%" + DOMAIN + "'");
    }

    @Test
    void aSelfServiceOwnerCannotSetTheRootTaxId() throws SQLException {
        String owner = selfService("ana");
        patch(owner, PREFIX + "ana", Map.of("taxId", "76.543.210-3")).then().statusCode(403).body("code", is(CODE));
        assertNull(query("SELECT tax_id FROM miot_core.organizations WHERE slug = '" + PREFIX + "ana'"));
        patch(owner, PREFIX + "ana", Map.of("displayName", "Ana Dos")).then().statusCode(200)
                .body("displayName", is("Ana Dos"));
    }

    @Test
    void aSelfServiceOwnerCannotCreateOrChangeASubAccountTaxId() throws SQLException {
        String owner = selfService("bo");
        createChild(owner, PREFIX + "bo", PREFIX + "bo-sub", "77.123.456-9").then().statusCode(403)
                .body("code", is(CODE));
        assertNull(query("SELECT slug FROM miot_core.organizations WHERE slug = '" + PREFIX + "bo-sub'"));

        createChild(platformOwner(), PREFIX + "bo", PREFIX + "bo-sub", "77.123.456-9").then().statusCode(201);
        patch(owner, PREFIX + "bo-sub", Map.of("taxId", "78.234.567-2")).then().statusCode(403)
                .body("code", is(CODE));
        patch(owner, PREFIX + "bo-sub", Map.of("taxId", "77.123.456-9", "displayName", "Sub"))
                .then().statusCode(200);
    }

    @Test
    void aPlatformOwnerSetsTaxIdsInASelfServiceTree() {
        selfService("cy");
        patch(platformOwner(), PREFIX + "cy", Map.of("taxId", "79.345.678-6")).then().statusCode(200)
                .body("taxId", is("79345678-6"));
        createChild(platformOwner(), PREFIX + "cy", PREFIX + "cy-sub", "76.456.789-7").then().statusCode(201);
        patch(platformOwner(), PREFIX + "cy-sub", Map.of("taxId", "78.234.567-2")).then().statusCode(200)
                .body("taxId", is("78234567-2"));
    }

    @Test
    void aPlatformOrganizationOwnerStillSetsTaxIds() throws SQLException {
        String owner = "dee" + DOMAIN;
        exec("INSERT INTO miot_core.organizations (slug, name, tenant_client_id, active, membership_source) "
                + "VALUES ('" + PREFIX + "dee', 'D', 'sstax-dee-client', true, 'NATIVE')");
        try (Connection c = ds.getConnection()) {
            TestMembers.addMember(c, PREFIX + "dee", owner, "OWNER");
        }
        createChild(verified(owner), PREFIX + "dee", PREFIX + "dee-sub", "76.543.210-3").then().statusCode(201);
        patch(verified(owner), PREFIX + "dee-sub", Map.of("taxId", "77.123.456-9")).then().statusCode(200);
        patch(verified(owner), PREFIX + "dee", Map.of("taxId", "78.234.567-2")).then().statusCode(200);
    }

    @Test
    void subAccountsOfASelfServiceOrganizationCannotTakeAReservedSlug() throws SQLException {
        selfService("eve");
        createChild(platformOwner(), PREFIX + "eve", "billing", "79.345.678-6").then().statusCode(400);

        exec("INSERT INTO miot_core.organizations (slug, name, tenant_client_id, active, membership_source) "
                + "VALUES ('" + PREFIX + "fox', 'F', 'sstax-fox-client', true, 'NATIVE')");
        createChild(platformOwner(), PREFIX + "fox", "billing", "79.345.678-6").then().statusCode(201);
    }

    private String selfService(String name) {
        String token = verified(name + DOMAIN);
        given().header("Authorization", token).contentType(ContentType.JSON)
                .body(Map.of("slug", PREFIX + name, "name", "Org " + name))
                .when().post("/api/v1/me/organizations")
                .then().log().ifValidationFails().statusCode(201);
        return token;
    }

    private static Response createChild(String token, String parent, String slug, String taxId) {
        return given().header("Authorization", token).contentType(ContentType.JSON)
                .body(Map.of("slug", slug, "name", "Sub " + slug, "taxId", taxId))
                .when().post(ORGS + parent + "/children");
    }

    private static Response patch(String token, String slug, Map<String, String> body) {
        return given().header("Authorization", token).contentType(ContentType.JSON).body(body)
                .when().patch(ORGS + slug);
    }

    private static String platformOwner() {
        return verified(PlatformTestProfile.OWNER_EMAIL);
    }

    private static String verified(String email) {
        return "Bearer " + TestTokenFactory.signWebToken(email, TestTokenFactory.WEB_AUDIENCE,
                Map.of("email_verified", true));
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
