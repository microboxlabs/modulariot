package com.microboxlabs.miot.core.iam;

import io.vertx.mutiny.sqlclient.Pool;
import io.vertx.mutiny.sqlclient.Tuple;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.inject.Instance;
import jakarta.inject.Inject;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;

/** The people who hold a role in an organization. Blocking, for worker threads. */
@ApplicationScoped
public class RoleHolders {

    private static final String SELECT = """
            SELECT DISTINCT lower(u.email) AS email, u.name
              FROM miot_core.organizations o
              JOIN miot_iam.iam_role_binding b ON b.organization_id IN (o.id, o.parent_id) AND b.role_key = $2
                   AND (b.expires_at IS NULL OR b.expires_at > now())
                   AND (b.scope_kind = 'ORGANIZATION' OR (b.scope_kind = 'SUB_ACCOUNT' AND b.scope_id = o.id::text))
              LEFT JOIN miot_iam.iam_team_member t ON b.principal_kind = 'TEAM' AND t.team_id::text = b.principal_id
              JOIN miot_iam.iam_user u ON u.status = 'ACTIVE'
                   AND u.id::text = CASE b.principal_kind WHEN 'USER' THEN b.principal_id
                                                          WHEN 'TEAM' THEN t.user_id::text END
             WHERE o.slug = $1 AND EXISTS (
                   SELECT 1 FROM miot_iam.iam_membership m WHERE m.user_id = u.id AND m.status = 'ACTIVE'
                      AND m.organization_id IN (o.id, o.parent_id))
             ORDER BY 1""";

    private final Instance<Pool> pools;

    /** {@code email} in lower case; {@code name} is null until known. */
    public record Holder(String email, String name) {
    }

    @Inject
    public RoleHolders(Instance<Pool> pools) {
        this.pools = pools;
    }

    /** Active members holding {@code roleKey} directly or through a team, by email. */
    public List<Holder> of(String organizationSlug, String roleKey) {
        List<Holder> holders = new ArrayList<>();
        pools.get().preparedQuery(SELECT).execute(Tuple.of(organizationSlug, roleKey))
                .await().atMost(Duration.ofSeconds(10))
                .forEach(row -> holders.add(new Holder(row.getString("email"), row.getString("name"))));
        return holders;
    }
}
