package com.microboxlabs.miot.core.iam;

import static io.restassured.RestAssured.given;
import static org.awaitility.Awaitility.await;
import static org.hamcrest.Matchers.is;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;

import com.microboxlabs.miot.core.auth.PlatformTestProfile;
import com.microboxlabs.miot.core.db.PgTransactions;
import io.agroal.api.AgroalDataSource;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.junit.TestProfile;
import io.vertx.mutiny.sqlclient.Pool;
import jakarta.inject.Inject;
import java.security.KeyPair;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import org.jose4j.jws.AlgorithmIdentifiers;
import org.jose4j.jws.JsonWebSignature;
import org.jose4j.jwt.JwtClaims;
import org.jose4j.jwt.NumericDate;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** A service account signs in with an EdDSA JWT signed by its Ed25519 key, as it does with an API key. */
@QuarkusTest
@TestProfile(PlatformTestProfile.class)
class KeyAssertionApiTest {

    private static final String ORG = "key-assertion-org";
    private static final String ACCESS = "/api/v1/orgs/" + ORG + "/me/access";

    @Inject
    AgroalDataSource ds;

    @Inject
    Pool pool;

    private final KeyPair keys = KeyAssertionTest.ed25519();
    private ServiceAccountKeys accounts;
    private ServiceAccountKeys.Account account;
    private UUID keyId;

    @BeforeEach
    void seed() throws SQLException {
        exec("INSERT INTO miot_core.organizations (slug, name, tenant_client_id, active, membership_source) "
                + "VALUES ('" + ORG + "', 'Keys', 'key-assertion-client', true, 'NATIVE')");
        long orgId = orgId();
        accounts = new ServiceAccountKeys(() -> pool);
        new PgTransactions(() -> pool).inTransaction(() -> {
            account = accounts.createAccount(orgId, "Isla Bodega", "owner@example.test");
            keyId = accounts.addKey(account, KeyAssertionTest.raw(keys), "owner@example.test");
        });
    }

    @AfterEach
    void clean() throws SQLException {
        exec("DELETE FROM miot_iam.iam_audit_event WHERE organization_id IN "
                + "(SELECT id FROM miot_core.organizations WHERE slug = '" + ORG + "')");
        exec("DELETE FROM miot_core.organizations WHERE slug = '" + ORG + "'");
    }

    @Test
    void actsAsAMemberOfItsOrganizationAndRecordsTheKeysUse() throws SQLException {
        given().header("Authorization", bearer(PlatformTestProfile.KEY_ASSERTION_AUDIENCE, 0))
                .when().get(ACCESS).then().statusCode(200).body("baseRole", is("MEMBER"));
        given().header("Authorization", bearer(PlatformTestProfile.KEY_ASSERTION_AUDIENCE, 0))
                .when().get("/api/v1/orgs/key-assertion-elsewhere/me/access").then().statusCode(403);
        assertNotNull(instant("last_used_at"));
        assertEquals(2L, count("SELECT count(*) FROM miot_iam.iam_audit_event WHERE action IN "
                + "('service-account.created', 'service-account-key.added') AND target = 'Isla Bodega'"));
    }

    @Test
    void anotherAudienceOrAnOldTokenIsRefused() {
        given().header("Authorization", bearer("https://elsewhere.example.test", 0))
                .when().get(ACCESS).then().statusCode(401);
        given().header("Authorization", bearer(PlatformTestProfile.KEY_ASSERTION_AUDIENCE, -120))
                .when().get(ACCESS).then().statusCode(401);
    }

    @Test
    void aRevokedKeyOrADisabledAccountIsRefused() {
        new PgTransactions(() -> pool).inTransaction(() -> accounts.revokeKeys(account, "owner@example.test"));
        given().header("Authorization", bearer(PlatformTestProfile.KEY_ASSERTION_AUDIENCE, 0))
                .when().get(ACCESS).then().statusCode(401);

        new PgTransactions(() -> pool).inTransaction(() -> {
            keyId = accounts.addKey(account, KeyAssertionTest.raw(keys), "owner@example.test");
            accounts.disable(account, "owner@example.test");
        });
        given().header("Authorization", bearer(PlatformTestProfile.KEY_ASSERTION_AUDIENCE, 0))
                .when().get(ACCESS).then().statusCode(401);
    }

    @Test
    void recordingTheKeysUseDoesNotUndoARevocationThatCommitsMeanwhile() throws Exception {
        try (Connection revocation = ds.getConnection()) {
            revocation.setAutoCommit(false);
            try (var st = revocation.createStatement()) {
                st.executeUpdate("UPDATE miot_iam.iam_service_account_key SET revoked_at = now() WHERE id = '"
                        + keyId + "'");
            }
            String token = bearer(PlatformTestProfile.KEY_ASSERTION_AUDIENCE, 0);
            CompletableFuture<Integer> signIn = CompletableFuture.supplyAsync(() -> given()
                    .header("Authorization", token).when().get(ACCESS).then().extract().statusCode());
            awaitALockWait();
            revocation.commit();
            assertEquals(200, signIn.get(20, TimeUnit.SECONDS), "the key was valid when it was read");
        }
        assertNotNull(instant("revoked_at"), "the key stays revoked");
        given().header("Authorization", bearer(PlatformTestProfile.KEY_ASSERTION_AUDIENCE, 0))
                .when().get(ACCESS).then().statusCode(401);
    }

    /** Waits until a statement of this database waits for a row lock: here, the last-use update. */
    private void awaitALockWait() {
        await().atMost(Duration.ofSeconds(10)).pollInterval(Duration.ofMillis(20))
                .until(() -> count("SELECT count(*) FROM pg_stat_activity WHERE datname = current_database()"
                        + " AND wait_event_type = 'Lock'") > 0);
    }

    private String bearer(String audience, long shiftSeconds) {
        try {
            long now = Instant.now().getEpochSecond() + shiftSeconds;
            JwtClaims claims = new JwtClaims();
            claims.setIssuer(account.id().toString());
            claims.setSubject(account.id().toString());
            claims.setAudience(audience);
            claims.setIssuedAt(NumericDate.fromSeconds(now));
            claims.setExpirationTime(NumericDate.fromSeconds(now + 60));
            claims.setJwtId(UUID.randomUUID().toString());
            JsonWebSignature jws = new JsonWebSignature();
            jws.setPayload(claims.toJson());
            jws.setKey(keys.getPrivate());
            jws.setAlgorithmHeaderValue(AlgorithmIdentifiers.EDDSA);
            jws.setKeyIdHeaderValue(keyId.toString());
            return "Bearer " + jws.getCompactSerialization();
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private Instant instant(String column) throws SQLException {
        try (Connection c = ds.getConnection(); var st = c.createStatement();
                ResultSet rs = st.executeQuery("SELECT " + column + " FROM miot_iam.iam_service_account_key "
                        + "WHERE id = '" + keyId + "'")) {
            rs.next();
            return rs.getTimestamp(1) == null ? null : rs.getTimestamp(1).toInstant();
        }
    }

    private long orgId() throws SQLException {
        return count("SELECT id FROM miot_core.organizations WHERE slug = '" + ORG + "'");
    }

    private long count(String sql) throws SQLException {
        try (Connection c = ds.getConnection(); var st = c.createStatement(); ResultSet rs = st.executeQuery(sql)) {
            rs.next();
            return rs.getLong(1);
        }
    }

    private void exec(String sql) throws SQLException {
        try (Connection c = ds.getConnection(); var st = c.createStatement()) {
            st.executeUpdate(sql);
        }
    }
}
