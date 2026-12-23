package com.microboxlabs.miot.core.iam;

import static io.restassured.RestAssured.given;
import static org.junit.jupiter.api.Assertions.assertEquals;

import com.microboxlabs.miot.core.auth.PlatformTestProfile;
import com.microboxlabs.miot.core.auth.TestTokenFactory;
import com.microboxlabs.miot.core.iam.PermissionHolders.Holder;
import io.agroal.api.AgroalDataSource;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.junit.TestProfile;
import io.restassured.response.Response;
import jakarta.inject.Inject;
import java.sql.SQLException;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

@QuarkusTest
@TestProfile(PlatformTestProfile.class)
class PermissionHoldersTest {

    private static final String ROLE = CoordinatorAccessCatalog.CONTROL_TOWER_EXECUTIVE;
    private static final String PERMISSION = CoordinatorAccessCatalog.REPORTS_VIEW;
    /** Owners and Admins do not have it. */
    private static final String EXPLICIT = CoordinatorAccessCatalog.STAGE_CONTROL_TOWER;
    private static final List<String> USERS = List.of("admin", "custom", "direct", "expired", "left", "none", "other",
            "owner", "sub", "team", "viewer");

    @Inject
    AgroalDataSource ds;

    @Inject
    PermissionHolders holders;

    @BeforeEach
    void seed() throws SQLException {
        exec("INSERT INTO miot_core.organizations (slug, name, tenant_client_id, membership_source) VALUES "
                + "('holders-a', 'A', 'holders-a', 'NATIVE'), ('holders-b', 'B', 'holders-b', 'NATIVE')");
        exec("INSERT INTO miot_core.organizations (slug, name, tenant_client_id, membership_source, parent_id) "
                + "SELECT 'holders-a-1', 'A1', 'holders-a-1', 'NATIVE', id FROM miot_core.organizations "
                + "WHERE slug = 'holders-a'");
        for (String user : USERS) {
            exec("INSERT INTO miot_iam.iam_user (email, name) VALUES ('" + email(user) + "', '" + user + "')");
            member("holders-a", user);
        }
        member("holders-b", "other");
        exec("UPDATE miot_iam.iam_membership SET base_role = 'OWNER' WHERE user_id = " + id("owner"));
        exec("UPDATE miot_iam.iam_membership SET base_role = 'ADMIN' WHERE user_id = " + id("admin"));
        exec("INSERT INTO miot_iam.iam_custom_role (organization_id, role_key, name_es, name_en, permission_keys) "
                + "VALUES (" + org("holders-a") + ", 'custom:tower', 'T', 'T', 'org:read," + PERMISSION + "," + EXPLICIT + "'), ("
                + org("holders-a") + ", 'custom:map', 'M', 'M', '" + CoordinatorAccessCatalog.GEOGRAPHIC_VIEW + "')");
        bind("holders-a", "USER", id("custom"), "'ORGANIZATION', ''", "custom:tower");
        bind("holders-a", "USER", id("viewer"), "'ORGANIZATION', ''", "custom:map");
        exec("UPDATE miot_iam.iam_membership SET status = 'SUSPENDED' WHERE user_id = " + id("left"));
        for (String user : List.of("direct", "expired", "left")) {
            bind("holders-a", "USER", id(user), "'ORGANIZATION', ''");
        }
        exec("UPDATE miot_iam.iam_role_binding SET expires_at = now() - interval '1 minute' WHERE principal_id = "
                + id("expired") + "::text");
        bind("holders-b", "USER", id("other"), "'ORGANIZATION', ''");
        bind("holders-a", "USER", id("sub"), "'SUB_ACCOUNT', " + org("holders-a-1") + "::text");
        exec("INSERT INTO miot_iam.iam_team (organization_id, name) VALUES (" + org("holders-a") + ", 'Tower')");
        String team = "(SELECT id FROM miot_iam.iam_team WHERE organization_id = " + org("holders-a") + ")";
        exec("INSERT INTO miot_iam.iam_team_member (team_id, user_id) VALUES (" + team + ", " + id("team") + ")");
        bind("holders-a", "TEAM", team, "'ORGANIZATION', ''");
    }

    @AfterEach
    void clean() throws SQLException {
        exec("DELETE FROM miot_core.organizations WHERE slug = 'holders-a-1'");
        exec("DELETE FROM miot_core.organizations WHERE slug IN ('holders-a', 'holders-b')");
        exec("DELETE FROM miot_iam.iam_user WHERE email LIKE '%@holders.example.com'");
    }

    @Test
    void listsActiveMembersWithTheirName() {
        assertEquals(new Holder("admin@holders.example.com", "admin"), holders.of("holders-a", PERMISSION).get(0));
        assertEquals(List.of("admin", "custom", "direct", "owner", "team"), names("holders-a", PERMISSION));
        assertEquals(List.of("custom", "direct", "team"), names("holders-a", EXPLICIT));
        assertEquals(List.of("other"), names("holders-b", PERMISSION));
        assertEquals(List.of(), names("missing", PERMISSION));
    }

    @Test
    void aSubAccountAlsoHasItsParentsHolders() {
        assertEquals(List.of("admin", "custom", "direct", "owner", "sub", "team"), names("holders-a-1", PERMISSION));
    }

    @Test
    void theListIsWhoeverTheEvaluatorGrantsThePermission() {
        for (String slug : List.of("holders-a", "holders-a-1", "holders-b")) {
            for (String permission : List.of(PERMISSION, EXPLICIT)) {
                assertEquals(USERS.stream().filter(user -> granted(slug, user, permission)).toList(),
                        names(slug, permission), slug + " " + permission);
            }
        }
    }

    private static boolean granted(String slug, String user, String permission) {
        Response access = given().header("Authorization", "Bearer " + TestTokenFactory.signWebToken(email(user)))
                .when().get("/api/v1/orgs/" + slug + "/me/access");
        return access.statusCode() == 200 && access.jsonPath().getList("permissions").contains(permission);
    }

    private List<String> names(String slug, String permission) {
        return holders.of(slug, permission).stream().map(h -> h.email().split("@")[0]).toList();
    }

    private static String email(String user) {
        return user + "@holders.example.com";
    }

    private static String id(String user) {
        return "(SELECT id FROM miot_iam.iam_user WHERE email = '" + email(user) + "')";
    }

    private static String org(String slug) {
        return "(SELECT id FROM miot_core.organizations WHERE slug = '" + slug + "')";
    }

    private void member(String slug, String user) throws SQLException {
        exec("INSERT INTO miot_iam.iam_membership (organization_id, user_id, base_role) VALUES (" + org(slug) + ", "
                + id(user) + ", 'MEMBER')");
    }

    private void bind(String slug, String kind, String principal, String scope) throws SQLException {
        bind(slug, kind, principal, scope, ROLE);
    }

    private void bind(String slug, String kind, String principal, String scope, String role) throws SQLException {
        exec("INSERT INTO miot_iam.iam_role_binding (organization_id, principal_kind, principal_id, role_key, "
                + "scope_kind, scope_id) VALUES (" + org(slug) + ", '" + kind + "', " + principal + "::text, '" + role
                + "', " + scope + ")");
    }

    private void exec(String sql) throws SQLException {
        try (var connection = ds.getConnection(); var statement = connection.createStatement()) {
            statement.execute(sql);
        }
    }
}
