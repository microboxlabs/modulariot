package com.microboxlabs.miot.core.product;

import static org.junit.jupiter.api.Assertions.assertEquals;

import com.microboxlabs.miot.core.auth.PlatformTestProfile;
import io.agroal.api.AgroalDataSource;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.junit.TestProfile;
import jakarta.inject.Inject;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.util.Locale;
import java.util.UUID;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;

/** V0.1.25 on a database that already holds plans with the old tiers and sources. */
@QuarkusTest
@TestProfile(PlatformTestProfile.class)
class ProductPlanMigrationTest {

    @Inject
    AgroalDataSource ds;

    @ConfigProperty(name = "quarkus.datasource.jdbc.url")
    String url;

    @ConfigProperty(name = "quarkus.datasource.username")
    String user;

    @ConfigProperty(name = "quarkus.datasource.password")
    String password;

    @Test
    void oldTiersBecomeOffersAndFreeIsRemoved() throws SQLException {
        String db = "miot_mig_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12)
                .toLowerCase(Locale.ROOT);
        admin("CREATE DATABASE " + db);
        String scratch = url.replaceFirst("/[^/?]+(\\?|$)", "/" + db + "$1");
        try {
            Flyway.configure().dataSource(scratch, user, password).locations("classpath:db/migration/core")
                    .schemas("miot_core").createSchemas(true).target("0.1.24").load().migrate();
            try (Connection c = DriverManager.getConnection(scratch, user, password)) {
                exec(c, "INSERT INTO miot_core.organizations (slug, name, tenant_client_id, active) VALUES "
                        + "('m-free', 'F', 'f', true), ('m-std', 'S', 's', true), ('m-max', 'M', 'm', true), "
                        + "('m-ent', 'E', 'e', true)");
                exec(c, "INSERT INTO miot_core.organization_product_plan (organization_id, product, tier, source) "
                        + "SELECT id, 'trama', CASE slug WHEN 'm-free' THEN 'FREE' WHEN 'm-std' THEN 'STANDARD' "
                        + "WHEN 'm-max' THEN 'MAX' ELSE 'ENTERPRISE' END, CASE slug WHEN 'm-free' THEN 'DEFAULT' "
                        + "WHEN 'm-std' THEN 'PAYMENT' WHEN 'm-max' THEN 'PROMO' ELSE 'MANUAL' END "
                        + "FROM miot_core.organizations WHERE slug LIKE 'm-%'");
            }
            Flyway.configure().dataSource(scratch, user, password).locations("classpath:db/migration/core")
                    .schemas("miot_core").load().migrate();
            try (Connection c = DriverManager.getConnection(scratch, user, password);
                    var st = c.createStatement();
                    var rs = st.executeQuery("SELECT string_agg(o.slug || '=' || p.offer || '/' || p.source, ',' "
                            + "ORDER BY o.slug) FROM miot_core.organization_product_plan p "
                            + "JOIN miot_core.organizations o ON o.id = p.organization_id")) {
                rs.next();
                assertEquals("m-ent=ENTERPRISE/MANUAL,m-max=TEAM/PROMO,m-std=PRO/MANUAL", rs.getString(1));
            }
        } finally {
            admin("DROP DATABASE IF EXISTS " + db + " WITH (FORCE)");
        }
    }

    private void admin(String sql) throws SQLException {
        try (Connection c = ds.getConnection()) {
            exec(c, sql);
        }
    }

    private static void exec(Connection c, String sql) throws SQLException {
        try (var st = c.createStatement()) {
            st.executeUpdate(sql);
        }
    }
}
