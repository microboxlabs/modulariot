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
 * Finds the connections of the Alerce jobs: the tenant's active {@code ALERCE_TMS} connection whose metadata has
 * {@link AlerceTms#META_ARRIVAL_PATH} for the arrival, and its active {@code ALERCE_DIANA} connection whose
 * metadata has {@link AlerceTms#META_ORDER_PATH} for the delivery. Other connections of those types are left alone.
 */
@ApplicationScoped
public class AlerceTmsConnections {

    private static final Logger LOG = Logger.getLogger(AlerceTmsConnections.class);
    private static final Duration READY_CACHE = Duration.ofSeconds(60);

    private final IntegrationConnectionRepository repository;
    private final IntegrationConnectionResolver resolver;
    private final ReadyCheck tmsReady = new ReadyCheck(ProviderType.ALERCE_TMS, AlerceTms.META_ARRIVAL_PATH);
    private final ReadyCheck dianaReady = new ReadyCheck(ProviderType.ALERCE_DIANA, AlerceTms.META_ORDER_PATH);

    @Inject
    public AlerceTmsConnections(IntegrationConnectionRepository repository, IntegrationConnectionResolver resolver) {
        this.repository = repository;
        this.resolver = resolver;
    }

    /** Whether any tenant has the arrival's connection. Cached for a minute: the worker asks before every claim. */
    public boolean anyTmsConfigured() {
        return tmsReady.configured();
    }

    /** Whether any tenant has the delivery's connection. Cached like {@link #anyTmsConfigured()}. */
    public boolean anyDianaConfigured() {
        return dianaReady.configured();
    }

    /**
     * @throws ConnectionNotConfiguredException when the tenant has no such connection
     * @throws ConnectionResolutionException when it is incomplete
     */
    public AlerceTmsSettings tmsSettings(String tenantCode) {
        return AlerceTmsSettings.from(resolve(tenantCode, ProviderType.ALERCE_TMS, AlerceTms.META_ARRIVAL_PATH));
    }

    /**
     * @throws ConnectionNotConfiguredException when the tenant has no such connection
     * @throws ConnectionResolutionException when it is incomplete
     */
    public DianaSettings dianaSettings(String tenantCode) {
        return DianaSettings.from(resolve(tenantCode, ProviderType.ALERCE_DIANA, AlerceTms.META_ORDER_PATH));
    }

    /** The PostgREST connection that serves {@code fn_status_alerce}. */
    public ResolvedConnection statusConnection(String tenantCode, String statusConnectionId) {
        IntegrationConnection connection = repository.findByTenantAndId(tenantCode, statusConnectionId);
        if (connection == null || connection.providerType() != ProviderType.POSTGREST
                || connection.status() != ConnectionStatus.ACTIVE) {
            throw new ConnectionResolutionException("statusConnectionId must reference an active POSTGREST connection");
        }
        return resolver.resolve(tenantCode, connection);
    }

    private ResolvedConnection resolve(String tenantCode, ProviderType type, String markerKey) {
        IntegrationConnection connection = repository.findActiveByProviderWithMetadataKey(tenantCode, type, markerKey);
        if (connection == null) {
            throw new ConnectionNotConfiguredException("No " + type + " connection with " + markerKey
                    + " is configured for this organization");
        }
        return resolver.resolve(tenantCode, connection);
    }

    private final class ReadyCheck {
        private final ProviderType type;
        private final String markerKey;
        private volatile boolean configured;
        private volatile boolean checked;
        private volatile long checkedAtNanos;

        ReadyCheck(ProviderType type, String markerKey) {
            this.type = type;
            this.markerKey = markerKey;
        }

        boolean configured() {
            long now = System.nanoTime();
            if (checked && now - checkedAtNanos < READY_CACHE.toNanos()) {
                return configured;
            }
            try {
                configured = repository.existsActiveByProviderWithMetadataKey(type, markerKey);
            } catch (RuntimeException e) {
                LOG.warnf("Could not check for an %s connection: %s", type, e.getMessage());
                configured = false;
            }
            checkedAtNanos = now;
            checked = true;
            return configured;
        }
    }
}
