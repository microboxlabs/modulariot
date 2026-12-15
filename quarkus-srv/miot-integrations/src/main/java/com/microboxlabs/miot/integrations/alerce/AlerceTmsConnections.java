package com.microboxlabs.miot.integrations.alerce;

import com.microboxlabs.miot.integrations.domain.ConnectionStatus;
import com.microboxlabs.miot.integrations.domain.IntegrationConnection;
import com.microboxlabs.miot.integrations.domain.ProviderType;
import com.microboxlabs.miot.integrations.persistence.IntegrationConnectionRepository;
import com.microboxlabs.miot.integrations.service.ConnectionNotConfiguredException;
import com.microboxlabs.miot.integrations.service.ConnectionResolutionException;
import com.microboxlabs.miot.integrations.service.IntegrationConnectionResolver;
import com.microboxlabs.miot.integrations.service.ResolvedConnection;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.time.Duration;
import org.jboss.logging.Logger;

/**
 * Finds the {@code ALERCE_TMS} connection of the arrival and delivery jobs: the tenant's active one whose
 * metadata has {@link AlerceTms#META_ORDER_PATH}. Other {@code ALERCE_TMS} connections are left alone.
 */
@ApplicationScoped
public class AlerceTmsConnections {

    private static final Logger LOG = Logger.getLogger(AlerceTmsConnections.class);
    private static final Duration READY_CACHE = Duration.ofSeconds(60);

    private final IntegrationConnectionRepository repository;
    private final IntegrationConnectionResolver resolver;
    private volatile boolean configured;
    private volatile long checkedAtNanos;
    private volatile boolean checked;

    @Inject
    public AlerceTmsConnections(IntegrationConnectionRepository repository, IntegrationConnectionResolver resolver) {
        this.repository = repository;
        this.resolver = resolver;
    }

    /** Whether any tenant has the connection. Cached for a minute: the worker asks before every claim. */
    public boolean anyConfigured() {
        long now = System.nanoTime();
        if (checked && now - checkedAtNanos < READY_CACHE.toNanos()) {
            return configured;
        }
        try {
            configured = repository.existsActiveByProviderWithMetadataKey(
                    ProviderType.ALERCE_TMS, AlerceTms.META_ORDER_PATH);
        } catch (RuntimeException e) {
            LOG.warnf("Could not check for an ALERCE_TMS connection: %s", e.getMessage());
            configured = false;
        }
        checkedAtNanos = now;
        checked = true;
        return configured;
    }

    /**
     * @throws ConnectionNotConfiguredException when the tenant has no such connection
     * @throws com.microboxlabs.miot.integrations.service.ConnectionResolutionException when it is incomplete
     */
    public AlerceTmsSettings settings(String tenantCode) {
        IntegrationConnection connection = repository.findActiveByProviderWithMetadataKey(
                tenantCode, ProviderType.ALERCE_TMS, AlerceTms.META_ORDER_PATH);
        if (connection == null) {
            throw new ConnectionNotConfiguredException("No ALERCE_TMS connection with "
                    + AlerceTms.META_ORDER_PATH + " is configured for this organization");
        }
        return AlerceTmsSettings.from(resolver.resolve(tenantCode, connection));
    }

    /** The PostgREST connection that serves {@code fn_status_alerce}. */
    public ResolvedConnection statusConnection(String tenantCode, AlerceTmsSettings settings) {
        IntegrationConnection connection = repository.findByTenantAndId(tenantCode, settings.statusConnectionId());
        if (connection == null || connection.providerType() != ProviderType.POSTGREST
                || connection.status() != ConnectionStatus.ACTIVE) {
            throw new ConnectionResolutionException("statusConnectionId must reference an active POSTGREST connection");
        }
        return resolver.resolve(tenantCode, connection);
    }
}
