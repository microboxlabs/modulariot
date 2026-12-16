package com.microboxlabs.miot.integrations.alerce;

import com.microboxlabs.miot.integrations.service.ResolvedConnection;
import java.net.URI;
import java.time.ZoneId;
import java.util.Map;

/** The tenant's {@code ALERCE_TMS} connection and its basic-auth credential, read for the arrival job. */
public record AlerceTmsSettings(
        URI baseUrl,
        String tmsOrganization,
        String loginPath,
        String arrivalPath,
        String tmsUsername,
        String tmsPassword,
        ZoneId timeZone,
        String statusConnectionId,
        String statusPath) {

    private static final String METADATA = "metadata";

    public static AlerceTmsSettings from(ResolvedConnection connection) {
        Map<String, Object> metadata = ConnectionFields.orEmpty(connection.metadata());
        ConnectionFields fields = new ConnectionFields("ALERCE_TMS");
        if (connection.baseUrl() == null) {
            fields.missing("baseUrl");
        }
        String tmsOrganization = fields.required(metadata, AlerceTms.META_TMS_ORGANIZATION, METADATA);
        String loginPath = fields.required(metadata, AlerceTms.META_LOGIN_PATH, METADATA);
        String arrivalPath = fields.required(metadata, AlerceTms.META_ARRIVAL_PATH, METADATA);
        String username = fields.required(ConnectionFields.orEmpty(connection.publicConfig()),
                AlerceTms.PUBLIC_USERNAME, "credential");
        String password = fields.requiredSecret(ConnectionFields.orEmpty(connection.secret()),
                AlerceTms.SECRET_PASSWORD);
        String timeZone = fields.required(metadata, AlerceTms.META_TIME_ZONE, METADATA);
        String statusConnectionId = fields.required(metadata, AlerceTms.META_STATUS_CONNECTION_ID, METADATA);
        fields.requireComplete();
        return new AlerceTmsSettings(connection.baseUrl(), tmsOrganization, loginPath, arrivalPath, username,
                password, fields.zone(timeZone), statusConnectionId, ConnectionFields.statusPath(metadata));
    }

    @Override
    public String toString() {
        return "AlerceTmsSettings[<redacted>]";
    }
}
