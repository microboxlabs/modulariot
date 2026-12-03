package com.microboxlabs.miot.core.api;

import static io.restassured.RestAssured.given;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.microboxlabs.miot.core.auth.PlatformTestProfile;
import com.microboxlabs.miot.core.auth.TestMembers;
import com.microboxlabs.miot.core.auth.TestTokenFactory;
import io.agroal.api.AgroalDataSource;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.junit.TestProfile;
import jakarta.inject.Inject;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.List;
import java.util.Map;
import org.hibernate.reactive.mutiny.Mutiny;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * {@code /me/scopes} for people who are not platform owners: which organizations each membership path lists, and that
 * organizations unrelated to the caller cost no query.
 */
@QuarkusTest
@TestProfile(PlatformTestProfile.class)
class MeScopesMembershipTest {

    private static final String P = "scopes-mem-";
    private static final String D = "@scopes-mem.test";

    @Inject
    AgroalDataSource ds;

    @Inject
    Mutiny.SessionFactory sessionFactory;

    @BeforeEach
    void seed() throws SQLException {
        org("root", null, null);
        org("child-a", "root", "76.086.428-5");
        org("child-b", "root", "77.856.310-K");
        org("child-c", "root", null);
        org("domain", null, null);
        org("token", null, null);
        org("other", null, null);
        exec("INSERT INTO miot_core.organization_modules (organization_id, module_code) "
                + "SELECT id, 'CONTROL_TOWER' FROM miot_core.organizations WHERE slug = '" + P + "root'");
        exec("INSERT INTO miot_iam.iam_member_domain (organization_id, domain) "
                + "SELECT id, 'scopes-dom.test' FROM miot_core.organizations WHERE slug = '" + P + "domain'");
        exec("INSERT INTO miot_iam.iam_token_role (organization_id, external_id, role_key) "
                + "SELECT id, 'scopes-mem-admin', 'ADMIN' FROM miot_core.organizations WHERE slug = '" + P
                + "token'");
        try (Connection c = ds.getConnection()) {
            TestMembers.addMember(c, P + "root", "admin" + D, "ADMIN");
            TestMembers.addMember(c, P + "child-a", "child" + D, "MEMBER");
            TestMembers.addMember(c, P + "root", "suspended" + D, "OWNER");
            TestMembers.addMember(c, P + "other", "member" + D, "MEMBER");
        }
        exec("UPDATE miot_iam.iam_membership SET status = 'SUSPENDED' WHERE user_id = "
                + "(SELECT id FROM miot_iam.iam_user WHERE email = 'suspended" + D + "')");
        exec("INSERT INTO miot_iam.iam_user (email) VALUES ('bound" + D + "')");
        exec("INSERT INTO miot_iam.iam_role_binding (organization_id, principal_kind, principal_id, role_key) "
                + "SELECT o.id, 'USER', u.id::text, 'CONTROL_TOWER_OPERATOR' FROM miot_core.organizations o, "
                + "miot_iam.iam_user u WHERE o.slug = '" + P + "root' AND u.email = 'bound" + D + "'");
    }

    @AfterEach
    void clean() throws SQLException {
        exec("DELETE FROM miot_iam.iam_audit_event WHERE target LIKE '%" + D + "' OR target LIKE '%@scopes-dom.test'");
        exec("DELETE FROM miot_core.organizations WHERE slug LIKE '" + P + "%' AND parent_id IS NOT NULL");
        exec("DELETE FROM miot_core.organizations WHERE slug LIKE '" + P + "%'");
        exec("DELETE FROM miot_iam.iam_user WHERE email LIKE '%" + D + "' OR email LIKE '%@scopes-dom.test'");
    }

    @Test
    void anAdminOfTheTopLevelOrganizationSeesItAndItsSubAccounts() {
        assertEquals(List.of(
                scope("root", null, "OWNER", true, List.of("76.086.428-5", "77.856.310-K"), List.of("CONTROL_TOWER")),
                scope("child-a", "76.086.428-5", "OWNER", false, List.of("76.086.428-5"), List.of()),
                scope("child-b", "77.856.310-K", "OWNER", false, List.of("77.856.310-K"), List.of()),
                scope("child-c", null, "OWNER", false, List.of(), List.of())),
                scopes(bearer("admin" + D)));
    }

    @Test
    void aMemberOfOneSubAccountSeesOnlyIt() {
        assertEquals(List.of(scope("child-a", "76.086.428-5", "MEMBER", false, List.of("76.086.428-5"), List.of())),
                scopes(bearer("child" + D)));
    }

    @Test
    void aSuspendedMembershipOrABindingAloneListsNothing() {
        assertEquals(List.of(), scopes(bearer("suspended" + D)));
        assertEquals(List.of(), scopes(bearer("bound" + D)));
        assertEquals(List.of(), scopes(bearer("nobody" + D)));
    }

    @Test
    void aVerifiedEmailOfTheOrganizationsDomainJoinsIt() {
        assertEquals(List.of(scope("domain", null, "MEMBER", true, List.of(), List.of())),
                scopes("Bearer " + TestTokenFactory.signWebToken("new@scopes-dom.test", TestTokenFactory.WEB_AUDIENCE,
                        Map.of("email_verified", true))));
    }

    @Test
    void aRoleIdInTheTokenGivesTheMappedOrganization() {
        assertEquals(List.of(scope("token", null, "OWNER", true, List.of(), List.of())),
                scopes("Bearer " + TestTokenFactory.signWebToken("token" + D, PlatformTestProfile.ROLES_CLAIM,
                        List.of("scopes-mem-admin"))));
    }

    @Test
    void organizationsUnrelatedToTheCallerCostNoQuery() throws SQLException {
        String token = bearer("admin" + D);
        scopes(token);
        long few = queries(token);
        exec("INSERT INTO miot_core.organizations (slug, name, tenant_client_id, active, membership_source) "
                + "SELECT '" + P + "bulk-' || n, 'Bulk', '" + P + "bulk-' || n, true, 'NATIVE' "
                + "FROM generate_series(1, 1000) n");
        long many = queries(token);

        assertTrue(few > 0, "statistics are not counting queries");
        assertEquals(few, many);
    }

    private long queries(String token) {
        Statistics stats = sessionFactory.getStatistics();
        stats.clear();
        scopes(token);
        return stats.getQueryExecutionCount() + stats.getEntityLoadCount();
    }

    private static Map<String, Object> scope(String slug, String taxId, String role, boolean parent,
            List<String> taxIds, List<String> modules) {
        Map<String, Object> m = new java.util.LinkedHashMap<>();
        m.put("slug", P + slug);
        m.put("displayName", "Org " + slug);
        m.put("taxId", taxId);
        m.put("role", role);
        m.put("isParent", parent);
        m.put("effectiveTaxIds", taxIds);
        m.put("modules", modules);
        return m;
    }

    /** The response without {@code organizationId}, which changes between runs. */
    private static List<Map<String, Object>> scopes(String authorization) {
        List<Map<String, Object>> body = given().header("Authorization", authorization)
                .when().get("/api/v1/me/scopes")
                .then().statusCode(200).extract().jsonPath().getList("$");
        return body.stream().map(s -> {
            Map<String, Object> m = new java.util.LinkedHashMap<>(s);
            m.remove("organizationId");
            return m;
        }).toList();
    }

    private static String bearer(String email) {
        return "Bearer " + TestTokenFactory.signWebToken(email);
    }

    private void org(String slug, String parent, String taxId) throws SQLException {
        exec("INSERT INTO miot_core.organizations (slug, name, tenant_client_id, active, membership_source, tax_id, "
                + "parent_id) VALUES ('" + P + slug + "', 'Org " + slug + "', '" + P
                + (parent == null ? slug : parent) + "', true, 'NATIVE', "
                + (taxId == null ? "NULL" : "'" + taxId + "'") + ", "
                + (parent == null ? "NULL" : "(SELECT id FROM miot_core.organizations WHERE slug = '" + P + parent
                        + "')") + ")");
    }

    private void exec(String sql) throws SQLException {
        try (Connection c = ds.getConnection(); var st = c.createStatement()) {
            st.executeUpdate(sql);
        }
    }
}
