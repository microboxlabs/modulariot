package com.microboxlabs.miot.integrations.persistence;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;

import io.vertx.mutiny.core.Vertx;
import io.vertx.mutiny.pgclient.PgBuilder;
import io.vertx.mutiny.sqlclient.Pool;
import io.vertx.mutiny.sqlclient.Row;
import io.vertx.mutiny.sqlclient.Tuple;
import io.vertx.pgclient.PgConnectOptions;
import io.vertx.sqlclient.PoolOptions;
import java.lang.reflect.Field;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import java.util.stream.StreamSupport;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;

/**
 * A chain whose legs run in different lanes: alerce_arrival (modulith) → alerce_delivery (modulith) →
 * diana_image (ecm). Runs the repository's own claim SQL against a real PostgreSQL.
 */
@EnabledIfSystemProperty(named = "miot.integrations.test.pg-url", matches = ".+")
class AsyncJobCrossLaneChainClaimTest {

    private static final Duration TIMEOUT = Duration.ofSeconds(10);
    private static final String TENANT = "tenant-a";
    private static final String CHAIN = "ecm-1:delivery:S-100:task-1";

    private Vertx vertx;
    private Pool pool;
    private String schema;
    private String core;

    @BeforeEach
    void createLedger() throws Exception {
        vertx = Vertx.vertx();
        pool = PgBuilder.pool()
                .connectingTo(PgConnectOptions.fromUri(System.getProperty("miot.integrations.test.pg-url")))
                .with(new PoolOptions().setMaxSize(2)).using(vertx).build();
        String suffix = UUID.randomUUID().toString().replace("-", "");
        schema = "cert_jobs_" + suffix;
        core = "cert_core_" + suffix;
        sql("CREATE SCHEMA " + schema);
        sql("CREATE SCHEMA " + core);
        sql("CREATE TABLE " + core + ".tenants (id BIGINT PRIMARY KEY)");
        for (String file : List.of("V0.6.1__create_async_jobs.sql", "V0.6.29__async_jobs_enqueued_by_webhook.sql",
                "V0.6.30__validate_async_jobs_enqueued_by.sql")) {
            try (var resource = getClass().getResourceAsStream("/db/migration/integrations/" + file)) {
                assertNotNull(resource, file);
                sql(scoped(new String(resource.readAllBytes(), StandardCharsets.UTF_8)));
            }
        }
        sql("ALTER TABLE " + schema + ".async_jobs ADD COLUMN result JSONB");
        insert("alerce_arrival", "modulith", 0);
        insert("alerce_delivery", "modulith", 1);
        insert("diana_image", "ecm", 2);
    }

    @AfterEach
    void dropLedger() {
        assertAll(
                () -> dropSchema(schema),
                () -> dropSchema(core),
                () -> {
                    if (pool != null) {
                        pool.closeAndAwait();
                    }
                },
                () -> {
                    if (vertx != null) {
                        vertx.closeAndAwait();
                    }
                });
    }

    private void dropSchema(String name) {
        if (pool != null && name != null) {
            sql("DROP SCHEMA IF EXISTS " + name + " CASCADE");
        }
    }

    @Test
    void ecmCannotTakeDianaImageUntilTheModulithDeliveryLegSucceeds() throws Exception {
        assertEquals(List.of(), ecmClaim());
        assertEquals(List.of("alerce_arrival"), modulithClaim());
        setState("alerce_arrival", "SUCCEEDED");

        setState("alerce_delivery", "PENDING");
        assertEquals(List.of(), ecmClaim());

        setState("alerce_delivery", "RUNNING");
        assertEquals(List.of(), ecmClaim());

        setState("alerce_delivery", "FAILED");
        assertEquals(List.of(), ecmClaim());

        setState("alerce_delivery", "SUCCEEDED");
        assertEquals(List.of("diana_image"), ecmClaim());
    }

    @Test
    void theModulithTakesTheDeliveryOnlyAfterTheArrival() throws Exception {
        setState("alerce_arrival", "FAILED");
        assertEquals(List.of(), modulithClaimOf("alerce_delivery"));

        setState("alerce_arrival", "SUCCEEDED");
        assertEquals(List.of("alerce_delivery"), modulithClaimOf("alerce_delivery"));
    }

    @Test
    void findsAnEarlierSendBehindNewerSkippedDeliveries() throws Exception {
        String table = schema + ".async_jobs";
        sql("UPDATE " + table + " SET state = 'SUCCEEDED', attempt_history = '[{\"outcome\":\"SUCCEEDED\"}]', "
                + "created_at = now() - interval '1 day' WHERE job_type = 'alerce_delivery'");
        UUID sentId = pool.query("SELECT id FROM " + table + " WHERE job_type = 'alerce_delivery'")
                .execute().await().atMost(TIMEOUT).iterator().next().getUUID("id");
        sql("INSERT INTO " + table + " (tenant_code, source_instance, executor, job_type, correlation_key, "
                + "dedupe_key, state, attempt_history) "
                + "SELECT 'tenant-a', 'ecm-1', 'modulith', 'alerce_delivery', 'S-100', "
                + "'skipped:' || n, 'SUCCEEDED', '[{\"outcome\":\"SKIPPED\"}]'::jsonb FROM generate_series(1, 25) n");

        assertEquals(sentId, successfulSendExcluding(UUID.randomUUID()));
        assertNull(successfulSendExcluding(sentId));
    }

    private UUID successfulSendExcluding(UUID excludedId) throws Exception {
        return pool.preparedQuery(scoped(repositorySql("FIND_SUCCESSFUL_SEND")))
                .execute(Tuple.of(TENANT, "alerce_delivery", "S-100", excludedId))
                .await().atMost(TIMEOUT).stream()
                .findFirst().map(row -> row.getUUID("id")).orElse(null);
    }

    private List<String> ecmClaim() throws Exception {
        return types(pool.preparedQuery(scoped(repositorySql("CLAIM")))
                .execute(Tuple.tuple().addString(TENANT).addString("ecm").addInteger(10).addString("ecm-worker")
                        .addString(null).addInteger(60))
                .await().atMost(TIMEOUT));
    }

    private List<String> modulithClaim() throws Exception {
        return modulithClaimOf("alerce_arrival", "alerce_delivery");
    }

    private List<String> modulithClaimOf(String... jobTypes) throws Exception {
        return types(pool.preparedQuery(scoped(repositorySql("CLAIM_ANY_TENANT")))
                .execute(Tuple.tuple().addString("modulith").addInteger(10).addString("modulith-worker")
                        .addInteger(60).addArrayOfString(jobTypes))
                .await().atMost(TIMEOUT));
    }

    private static List<String> types(Iterable<Row> rows) {
        return StreamSupport.stream(rows.spliterator(), false).map(row -> row.getString("job_type")).toList();
    }

    private void insert(String jobType, String executor, int sequence) {
        pool.preparedQuery("INSERT INTO " + schema + ".async_jobs (tenant_code, source_instance, executor, job_type, "
                        + "correlation_key, chain_key, chain_sequence, dedupe_key) VALUES ($1, 'ecm-1', $2, $3, "
                        + "'S-100', $4, $5, $6)")
                .execute(Tuple.of(TENANT, executor, jobType, CHAIN, sequence, CHAIN + ":" + jobType))
                .await().atMost(TIMEOUT);
    }

    /** Puts one leg in {@code state} with no lease, attempts left and no backoff. */
    private void setState(String jobType, String state) {
        pool.preparedQuery("UPDATE " + schema + ".async_jobs SET state = $1, attempts = 0, locked_until = NULL, "
                        + "locked_by = NULL, next_retry_at = NULL WHERE job_type = $2")
                .execute(Tuple.of(state, jobType)).await().atMost(TIMEOUT);
        if ("RUNNING".equals(state)) {
            pool.preparedQuery("UPDATE " + schema + ".async_jobs SET locked_until = now() + interval '1 minute' "
                    + "WHERE job_type = $1").execute(Tuple.of(jobType)).await().atMost(TIMEOUT);
        }
    }

    private String scoped(String sql) {
        return sql.replace("miot_integrations", schema).replace("miot_core", core);
    }

    private void sql(String statement) {
        pool.query(statement).execute().await().atMost(TIMEOUT);
    }

    private static String repositorySql(String name) throws Exception {
        Field field = AsyncJobRepository.class.getDeclaredField(name);
        field.setAccessible(true);
        return (String) field.get(null);
    }
}
