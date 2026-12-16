package com.microboxlabs.miot.integrations.alerce;

import com.microboxlabs.miot.integrations.auth.diana.DianaTokenCredential;
import com.microboxlabs.miot.integrations.domain.CredentialType;
import com.microboxlabs.miot.integrations.service.ResolvedConnection;
import java.net.URI;
import java.time.ZoneId;
import java.util.Map;

/** The tenant's {@code ALERCE_DIANA} connection and its Alerce Diana Token credential, read for the delivery job. */
public record DianaSettings(
        URI baseUrl,
        String orderPath,
        String delegation,
        String signerName,
        String signerDocument,
        ZoneId timeZone,
        String statusConnectionId,
        String statusPath,
        DianaTokenCredential credential) {

    private static final String METADATA = "metadata";

    public static DianaSettings from(ResolvedConnection connection) {
        Map<String, Object> metadata = ConnectionFields.orEmpty(connection.metadata());
        ConnectionFields fields = new ConnectionFields("ALERCE_DIANA");
        if (connection.baseUrl() == null) {
            fields.missing("baseUrl");
        }
        String orderPath = fields.required(metadata, AlerceTms.META_ORDER_PATH, METADATA);
        String delegation = fields.required(metadata, AlerceTms.META_DELEGATION, METADATA);
        String signerName = fields.required(metadata, AlerceTms.META_SIGNER_NAME, METADATA);
        String signerDocument = fields.required(metadata, AlerceTms.META_SIGNER_DOCUMENT, METADATA);
        String timeZone = fields.required(metadata, AlerceTms.META_TIME_ZONE, METADATA);
        String statusConnectionId = fields.required(metadata, AlerceTms.META_STATUS_CONNECTION_ID, METADATA);
        DianaTokenCredential credential = null;
        if (connection.credentialType() != CredentialType.ALERCE_DIANA_TOKEN) {
            fields.missing("an ALERCE_DIANA_TOKEN credential");
        } else {
            try {
                credential = DianaTokenCredential.from(connection.publicConfig(), connection.secret());
            } catch (IllegalArgumentException e) {
                fields.missing(e.getMessage());
            }
        }
        fields.requireComplete();
        return new DianaSettings(connection.baseUrl(), orderPath, delegation, signerName, signerDocument,
                fields.zone(timeZone), statusConnectionId, ConnectionFields.statusPath(metadata), credential);
    }

    @Override
    public String toString() {
        return "DianaSettings[<redacted>]";
    }
}
