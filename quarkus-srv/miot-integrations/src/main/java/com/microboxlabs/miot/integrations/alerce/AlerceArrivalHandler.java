package com.microboxlabs.miot.integrations.alerce;

import com.microboxlabs.miot.integrations.jobs.JobOutcome;
import com.microboxlabs.miot.integrations.jobs.ModulithJobHandler;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.time.OffsetDateTime;
import java.util.Map;

/** {@code alerce_arrival}: posts the trip arrival (4.7) to the Alerce TMS. */
@ApplicationScoped
public class AlerceArrivalHandler implements ModulithJobHandler {

    private final AlerceTmsConnections connections;
    private final AlerceTmsClient client;

    @Inject
    public AlerceArrivalHandler(AlerceTmsConnections connections, AlerceTmsClient client) {
        this.connections = connections;
        this.client = client;
    }

    @Override
    public String jobType() {
        return AlerceTms.JOB_ARRIVAL;
    }

    @Override
    public boolean isReady() {
        return connections.anyTmsConfigured();
    }

    @Override
    public JobOutcome handle(String tenantCode, Map<String, Object> payload) {
        String serviceCode = AlercePayload.requireText(payload, AlerceTms.PAYLOAD_SERVICE_CODE);
        String delegateCode = AlercePayload.requireText(payload, AlerceTms.PAYLOAD_DELEGATE_CODE);
        OffsetDateTime arrivalAt = AlercePayload.requireDateTime(payload, AlerceTms.PAYLOAD_ARRIVAL_AT);
        String comment = AlercePayload.optionalText(payload, AlerceTms.PAYLOAD_COMMENT);

        AlerceTmsSettings settings = connections.tmsSettings(tenantCode);
        AlerceTmsClient.ServiceStatus status = client.status(
                connections.statusConnection(tenantCode, settings.statusConnectionId()), settings.statusPath(),
                serviceCode, true);
        if (status.liquidated()) {
            return JobOutcome.skipped("Service " + serviceCode + " is liquidated in Alerce (liquidated_alerce=1)");
        }
        if (status.arrived()) {
            return JobOutcome.skipped("Arrival of service " + serviceCode + " is already in Alerce (arrival_alerce=1)");
        }
        AlerceTmsClient.ArrivalResult result =
                client.notifyArrival(settings, serviceCode, delegateCode, arrivalAt, comment == null ? "" : comment);
        return JobOutcome.succeeded(result == AlerceTmsClient.ArrivalResult.ALREADY_REGISTERED
                ? "Alerce already had the arrival of service " + serviceCode
                : "Alerce accepted the arrival of service " + serviceCode);
    }
}
