package com.microboxlabs.miot.core.iam;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.microboxlabs.miot.core.db.PgTx;
import io.vertx.mutiny.core.buffer.Buffer;
import io.vertx.mutiny.sqlclient.Pool;
import io.vertx.mutiny.sqlclient.Row;
import io.vertx.mutiny.sqlclient.RowIterator;
import io.vertx.mutiny.sqlclient.RowSet;
import io.vertx.mutiny.sqlclient.Tuple;
import io.vertx.pgclient.PgException;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.inject.Instance;
import jakarta.inject.Inject;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Supplier;

/**
 * Service accounts that sign in with Ed25519 keys ({@link KeyAssertions}), for modules that manage their own machine
 * principals. Blocking: each call joins the caller's {@link PgTx} transaction, and every change writes
 * {@code miot_iam.iam_audit_event}. The account acts as {@code MEMBER} of its organization, with no roles.
 */
@ApplicationScoped
public class ServiceAccountKeys {

    private static final Duration TIMEOUT = Duration.ofSeconds(10);
    private static final ObjectMapper JSON = new ObjectMapper();

    public record Account(UUID id, long organizationId, String name, boolean disabled) {
    }

    private final Supplier<Pool> pool;

    @Inject
    ServiceAccountKeys(Instance<Pool> pool) {
        this(pool::get);
    }

    public ServiceAccountKeys(Supplier<Pool> pool) {
        this.pool = pool;
    }

    public Account createAccount(long organizationId, String name, String actor) {
        Row r = query("INSERT INTO miot_iam.iam_service_account (organization_id, name, created_by)"
                + " VALUES ($1, $2, $3) RETURNING id, organization_id, name, disabled",
                Tuple.of(organizationId, name, actor)).iterator().next();
        Account account = account(r);
        audit(organizationId, actor, "service-account.created", name, Map.of("roles", List.of()));
        return account;
    }

    public Optional<Account> account(UUID id) {
        RowIterator<Row> it = query("SELECT id, organization_id, name, disabled FROM miot_iam.iam_service_account"
                + " WHERE id = $1", Tuple.of(id)).iterator();
        return it.hasNext() ? Optional.of(account(it.next())) : Optional.empty();
    }

    /** Whether the organization has an account with this name, ignoring case, as the unique index does. */
    public boolean nameTaken(long organizationId, String name) {
        return query("SELECT 1 FROM miot_iam.iam_service_account WHERE organization_id = $1"
                + " AND lower(name) = lower($2)", Tuple.of(organizationId, name)).rowCount() > 0;
    }

    /** Stores a raw 32-byte Ed25519 public key; returns its id, the {@code kid} of the account's assertions. */
    public UUID addKey(Account account, byte[] publicKey, String actor) {
        if (publicKey == null || publicKey.length != KeyAssertion.KEY_LENGTH) {
            throw new IllegalArgumentException("An Ed25519 public key has 32 bytes");
        }
        UUID keyId = query("INSERT INTO miot_iam.iam_service_account_key (service_account_id, public_key)"
                + " VALUES ($1, $2) RETURNING id",
                Tuple.tuple().addUUID(account.id()).addBuffer(Buffer.buffer(publicKey)))
                .iterator().next().getUUID("id");
        audit(account.organizationId(), actor, "service-account-key.added", account.name(),
                Map.of("keyId", keyId.toString()));
        return keyId;
    }

    /** Revokes the account's keys that are not revoked yet; their ids. */
    public List<UUID> revokeKeys(Account account, String actor) {
        List<UUID> revoked = new ArrayList<>();
        query("UPDATE miot_iam.iam_service_account_key SET revoked_at = now()"
                + " WHERE service_account_id = $1 AND revoked_at IS NULL RETURNING id", Tuple.of(account.id()))
                .forEach(r -> revoked.add(r.getUUID("id")));
        if (!revoked.isEmpty()) {
            audit(account.organizationId(), actor, "service-account-key.revoked", account.name(),
                    Map.of("keys", revoked.size()));
        }
        return revoked;
    }

    public void disable(Account account, String actor) {
        if (query("UPDATE miot_iam.iam_service_account SET disabled = true WHERE id = $1 AND NOT disabled",
                Tuple.of(account.id())).rowCount() > 0) {
            audit(account.organizationId(), actor, "service-account.disabled", account.name(), Map.of());
        }
    }

    /** One row of {@code miot_iam.iam_audit_event}; {@code detail} is written as a JSON object. */
    public void audit(Long organizationId, String actor, String action, String target, Map<String, Object> detail) {
        String json;
        try {
            json = JSON.writeValueAsString(detail == null ? Map.of() : detail);
        } catch (JsonProcessingException e) {
            throw new IllegalArgumentException("audit detail is not serializable", e);
        }
        query("INSERT INTO miot_iam.iam_audit_event (organization_id, actor, action, target, detail)"
                + " VALUES ($1, $2, $3, $4, $5::text::jsonb)",
                Tuple.tuple().addLong(organizationId).addString(actor).addString(action).addString(target)
                        .addString(json));
    }

    private static Account account(Row r) {
        return new Account(r.getUUID("id"), r.getLong("organization_id"), r.getString("name"),
                r.getBoolean("disabled"));
    }

    private RowSet<Row> query(String sql, Tuple params) {
        try {
            return PgTx.client(pool.get()).preparedQuery(sql).execute(params).await().atMost(TIMEOUT);
        } catch (PgException e) {
            PgTx.statementFailed();
            if ("23505".equals(e.getSqlState())) {
                throw new IllegalStateException("The organization already has a service account with that name");
            }
            throw PgTx.conflictOr(e);
        }
    }
}
