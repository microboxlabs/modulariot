package com.microboxlabs.miot.integrations.alerce;

import com.microboxlabs.miot.integrations.domain.AsyncJob;
import com.microboxlabs.miot.integrations.jobs.JobOutcome;
import com.microboxlabs.miot.integrations.jobs.ModulithJobHandler;
import com.microboxlabs.miot.integrations.service.AsyncJobService;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;

/**
 * {@code alerce_delivery}: posts one Diana Pocket {@code enviaOrden} (5.11) per expedition of the trip. A retry
 * resends every expedition.
 */
@ApplicationScoped
public class AlerceDeliveryHandler implements ModulithJobHandler {

    static final String ENQUEUED_BY_MANUAL = "manual";

    private final AlerceTmsConnections connections;
    private final AlerceTmsClient client;
    private final AsyncJobService jobs;

    @Inject
    public AlerceDeliveryHandler(AlerceTmsConnections connections, AlerceTmsClient client, AsyncJobService jobs) {
        this.connections = connections;
        this.client = client;
        this.jobs = jobs;
    }

    @Override
    public String jobType() {
        return AlerceTms.JOB_DELIVERY;
    }

    @Override
    public boolean isReady() {
        return connections.anyDianaConfigured();
    }

    @Override
    public JobOutcome handle(String tenantCode, Map<String, Object> payload) {
        return send(tenantCode, payload, null);
    }

    @Override
    public JobOutcome handle(AsyncJob job) {
        return send(job.tenantCode(), job.payload(), job);
    }

    private JobOutcome send(String tenantCode, Map<String, Object> payload, AsyncJob job) {
        String serviceCode = AlercePayload.requireText(payload, AlerceTms.PAYLOAD_SERVICE_CODE);
        String plate = AlercePayload.requireText(payload, AlerceTms.PAYLOAD_TRUCK_LICENSE_PLATE);
        OffsetDateTime deliveredAt = AlercePayload.requireDateTime(payload, AlerceTms.PAYLOAD_DELIVERED_AT);
        List<AlercePayload.Expedition> expeditions = AlercePayload.requireExpeditions(payload);

        String earlier = earlierSuccessfulSend(job, serviceCode);
        if (earlier != null) {
            return JobOutcome.skipped("Delivery of service " + serviceCode + " was already sent by job " + earlier);
        }
        DianaSettings settings = connections.dianaSettings(tenantCode);
        AlerceTmsClient.ServiceStatus status = client.status(
                connections.statusConnection(tenantCode, settings.statusConnectionId()), settings.statusPath(),
                serviceCode, false);
        if (status.liquidated()) {
            return JobOutcome.skipped("Service " + serviceCode + " is liquidated in Alerce (liquidated_alerce=1)");
        }
        for (AlercePayload.Expedition expedition : expeditions) {
            client.sendOrder(settings, plate, serviceCode, deliveredAt, expedition.code(), expedition.number());
        }
        return JobOutcome.succeeded("Alerce accepted enviaOrden for " + expeditions.size()
                        + " expedition(s) of service " + serviceCode,
                Map.of("expeditions", expeditions.stream().map(AlercePayload.Expedition::code).toList()));
    }

    private String earlierSuccessfulSend(AsyncJob job, String serviceCode) {
        if (job == null || ENQUEUED_BY_MANUAL.equals(job.enqueuedBy())) {
            return null;
        }
        try {
            return jobs.findSuccessfulSend(job.tenantCode(), AlerceTms.JOB_DELIVERY, serviceCode, job.id());
        } catch (RuntimeException e) {
            throw new AlerceCallException("Could not verify earlier delivery attempts");
        }
    }
}
