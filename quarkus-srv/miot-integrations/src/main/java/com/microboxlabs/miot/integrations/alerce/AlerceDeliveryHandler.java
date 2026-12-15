package com.microboxlabs.miot.integrations.alerce;

import com.microboxlabs.miot.integrations.domain.AsyncJob;
import com.microboxlabs.miot.integrations.domain.JobQuery;
import com.microboxlabs.miot.integrations.domain.JobState;
import com.microboxlabs.miot.integrations.jobs.JobOutcome;
import com.microboxlabs.miot.integrations.jobs.ModulithJobHandler;
import com.microboxlabs.miot.integrations.service.AsyncJobService;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import org.jboss.logging.Logger;

/**
 * {@code alerce_delivery}: posts one Diana Pocket {@code enviaOrden} (5.11) per expedition of the trip. A retry
 * resends every expedition.
 */
@ApplicationScoped
public class AlerceDeliveryHandler implements ModulithJobHandler {

    private static final Logger LOG = Logger.getLogger(AlerceDeliveryHandler.class);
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
        return connections.anyConfigured();
    }

    @Override
    public JobOutcome handle(String tenantCode, Map<String, Object> payload) {
        return send(tenantCode, payload);
    }

    @Override
    public JobOutcome handle(AsyncJob job) {
        String serviceCode = AlercePayload.requireText(job.payload(), AlerceTms.PAYLOAD_SERVICE_CODE);
        String earlier = earlierSuccessfulSend(job, serviceCode);
        if (earlier != null) {
            return JobOutcome.skipped("Delivery of service " + serviceCode + " was already sent by job " + earlier);
        }
        return send(job.tenantCode(), job.payload());
    }

    private JobOutcome send(String tenantCode, Map<String, Object> payload) {
        String serviceCode = AlercePayload.requireText(payload, AlerceTms.PAYLOAD_SERVICE_CODE);
        String plate = AlercePayload.requireText(payload, AlerceTms.PAYLOAD_TRUCK_LICENSE_PLATE);
        OffsetDateTime deliveredAt = AlercePayload.requireDateTime(payload, AlerceTms.PAYLOAD_DELIVERED_AT);
        List<AlercePayload.Expedition> expeditions = AlercePayload.requireExpeditions(payload);

        AlerceTmsSettings settings = connections.settings(tenantCode);
        AlerceTmsClient.ServiceStatus status = client.status(
                connections.statusConnection(tenantCode, settings), settings.statusPath(), serviceCode);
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

    /**
     * Another {@code alerce_delivery} of the service whose last attempt SUCCEEDED, unless an operator asked for
     * this resend. A SKIPPED report also leaves the job in state SUCCEEDED, so the state alone is not enough. An
     * unreachable ledger does not block the send.
     */
    private String earlierSuccessfulSend(AsyncJob job, String serviceCode) {
        if (ENQUEUED_BY_MANUAL.equals(job.enqueuedBy())) {
            return null;
        }
        try {
            List<AsyncJob> succeeded = jobs.list(job.tenantCode(), new JobQuery(
                    JobState.SUCCEEDED.name(), serviceCode, AlerceTms.JOB_DELIVERY, null, null, null, 20, 0));
            return succeeded.stream()
                    .filter(other -> other.id() != null && !other.id().equals(job.id()))
                    .filter(AlerceDeliveryHandler::lastAttemptSucceeded)
                    .map(AsyncJob::id)
                    .findFirst()
                    .orElse(null);
        } catch (RuntimeException e) {
            LOG.warnf("Duplicate-send check failed for job %s (service %s), sending anyway: %s",
                    job.id(), serviceCode, e.getMessage());
            return null;
        }
    }

    private static boolean lastAttemptSucceeded(AsyncJob job) {
        List<Map<String, Object>> history = job.attemptHistory();
        if (history == null) {
            return false;
        }
        for (int i = history.size() - 1; i >= 0; i--) {
            Object outcome = history.get(i).get("outcome");
            if (JobOutcome.SUCCEEDED.equals(outcome) || JobOutcome.SKIPPED.equals(outcome)) {
                return JobOutcome.SUCCEEDED.equals(outcome);
            }
        }
        return false;
    }
}
