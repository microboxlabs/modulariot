package com.microboxlabs.miot.symptoms.api;

import com.microboxlabs.miot.core.auth.OrganizationContext;
import com.microboxlabs.miot.core.auth.TenantContext;
import com.microboxlabs.miot.core.iam.OrgPermission;
import com.microboxlabs.miot.symptoms.access.ControlTowerAccessCatalog;
import com.microboxlabs.miot.symptoms.service.OperatorService;
import io.quarkus.security.identity.SecurityIdentity;
import io.smallrye.mutiny.Uni;
import io.smallrye.mutiny.infrastructure.Infrastructure;
import jakarta.enterprise.inject.Instance;
import jakarta.inject.Inject;
import jakarta.ws.rs.Priorities;
import jakarta.ws.rs.container.ContainerRequestContext;
import jakarta.ws.rs.core.Response;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.eclipse.microprofile.jwt.JsonWebToken;
import org.jboss.logging.Logger;
import org.jboss.resteasy.reactive.server.ServerRequestFilter;

/**
 * Notes that an operator is using an organization's control tower, at most once a minute. Only a user who can treat
 * cases is an operator. Runs after {@code OrganizationRequestFilter}; a failure is logged and the request goes on.
 */
public class OperatorPresenceFilter {

    private static final Logger LOG = Logger.getLogger(OperatorPresenceFilter.class);
    static final Duration EVERY = Duration.ofMinutes(1);

    private final OrganizationContext organizationContext;
    private final TenantContext tenantContext;
    private final SecurityIdentity identity;
    private final Instance<OperatorService> operators;
    private final Map<Key, Instant> noted = new ConcurrentHashMap<>();

    private record Key(String tenantCode, String email) {
    }

    @Inject
    public OperatorPresenceFilter(OrganizationContext organizationContext, TenantContext tenantContext,
            SecurityIdentity identity, Instance<OperatorService> operators) {
        this.organizationContext = organizationContext;
        this.tenantContext = tenantContext;
        this.identity = identity;
        this.operators = operators;
    }

    @ServerRequestFilter(priority = Priorities.USER + 10)
    public Uni<Response> filter(ContainerRequestContext request) {
        return note(request.getUriInfo().getPath(), Instant.now()).replaceWith((Response) null);
    }

    Uni<Void> note(String path, Instant now) {
        String slug = organizationContext.getOrganizationId();
        String email = organizationContext.getUserEmail();
        String tenant = tenantContext.getTenantCode() != null
                ? tenantContext.getTenantCode() : tenantContext.getClientId();
        if (!isControlTower(path, slug) || tenant == null
                || email == null || email.isBlank() || !operators.isResolvable()) {
            return Uni.createFrom().voidItem();
        }
        Key key = new Key(tenant, email);
        if (!due(key, now)) {
            return Uni.createFrom().voidItem();
        }
        String name = name();
        return identity.checkPermission(OrgPermission.of(ControlTowerAccessCatalog.CASE_TREAT, slug))
                .invoke(operator -> {
                    if (Boolean.TRUE.equals(operator)) {
                        Infrastructure.getDefaultWorkerPool().execute(() -> save(key, name));
                    }
                })
                .onFailure().invoke(e -> failed(key, e))
                .onFailure().recoverWithNull()
                .replaceWithVoid();
    }

    private static boolean isControlTower(String path, String slug) {
        String base = "/orgs/" + slug + "/control-tower";
        return path != null && slug != null && (path.endsWith(base) || path.contains(base + "/"));
    }

    private boolean due(Key key, Instant now) {
        Instant previous = noted.get(key);
        if (previous != null && now.isBefore(previous.plus(EVERY))) {
            return false;
        }
        return previous == null ? noted.putIfAbsent(key, now) == null : noted.replace(key, previous, now);
    }

    private void save(Key key, String name) {
        try {
            operators.get().seen(key.tenantCode(), key.email(), name);
        } catch (RuntimeException e) {
            failed(key, e);
        }
    }

    private void failed(Key key, Throwable e) {
        noted.remove(key);
        LOG.warnf("Could not note an operator's presence in %s: %s", key.tenantCode(), e.getMessage());
    }

    private String name() {
        return identity.getPrincipal() instanceof JsonWebToken jwt ? jwt.getClaim("name") : null;
    }
}
