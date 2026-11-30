package com.microboxlabs.miot.edge;

import com.microboxlabs.miot.core.config.IMiotComponent;
import com.microboxlabs.miot.edge.auth.EdgeAuthenticator;
import io.quarkus.arc.lookup.LookupIfProperty;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.inject.Instance;
import jakarta.inject.Inject;
import org.eclipse.microprofile.health.HealthCheck;
import org.eclipse.microprofile.health.HealthCheckResponse;
import org.jboss.logging.Logger;

/** Ingest edge: provider drivers that publish GPS frames to Pulsar. Needs no database. */
@ApplicationScoped
@LookupIfProperty(name = "miot.component.edge.enabled", stringValue = "true")
public class EdgeComponent implements IMiotComponent {

    private static final Logger LOG = Logger.getLogger(EdgeComponent.class);

    private final Instance<EdgeAuthenticator> auth;

    @Inject
    EdgeComponent(Instance<EdgeAuthenticator> auth) {
        this.auth = auth;
    }

    @Override
    public String name() {
        return "edge";
    }

    @Override
    public int priority() {
        return 310;
    }

    @Override
    public void onStart() {
        LOG.info("Edge component started");
        if (!auth.get().configured()) {
            LOG.error("Edge: miot.auth.hs256-secret (AUTH0_HS256_SECRET) is not set; every request is refused");
        }
    }

    @Override
    public void onStop() {
        LOG.info("Edge component stopped");
    }

    /** Down while tokens cannot be verified, so a misconfigured edge takes no traffic. */
    @Override
    public HealthCheck healthCheck() {
        return () -> HealthCheckResponse.named("edge").status(auth.get().configured()).build();
    }
}
