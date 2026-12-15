package com.microboxlabs.miot.integrations.alerce;

import com.microboxlabs.miot.integrations.service.ConnectionResolutionException;
import com.microboxlabs.miot.integrations.service.ResolvedConnection;
import java.net.URI;
import java.time.DateTimeException;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** The tenant's {@code ALERCE_TMS} connection and credential, read for the arrival and delivery jobs. */
public record AlerceTmsSettings(
        URI baseUrl,
        String tmsOrganization,
        String loginPath,
        String arrivalPath,
        String tmsUsername,
        String tmsPassword,
        String orderPath,
        String orderOrganization,
        String orderDelegation,
        String orderUsername,
        String orderPassword,
        String orderSeed,
        String signerName,
        String signerDocument,
        ZoneId timeZone,
        String statusConnectionId,
        String statusPath) {

    private static final String METADATA = "metadata";
    private static final String SECRET = "credential secret";

    public static AlerceTmsSettings from(ResolvedConnection connection) {
        Map<String, Object> metadata = connection.metadata() == null ? Map.of() : connection.metadata();
        Map<String, Object> publicConfig = connection.publicConfig() == null ? Map.of() : connection.publicConfig();
        Map<String, Object> secret = connection.secret() == null ? Map.of() : connection.secret();
        List<String> missing = new ArrayList<>();
        if (connection.baseUrl() == null) {
            missing.add("baseUrl");
        }
        String timeZone = required(metadata, AlerceTms.META_TIME_ZONE, METADATA, missing);
        AlerceTmsSettings settings = new AlerceTmsSettings(
                connection.baseUrl(),
                required(metadata, AlerceTms.META_TMS_ORGANIZATION, METADATA, missing),
                required(metadata, AlerceTms.META_LOGIN_PATH, METADATA, missing),
                required(metadata, AlerceTms.META_ARRIVAL_PATH, METADATA, missing),
                required(publicConfig, AlerceTms.PUBLIC_USERNAME, "credential", missing),
                requiredSecret(secret, AlerceTms.SECRET_PASSWORD, missing),
                required(metadata, AlerceTms.META_ORDER_PATH, METADATA, missing),
                required(metadata, AlerceTms.META_ORDER_ORGANIZATION, METADATA, missing),
                required(metadata, AlerceTms.META_ORDER_DELEGATION, METADATA, missing),
                required(publicConfig, AlerceTms.PUBLIC_ORDER_USERNAME, "credential", missing),
                requiredSecret(secret, AlerceTms.SECRET_ORDER_PASSWORD, missing),
                requiredSecret(secret, AlerceTms.SECRET_ORDER_SEED, missing),
                required(metadata, AlerceTms.META_SIGNER_NAME, METADATA, missing),
                required(metadata, AlerceTms.META_SIGNER_DOCUMENT, METADATA, missing),
                null,
                required(metadata, AlerceTms.META_STATUS_CONNECTION_ID, METADATA, missing),
                text(metadata, AlerceTms.META_STATUS_PATH) == null
                        ? AlerceTms.DEFAULT_STATUS_PATH
                        : text(metadata, AlerceTms.META_STATUS_PATH));
        if (!missing.isEmpty()) {
            throw new ConnectionResolutionException(
                    "The ALERCE_TMS connection is missing " + String.join(", ", missing));
        }
        try {
            return settings.withTimeZone(ZoneId.of(timeZone));
        } catch (DateTimeException e) {
            throw new ConnectionResolutionException("The ALERCE_TMS connection timeZone is not valid: " + timeZone);
        }
    }

    private AlerceTmsSettings withTimeZone(ZoneId zone) {
        return new AlerceTmsSettings(baseUrl, tmsOrganization, loginPath, arrivalPath, tmsUsername, tmsPassword,
                orderPath, orderOrganization, orderDelegation, orderUsername, orderPassword, orderSeed, signerName,
                signerDocument, zone, statusConnectionId, statusPath);
    }

    private static String required(Map<String, Object> source, String key, String where, List<String> missing) {
        String value = text(source, key);
        if (value == null) {
            missing.add(where + " " + key);
        }
        return value;
    }

    private static String requiredSecret(Map<String, Object> secret, String key, List<String> missing) {
        if (secret.get(key) instanceof String value && !value.isBlank()) {
            return value;
        }
        missing.add(SECRET + " " + key);
        return null;
    }

    private static String text(Map<String, Object> source, String key) {
        Object value = source.get(key);
        if (value == null) {
            return null;
        }
        String text = value.toString().trim();
        return text.isEmpty() ? null : text;
    }

    @Override
    public String toString() {
        return "AlerceTmsSettings[<redacted>]";
    }
}
