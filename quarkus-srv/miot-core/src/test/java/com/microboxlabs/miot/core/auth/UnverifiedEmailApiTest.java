package com.microboxlabs.miot.core.auth;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.is;
import static org.junit.jupiter.api.Assertions.assertEquals;

import com.microboxlabs.miot.core.iam.IamIdentityAugmentor;
import io.agroal.api.AgroalDataSource;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.junit.TestProfile;
import io.restassured.specification.RequestSpecification;
import jakarta.inject.Inject;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** A database-connection user ({@code auth0|}) with an unverified email is nobody until the email is confirmed. */
@QuarkusTest
@TestProfile(PlatformTestProfile.class)
class UnverifiedEmailApiTest {

    private static final String ORG = "unverified-email-org";
    private static final String OWNER = "owner@unverified.test";
    private static final String MEMBER = "member@unverified.test";
    private static final String INVITEE = "invitee@unverified.test";
    private static final String ACCESS = "/api/v1/orgs/" + ORG + "/me/access";
    private static final String SCOPES = "/api/v1/me/scopes";
    private static final String CODE = "email_unverified";

    @Inject
    AgroalDataSource ds;

    @BeforeEach
    void seed() throws SQLException {
        try (Connection c = ds.getConnection(); var st = c.createStatement()) {
            st.executeUpdate("INSERT INTO miot_core.organizations (slug, name, tenant_client_id, active, "
                    + "membership_source) VALUES ('" + ORG + "', 'Unverified', 'unverified-client', true, 'NATIVE')");
            TestMembers.addMember(c, ORG, OWNER, "OWNER");
            TestMembers.addMember(c, ORG, MEMBER, "MEMBER");
        }
    }

    @AfterEach
    void clean() throws SQLException {
        try (Connection c = ds.getConnection(); var st = c.createStatement()) {
            st.executeUpdate("DELETE FROM miot_core.organizations WHERE slug = '" + ORG + "'");
            st.executeUpdate("DELETE FROM miot_iam.iam_user WHERE email LIKE '%@unverified.test'");
        }
    }

    @Test
    void anUnverifiedDatabaseUserHasNoMembershipAccess() {
        as("auth0|member", MEMBER, false).when().get(ACCESS)
                .then().statusCode(403).body("code", is(CODE));
        as("auth0|member", MEMBER, null).when().get(ACCESS)
                .then().statusCode(403).body("code", is(CODE));
        as("auth0|member", MEMBER, false).when().get(SCOPES)
                .then().statusCode(403).body("code", is(CODE));
    }

    @Test
    void theDevHeaderDoesNotStandInForAWithheldEmail() {
        as("auth0|member", MEMBER, false).header(IamIdentityAugmentor.DEV_EMAIL_HEADER, MEMBER)
                .when().get(ACCESS).then().statusCode(403).body("code", is(CODE));
        as("auth0|member", MEMBER, false).header(IamIdentityAugmentor.DEV_EMAIL_HEADER, MEMBER)
                .when().get(SCOPES).then().statusCode(403).body("code", is(CODE));
        as("auth0|member", MEMBER, false).header(IamIdentityAugmentor.DEV_EMAIL_HEADER, MEMBER)
                .when().get("/api/v1/me/invitations").then().statusCode(403).body("code", is(CODE));
    }

    @Test
    void anUnverifiedDatabaseUserIsNotAPlatformOwner() {
        RequestSpecification owner = as("auth0|owner", PlatformTestProfile.OWNER_EMAIL, false);
        owner.when().get("/api/v1/platform/roles/me").then().statusCode(200).body("roleCodes", empty());
        as("auth0|owner", PlatformTestProfile.OWNER_EMAIL, false)
                .when().get("/api/v1/orgs/" + PlatformScope.SLUG + "/me/access")
                .then().statusCode(403).body("code", is(CODE));
        as("auth0|owner", PlatformTestProfile.OWNER_EMAIL, false).when().get(SCOPES)
                .then().statusCode(403).body("code", is(CODE));

        as("auth0|owner", PlatformTestProfile.OWNER_EMAIL, true).when().get("/api/v1/platform/roles/me")
                .then().statusCode(200).body("roleCodes", contains("PLATFORM_OWNER"));
    }

    @Test
    void anUnverifiedDatabaseUserCannotListOrAcceptInvitations() throws SQLException {
        var created = as("auth0|owner", OWNER, true).contentType("application/json")
                .body("{\"emails\":[\"" + INVITEE + "\"],\"baseRole\":\"MEMBER\"}")
                .when().post("/api/v1/orgs/" + ORG + "/team/invitations")
                .then().statusCode(201).extract().response();
        String token = created.path("[0].token");
        String id = created.path("[0].invitation.id");

        as("auth0|invitee", INVITEE, false).when().get("/api/v1/me/invitations")
                .then().statusCode(403).body("code", is(CODE));
        as("auth0|invitee", INVITEE, false).contentType("application/json")
                .body("{\"token\":\"" + token + "\"}").when().post("/api/v1/me/invitations/accept")
                .then().statusCode(403).body("code", is(CODE));
        as("auth0|invitee", INVITEE, false).when().post("/api/v1/me/invitations/" + id + "/accept")
                .then().statusCode(403).body("code", is(CODE));
        assertEquals("PENDING", invitationStatus());

        as("auth0|invitee", INVITEE, true).when().get("/api/v1/me/invitations")
                .then().statusCode(200).body("organization", contains(ORG));
    }

    @Test
    void aVerifiedDatabaseUserKeepsAccess() {
        as("auth0|member", MEMBER, true).when().get(ACCESS)
                .then().statusCode(200).body("baseRole", is("MEMBER"));
        as("auth0|member", MEMBER, true).when().get(SCOPES)
                .then().statusCode(200).body("slug", hasItem(ORG));
    }

    @Test
    void federatedAndEnterpriseUsersKeepAccessWithoutAVerifiedEmail() {
        for (String subject : new String[] {"google-oauth2|member", "samlp|corp|member", "waad|corp|member"}) {
            for (Boolean verified : new Boolean[] {false, null}) {
                as(subject, MEMBER, verified).when().get(ACCESS)
                        .then().statusCode(200).body("baseRole", is("MEMBER"));
                as(subject, MEMBER, verified).when().get(SCOPES)
                        .then().statusCode(200).body("slug", hasItem(ORG));
            }
        }
        as("google-oauth2|owner", PlatformTestProfile.OWNER_EMAIL, false).when().get("/api/v1/platform/roles/me")
                .then().statusCode(200).body("roleCodes", contains("PLATFORM_OWNER"));
    }

    private static RequestSpecification as(String subject, String email, Boolean verified) {
        return given().header("Authorization",
                "Bearer " + TestTokenFactory.signWebTokenAs(subject, email, verified));
    }

    private String invitationStatus() throws SQLException {
        try (Connection c = ds.getConnection(); var st = c.createStatement();
                ResultSet rs = st.executeQuery("SELECT i.status FROM miot_iam.iam_invitation i "
                        + "JOIN miot_core.organizations o ON o.id = i.organization_id "
                        + "WHERE o.slug = '" + ORG + "' AND i.email = '" + INVITEE + "'")) {
            rs.next();
            return rs.getString(1);
        }
    }
}
