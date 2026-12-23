package com.microboxlabs.miot.symptoms.store;

import static com.microboxlabs.miot.symptoms.store.PgIds.query;

import com.microboxlabs.miot.symptoms.domain.OperatorActivity;
import io.quarkus.arc.properties.IfBuildProperty;
import io.vertx.mutiny.sqlclient.Pool;
import io.vertx.mutiny.sqlclient.Row;
import io.vertx.mutiny.sqlclient.Tuple;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.inject.Instance;
import jakarta.inject.Inject;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Supplier;

/** {@link OperatorStore} on the modulith database, schema {@code miot_symptoms}. */
@ApplicationScoped
@IfBuildProperty(name = "miot.component.symptoms.enabled", stringValue = "true")
public class PgOperatorStore implements OperatorStore {

    private static final String SEEN = """
            INSERT INTO miot_symptoms.operator_presence AS p (tenant_code, email, name, last_seen_at, session_ends_at)
            VALUES ($1, $2, $3, $4, $5)
            ON CONFLICT (tenant_code, email) DO UPDATE SET name = COALESCE(EXCLUDED.name, p.name),
                last_seen_at = GREATEST(EXCLUDED.last_seen_at, p.last_seen_at),
                session_ends_at = GREATEST(EXCLUDED.session_ends_at, p.session_ends_at)
            WHERE p.session_ends_at NOT BETWEEN $4::timestamptz - interval '10 seconds' AND $4""";

    private static final String SIGNED_OUT = """
            UPDATE miot_symptoms.operator_presence SET session_ends_at = $2
            WHERE lower(email) = lower($1) AND session_ends_at > $2""";

    private static final String LIST = """
            SELECT p.email, p.name, p.last_seen_at, p.session_ends_at, t.symptom_id, t.trip_id, t.opened_at, t.closed_at,
                   COALESCE(t.treating, false) AS treating
            FROM miot_symptoms.operator_presence p
            LEFT JOIN LATERAL (
                SELECT symptom_id, trip_id, opened_at, closed_at, status = 'OPEN' AND updated_at >= $2 AS treating
                FROM miot_symptoms.treatment
                WHERE tenant_code = p.tenant_code AND opened_by = p.email AND status <> 'CANCELLED'
                ORDER BY status = 'OPEN' AND updated_at >= $2 DESC, opened_at DESC
                LIMIT 1
            ) t ON true
            WHERE p.tenant_code = $1
            ORDER BY p.email""";

    private final Supplier<Pool> pool;

    @Inject
    PgOperatorStore(Instance<Pool> pool) {
        this(pool::get);
    }

    PgOperatorStore(Supplier<Pool> pool) {
        this.pool = pool;
    }

    @Override
    public void seen(String tenantCode, String email, String name, OffsetDateTime at, OffsetDateTime sessionEndsAt) {
        query(pool.get(), SEEN, Tuple.of(tenantCode, email, name, at, sessionEndsAt));
    }

    @Override
    public void signedOut(String email, OffsetDateTime at) {
        query(pool.get(), SIGNED_OUT, Tuple.of(email, at));
    }

    @Override
    public List<OperatorActivity> list(String tenantCode, OffsetDateTime treatingSince) {
        List<OperatorActivity> operators = new ArrayList<>();
        for (Row r : query(pool.get(), LIST, Tuple.of(tenantCode, treatingSince))) {
            operators.add(new OperatorActivity(r.getString("email"), r.getString("name"),
                    r.getOffsetDateTime("last_seen_at"), r.getOffsetDateTime("session_ends_at"),
                    r.getLong("symptom_id"), r.getString("trip_id"), r.getBoolean("treating"),
                    r.getOffsetDateTime("opened_at"), r.getOffsetDateTime("closed_at")));
        }
        return operators;
    }
}
