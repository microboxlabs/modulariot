package com.microboxlabs.miot.core.iam;

import static org.junit.jupiter.api.Assertions.assertEquals;

import com.microboxlabs.miot.core.auth.PlatformTestProfile;
import com.microboxlabs.miot.core.iam.RoleHolders.Holder;
import io.agroal.api.AgroalDataSource;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.junit.TestProfile;
import jakarta.inject.Inject;
import java.sql.SQLException;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

@QuarkusTest
@TestProfile(PlatformTestProfile.class)
class RoleHoldersTest {

    private static final String ROLE = "CONTROL_TOWER_EXECUTIVE";

    @Inject
    AgroalDataSource ds;

    @Inject
    RoleHolders holders;

    @BeforeEach
    void seed() throws SQLException {
        exec("INSERT INTO miot_core.organizations (slug, name, tenant_client_id, membership_source) VALUES "
                + "('holders-a', 'A', 'holders-a', 'NATIVE'), ('holders-b', 'B', 'holders-b', 'NATIVE')");
        exec("INSERT INTO miot_core.organizations (slug, name, tenant_client_id, membership_source, parent_id) "
                + "SELECT 'holders-a-1', 'A1', 'holders-a-1', 'NATIVE', id FROM miot_core.organizations "
                + "WHERE slug = 'holders-a'");
        for (String user : List.of("direct", "team", "expired", "left", "other", "none", "sub")) {
            exec("INSERT INTO miot_iam.iam_user (email, name) VALUES ('" + email(user) + "', '" + user + "')");
            member("holders-a", user);
        }
        member("holders-b", "other");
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
    void listsActiveMembersHoldingTheRoleDirectlyOrThroughATeam() {
        assertEquals(List.of(new Holder("direct@holders.example.com", "direct"),
                new Holder("team@holders.example.com", "team")), holders.of("holders-a", ROLE));
        assertEquals(List.of("other@holders.example.com"), emails("holders-b"));
        assertEquals(List.of(), holders.of("holders-a", "CONTROL_TOWER_VIEWER"));
        assertEquals(List.of(), holders.of("missing", ROLE));
    }

    @Test
    void aSubAccountAlsoHasItsParentsHolders() {
        assertEquals(List.of("direct@holders.example.com", "sub@holders.example.com", "team@holders.example.com"),
                emails("holders-a-1"));
    }

    private List<String> emails(String slug) {
        return holders.of(slug, ROLE).stream().map(Holder::email).toList();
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
        exec("INSERT INTO miot_iam.iam_role_binding (organization_id, principal_kind, principal_id, role_key, "
                + "scope_kind, scope_id) VALUES (" + org(slug) + ", '" + kind + "', " + principal + "::text, '" + ROLE
                + "', " + scope + ")");
    }

    private void exec(String sql) throws SQLException {
        try (var connection = ds.getConnection(); var statement = connection.createStatement()) {
            statement.execute(sql);
        }
    }
}
