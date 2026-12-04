package com.microboxlabs.miot.core.billing;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.microboxlabs.miot.core.auth.PlatformTestProfile;
import io.agroal.api.AgroalDataSource;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.junit.TestProfile;
import jakarta.inject.Inject;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;

/** V0.1.26 on a database whose discount code has redemptions and subscriptions that used it. */
@QuarkusTest
@TestProfile(PlatformTestProfile.class)
class CouponMigrationTest {

    @Inject
    AgroalDataSource ds;

    @ConfigProperty(name = "quarkus.datasource.jdbc.url")
    String url;

    @ConfigProperty(name = "quarkus.datasource.username")
    String user;

    @ConfigProperty(name = "quarkus.datasource.password")
    String password;

    @Test
    void anOldCodeKeepsItsCounterItsSubscriptionsAndStillValidates() throws SQLException {
        String db = "miot_mig_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12)
                .toLowerCase(Locale.ROOT);
        admin("CREATE DATABASE " + db);
        String scratch = url.replaceFirst("/[^/?]+(\\?|$)", "/" + db + "$1");
        UUID paid = UUID.randomUUID();
        UUID pending = UUID.randomUUID();
        UUID abandoned = UUID.randomUUID();
        try {
            Flyway.configure().dataSource(scratch, user, password).locations("classpath:db/migration/core")
                    .schemas("miot_core").createSchemas(true).target("0.1.25").load().migrate();
            try (Connection c = DriverManager.getConnection(scratch, user, password)) {
                exec(c, "INSERT INTO miot_core.organizations (slug, name, tenant_client_id, active) VALUES "
                        + "('m-paid', 'P', 'p', true), ('m-pending', 'Q', 'q', true), ('m-new', 'N', 'n', true)");
                exec(c, "INSERT INTO miot_core.promo_code (id, code, product, offers, intro_price, intro_months,"
                        + " max_redemptions, redemptions, valid_until, created_by) VALUES (7, 'MIG-BETA', 'trama',"
                        + " '[\"STARTER\",\"PRO\"]', 450, 3, 5, 2, '2099-01-01T00:00:00Z', 'someone@example.test')");
                exec(c, subscription(paid, "m-paid", "ACTIVE", "now()"));
                exec(c, subscription(pending, "m-pending", "PENDING", "NULL"));
                exec(c, subscription(abandoned, "m-new", "CANCELED", "NULL"));
            }
            Flyway.configure().dataSource(scratch, user, password).locations("classpath:db/migration/core")
                    .schemas("miot_core").load().migrate();
            try (Connection c = DriverManager.getConnection(scratch, user, password)) {
                assertEquals("7|MIG-BETA|INTRO_PRICE|450|CLP|3|[\"STARTER\", \"PRO\"]|5|2|true",
                        one(c, "SELECT c.id || '|' || p.code || '|' || c.type || '|' || c.value || '|' || c.currency"
                                + " || '|' || c.months || '|' || c.offers::text || '|' || p.max_redemptions || '|'"
                                + " || p.redemptions || '|' || p.active FROM miot_core.coupon c"
                                + " JOIN miot_core.promotion_code p ON p.coupon_id = c.id WHERE p.id = 7"));
                assertEquals("3", one(c, "SELECT count(*) FROM miot_core.product_subscription"
                        + " WHERE promo_code_id = 7 AND promotion_code_id = 7"));
                assertEquals("m-paid,m-pending", one(c, "SELECT string_agg(o.slug, ',' ORDER BY o.slug)"
                        + " FROM miot_core.promotion_redemption r JOIN miot_core.organizations o"
                        + " ON o.id = r.organization_id WHERE r.coupon_id = 7"));
                assertEquals(paid.toString(), one(c, "SELECT r.subscription_id FROM miot_core.promotion_redemption r"
                        + " JOIN miot_core.organizations o ON o.id = r.organization_id WHERE o.slug = 'm-paid'"));
                assertEquals("2", one(c, "SELECT count(*) FROM miot_core.product_price WHERE product = 'trama'"
                        + " AND offer = 'PRO' AND active"));
                assertEquals("trama", one(c, "SELECT code FROM miot_core.product"));

                Coupon coupon = coupon(c);
                PromotionCode code = code(c);
                Long newOrg = Long.valueOf(one(c, "SELECT id FROM miot_core.organizations WHERE slug = 'm-new'"));
                assertTrue(PromotionCodes.redeemable(coupon, code, "trama", "PRO", newOrg, null, Instant.now()));
                assertFalse(PromotionCodes.redeemable(coupon, code, "trama", "TEAM", newOrg, null, Instant.now()));
                assertEquals("8", one(c, "INSERT INTO miot_core.coupon (product, name, type, months, offers)"
                        + " VALUES ('trama', 'next', 'COURTESY', 1, '[\"PRO\"]') RETURNING id"));
            }
        } finally {
            admin("DROP DATABASE IF EXISTS " + db + " WITH (FORCE)");
        }
    }

    private static final String OLD_TAKE = "UPDATE miot_core.promo_code SET redemptions = redemptions + 1"
            + " WHERE id = 7 AND active AND (valid_from IS NULL OR valid_from <= now())"
            + " AND (valid_until IS NULL OR valid_until > now())"
            + " AND (max_redemptions IS NULL OR redemptions < max_redemptions)";
    private static final String OLD_RELEASE = "UPDATE miot_core.promo_code SET redemptions = redemptions - 1"
            + " WHERE id = 7 AND redemptions > 0";
    private static final String NEW_TAKE = "UPDATE miot_core.promotion_code SET redemptions = redemptions + 1"
            + " WHERE id = 7 AND active AND (max_redemptions IS NULL OR redemptions < max_redemptions)";

    @Test
    void thePreviousVersionTakesRedemptionsFromTheNewCounters() throws SQLException {
        withMigratedCode(c -> {
            exec(c, "UPDATE miot_core.promotion_code SET redemptions = 4 WHERE id = 7");
            exec(c, "UPDATE miot_core.coupon SET redemptions = 4 WHERE id = 7");

            assertEquals(1, exec(c, OLD_TAKE));
            assertEquals("5|5", counters(c));
            assertEquals(0, exec(c, NEW_TAKE));
            assertEquals(0, exec(c, OLD_TAKE));
            assertEquals("5|5", counters(c));

            assertEquals(1, exec(c, OLD_RELEASE));
            assertEquals("4|4", counters(c));
            exec(c, "UPDATE miot_core.promotion_code SET active = false WHERE id = 7");
            assertEquals(0, exec(c, OLD_TAKE));
            assertEquals("4|4", counters(c));
        });
    }

    @Test
    void codesCreatedByThePreviousVersionKeepTheirOwnRedemptions() throws SQLException {
        withMigratedCode(c -> {
            exec(c, "INSERT INTO miot_core.promotion_code (coupon_id, code, max_redemptions)"
                    + " VALUES (7, 'NEW-ONLY', 1)");
            exec(c, "INSERT INTO miot_core.promo_code (id, code, product, offers, intro_price, intro_months,"
                    + " created_by) VALUES (8, 'LEGACY-CREATED', 'trama', '[\"PRO\"]', 450, 3, 'old@example.test')");
            assertEquals(1, exec(c, "UPDATE miot_core.promo_code SET redemptions = redemptions + 1 WHERE id = 8"));
            assertEquals("0|2", one(c, "SELECT p.redemptions || '|' || c.redemptions FROM miot_core.promotion_code p"
                    + " JOIN miot_core.coupon c ON c.id = p.coupon_id WHERE p.code = 'NEW-ONLY'"));
            assertEquals("INTRO_PRICE|1|1", one(c, "SELECT c.type || '|' || p.redemptions || '|' || c.redemptions"
                    + " FROM miot_core.promotion_code p JOIN miot_core.coupon c ON c.id = p.coupon_id"
                    + " WHERE p.code = 'LEGACY-CREATED' AND p.legacy_code_id = 8"));
            exec(c, "INSERT INTO miot_core.organizations (slug, name, tenant_client_id, active)"
                    + " VALUES ('m-legacy-created', 'L', 'l', true)");
            exec(c, subscription(UUID.randomUUID(), "m-legacy-created", "PENDING", "NULL").replace(", 7,", ", 8,"));
            assertEquals("LEGACY-CREATED", one(c, "SELECT p.code FROM miot_core.promotion_redemption r"
                    + " JOIN miot_core.promotion_code p ON p.id = r.promotion_code_id"));

            exec(c, "UPDATE miot_core.promo_code SET active = false, redemptions = 0 WHERE id = 7");
            assertEquals("false|2|2", one(c, "SELECT p.active || '|' || p.redemptions || '|' || q.redemptions"
                    + " FROM miot_core.promotion_code p JOIN miot_core.promo_code q ON q.id = p.id WHERE p.id = 7"));
        });
    }

    @Test
    void thePreviousVersionsOfferPricesBecomeTheActivePrices() throws SQLException {
        withMigratedCode(c -> {
            exec(c, "UPDATE miot_core.product_offer SET monthly_price = 12345, annual_price = NULL,"
                    + " updated_by = 'old@example.test' WHERE product = 'trama' AND code = 'PRO'");
            assertEquals("CLP/MONTHLY=12345", one(c, "SELECT string_agg(currency || '/' || period || '=' || amount,"
                    + " ',') FROM miot_core.product_price WHERE product = 'trama' AND offer = 'PRO' AND active"));

            exec(c, "INSERT INTO miot_core.product_offer (product, code, name, monthly_price, limits, features)"
                    + " VALUES ('trama', 'LEGACY', 'Legacy', 777, '{}', '{}')");
            assertEquals("CLP/MONTHLY=777", one(c, "SELECT string_agg(currency || '/' || period || '=' || amount,"
                    + " ',') FROM miot_core.product_price WHERE offer = 'LEGACY' AND active"));

            exec(c, "UPDATE miot_core.product_offer SET name = 'Pro' WHERE product = 'trama' AND code = 'PRO'");
            assertEquals("3", one(c, "SELECT count(*) FROM miot_core.product_price"
                    + " WHERE product = 'trama' AND offer = 'PRO'"));
        });
    }

    @Test
    void aCheckoutOfThePreviousVersionHoldsARedemptionUntilItIsCanceled() throws SQLException {
        withMigratedCode(c -> {
            exec(c, "INSERT INTO miot_core.organizations (slug, name, tenant_client_id, active) VALUES"
                    + " ('m-old', 'O', 'o', true), ('m-mixed', 'M', 'm', true)");
            UUID old = UUID.randomUUID();
            assertEquals(1, exec(c, OLD_TAKE));
            exec(c, subscription(old, "m-old", "PENDING", "NULL"));
            assertEquals("7|7", one(c, "SELECT s.promotion_code_id || '|' || r.coupon_id"
                    + " FROM miot_core.product_subscription s JOIN miot_core.promotion_redemption r"
                    + " ON r.subscription_id = s.id WHERE s.id = '" + old + "'"));
            assertEquals("3|3", counters(c));

            assertEquals(1, exec(c, OLD_RELEASE));
            exec(c, "UPDATE miot_core.product_subscription SET status = 'CANCELED', canceled_at = now()"
                    + " WHERE id = '" + old + "'");
            assertEquals("0", one(c, "SELECT count(*) FROM miot_core.promotion_redemption"
                    + " WHERE subscription_id = '" + old + "'"));
            assertEquals("2|2", counters(c));

            UUID mixed = UUID.randomUUID();
            assertEquals(1, exec(c, NEW_TAKE));
            exec(c, "UPDATE miot_core.coupon SET redemptions = redemptions + 1 WHERE id = 7");
            exec(c, subscription(mixed, "m-mixed", "PENDING", "NULL").replace("promo_code_id", "promotion_code_id"));
            exec(c, "INSERT INTO miot_core.promotion_redemption (promotion_code_id, coupon_id, organization_id,"
                    + " subscription_id) SELECT 7, 7, organization_id, id FROM miot_core.product_subscription"
                    + " WHERE id = '" + mixed + "'");
            exec(c, "UPDATE miot_core.product_subscription SET status = 'CANCELED', canceled_at = now()"
                    + " WHERE id = '" + mixed + "'");
            assertEquals("0", one(c, "SELECT count(*) FROM miot_core.promotion_redemption"
                    + " WHERE subscription_id = '" + mixed + "'"));
            assertEquals("2|2", counters(c));
        });
    }

    @Test
    void thePreviousVersionSeesPaidCheckoutsForAMigratedCoupon() throws SQLException {
        withMigratedCode(c -> {
            exec(c, "INSERT INTO miot_core.organizations (slug, name, tenant_client_id, active) VALUES"
                    + " ('m-child-code', 'M', 'm', true)");
            exec(c, "INSERT INTO miot_core.promotion_code (id, coupon_id, code) VALUES (8, 7, 'MIG-CHILD')");
            UUID sub = UUID.randomUUID();
            exec(c, subscription(sub, "m-child-code", "PENDING", "NULL")
                    .replace("promo_code_id", "promotion_code_id").replace(", 7,", ", 8,"));
            assertEquals("0", one(c, "SELECT count(*) FROM miot_core.product_subscription"
                    + " WHERE promo_code_id IS NOT NULL"));

            exec(c, "UPDATE miot_core.product_subscription SET status = 'ACTIVE', activated_at = now()");
            assertEquals("7|8", one(c, "SELECT promo_code_id || '|' || promotion_code_id"
                    + " FROM miot_core.product_subscription WHERE activated_at IS NOT NULL"));
            assertEquals("2|2", counters(c));
        });
    }

    @Test
    void aWriteOfThePreviousVersionDuringTheMigrationReachesTheNewTables() throws Exception {
        String db = "miot_mig_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12)
                .toLowerCase(Locale.ROOT);
        admin("CREATE DATABASE " + db);
        String scratch = url.replaceFirst("/[^/?]+(\\?|$)", "/" + db + "$1");
        try {
            Flyway.configure().dataSource(scratch, user, password).locations("classpath:db/migration/core")
                    .schemas("miot_core").createSchemas(true).target("0.1.25").load().migrate();
            try (Connection old = DriverManager.getConnection(scratch, user, password);
                    Connection watch = DriverManager.getConnection(scratch, user, password)) {
                exec(old, "INSERT INTO miot_core.promo_code (id, code, product, offers, intro_price, intro_months,"
                        + " max_redemptions, redemptions, valid_until, created_by) VALUES (7, 'MIG-BETA', 'trama',"
                        + " '[\"STARTER\",\"PRO\"]', 450, 3, 5, 4, '2099-01-01T00:00:00Z', 'someone@example.test')");
                old.setAutoCommit(false);
                assertEquals(1, exec(old, OLD_TAKE));
                CompletableFuture<Void> migration = CompletableFuture.runAsync(() -> Flyway.configure()
                        .dataSource(scratch, user, password).locations("classpath:db/migration/core")
                        .schemas("miot_core").target("0.1.26").load().migrate());
                long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(30);
                while (!"1".equals(one(watch, "SELECT count(*) FROM pg_stat_activity WHERE datname = current_database()"
                        + " AND wait_event_type = 'Lock'"))) {
                    assertFalse(migration.isDone(), "the migration did not wait for the open write");
                    assertTrue(System.nanoTime() < deadline, "the migration never waited for the open write");
                    Thread.onSpinWait();
                }
                old.commit();
                migration.get(60, TimeUnit.SECONDS);

                assertEquals("5|5", counters(watch));
                assertEquals(0, exec(watch, NEW_TAKE));
            }
        } finally {
            admin("DROP DATABASE IF EXISTS " + db + " WITH (FORCE)");
        }
    }

    private static String counters(Connection c) throws SQLException {
        return one(c, "SELECT p.redemptions || '|' || c.redemptions FROM miot_core.promotion_code p"
                + " JOIN miot_core.coupon c ON c.id = p.coupon_id WHERE p.id = 7");
    }

    private interface MigratedCheck {
        void run(Connection c) throws SQLException;
    }

    private void withMigratedCode(MigratedCheck check) throws SQLException {
        String db = "miot_mig_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12)
                .toLowerCase(Locale.ROOT);
        admin("CREATE DATABASE " + db);
        String scratch = url.replaceFirst("/[^/?]+(\\?|$)", "/" + db + "$1");
        try {
            Flyway.configure().dataSource(scratch, user, password).locations("classpath:db/migration/core")
                    .schemas("miot_core").createSchemas(true).target("0.1.25").load().migrate();
            try (Connection c = DriverManager.getConnection(scratch, user, password)) {
                exec(c, "INSERT INTO miot_core.promo_code (id, code, product, offers, intro_price, intro_months,"
                        + " max_redemptions, redemptions, valid_until, created_by) VALUES (7, 'MIG-BETA', 'trama',"
                        + " '[\"STARTER\",\"PRO\"]', 450, 3, 5, 2, '2099-01-01T00:00:00Z', 'someone@example.test')");
            }
            Flyway.configure().dataSource(scratch, user, password).locations("classpath:db/migration/core")
                    .schemas("miot_core").target("0.1.26").load().migrate();
            try (Connection c = DriverManager.getConnection(scratch, user, password)) {
                check.run(c);
            }
        } finally {
            admin("DROP DATABASE IF EXISTS " + db + " WITH (FORCE)");
        }
    }

    private static String subscription(UUID id, String slug, String status, String activatedAt) {
        return "INSERT INTO miot_core.product_subscription (id, organization_id, product, offer, period, status,"
                + " provider, currency, list_amount, current_amount, payer_email, promo_code_id, intro_price,"
                + " intro_months, intro_charges_left, activated_at) SELECT '" + id + "', id, 'trama', 'PRO',"
                + " 'MONTHLY', '" + status + "', 'mercadopago', 'CLP', 19990, 450, 'payer@example.test', 7, 450, 3,"
                + " 3, " + activatedAt + " FROM miot_core.organizations WHERE slug = '" + slug + "'";
    }

    private static Coupon coupon(Connection c) throws SQLException {
        try (var st = c.createStatement(); ResultSet rs = st.executeQuery("SELECT * FROM miot_core.coupon"
                + " WHERE id = 7")) {
            rs.next();
            Coupon coupon = new Coupon();
            coupon.id = rs.getLong("id");
            coupon.product = rs.getString("product");
            coupon.type = Coupon.Type.valueOf(rs.getString("type"));
            coupon.value = rs.getLong("value");
            coupon.currency = rs.getString("currency");
            coupon.months = rs.getInt("months");
            coupon.offers = rs.getString("offers");
            coupon.validFrom = instant(rs, "valid_from");
            coupon.validUntil = instant(rs, "valid_until");
            coupon.maxRedemptions = (Integer) rs.getObject("max_redemptions");
            coupon.redemptions = rs.getInt("redemptions");
            coupon.active = rs.getBoolean("active");
            return coupon;
        }
    }

    private static PromotionCode code(Connection c) throws SQLException {
        try (var st = c.createStatement(); ResultSet rs = st.executeQuery("SELECT * FROM miot_core.promotion_code"
                + " WHERE id = 7")) {
            rs.next();
            PromotionCode code = new PromotionCode();
            code.id = rs.getLong("id");
            code.couponId = rs.getLong("coupon_id");
            code.code = rs.getString("code");
            code.maxRedemptions = (Integer) rs.getObject("max_redemptions");
            code.redemptions = rs.getInt("redemptions");
            code.organizationId = (Long) rs.getObject("organization_id");
            code.email = rs.getString("email");
            code.expiresAt = instant(rs, "expires_at");
            code.active = rs.getBoolean("active");
            return code;
        }
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException {
        var value = rs.getTimestamp(column);
        return value == null ? null : value.toInstant();
    }

    private void admin(String sql) throws SQLException {
        try (Connection c = ds.getConnection()) {
            exec(c, sql);
        }
    }

    private static String one(Connection c, String sql) throws SQLException {
        try (var st = c.createStatement(); var rs = st.executeQuery(sql)) {
            return rs.next() ? rs.getString(1) : null;
        }
    }

    private static int exec(Connection c, String sql) throws SQLException {
        try (var st = c.createStatement()) {
            return st.executeUpdate(sql);
        }
    }
}
