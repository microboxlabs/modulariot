package com.microboxlabs.miot.core.iam;

import io.vertx.mutiny.sqlclient.Pool;
import io.vertx.mutiny.sqlclient.Tuple;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.inject.Instance;
import jakarta.inject.Inject;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Stream;

/**
 * The members who hold a permission in an organization, by the rules of {@link AccessEvaluator}. Blocking, for worker
 * threads.
 */
@ApplicationScoped
public class PermissionHolders {

    private static final String SELECT = """
            SELECT DISTINCT lower(u.email) AS email, u.name
              FROM miot_core.organizations o
              JOIN miot_iam.iam_membership m ON m.organization_id IN (o.id, o.parent_id) AND m.status = 'ACTIVE'
              JOIN miot_iam.iam_user u ON u.id = m.user_id AND u.status = 'ACTIVE'
             WHERE o.slug = $1 AND (m.base_role = ANY($3) OR EXISTS (
                   SELECT 1 FROM miot_iam.iam_role_binding b
                    WHERE b.organization_id IN (o.id, o.parent_id)
                      AND (b.expires_at IS NULL OR b.expires_at > now())
                      AND (b.scope_kind = 'ORGANIZATION'
                           OR (b.scope_kind = 'SUB_ACCOUNT' AND b.scope_id = o.id::text))
                      AND ((b.principal_kind = 'USER' AND b.principal_id = u.id::text)
                           OR (b.principal_kind = 'TEAM' AND EXISTS (
                               SELECT 1 FROM miot_iam.iam_team_member t
                                WHERE t.user_id = u.id AND t.team_id::text = b.principal_id)))
                      AND (b.role_key = ANY($4) OR EXISTS (
                           SELECT 1 FROM miot_iam.iam_custom_role c
                            WHERE c.organization_id = coalesce(o.parent_id, o.id) AND c.role_key = b.role_key
                              AND $2 = ANY(string_to_array(replace(c.permission_keys, ' ', ''), ','))))))
             ORDER BY 1""";

    private final Instance<Pool> pools;
    private final AccessRegistry registry;

    /** {@code email} in lower case; {@code name} is null until known. */
    public record Holder(String email, String name) {
    }

    @Inject
    public PermissionHolders(Instance<Pool> pools, AccessRegistry registry) {
        this.pools = pools;
        this.registry = registry;
    }

    /** By email. Platform owners are listed only where they are members. */
    public List<Holder> of(String organizationSlug, String permission) {
        String[] baseRoles = Stream.of(BaseRole.values())
                .filter(base -> registry.permissionsOf(base).contains(permission)).map(Enum::name)
                .toArray(String[]::new);
        String[] roles = registry.roles().stream().filter(role -> role.permissions().contains(permission))
                .map(RoleDef::key).toArray(String[]::new);
        List<Holder> holders = new ArrayList<>();
        pools.get().preparedQuery(SELECT).execute(Tuple.of(organizationSlug, permission, baseRoles, roles))
                .await().atMost(Duration.ofSeconds(10))
                .forEach(row -> holders.add(new Holder(row.getString("email"), row.getString("name"))));
        return holders;
    }
}
