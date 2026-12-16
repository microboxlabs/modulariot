package com.microboxlabs.miot.integrations.alerce;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.microboxlabs.miot.integrations.service.ConnectionResolutionException;
import com.microboxlabs.miot.integrations.service.ResolvedConnection;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;

class AlerceTmsSettingsTest {

    @Test
    void readsTheConnectionAndDefaultsTheStatusPath() {
        AlerceTmsSettings settings = AlerceFixtures.settings();

        assertEquals("rpc/fn_status_alerce", settings.statusPath());
        assertEquals("America/Santiago", settings.timeZone().getId());
        assertEquals("s33d", settings.orderSeed());
        assertFalse(settings.toString().contains("s33d"));
    }

    @Test
    void preservesSignificantWhitespaceInSecrets() {
        ResolvedConnection full = AlerceFixtures.tmsConnection();
        Map<String, Object> secret = new HashMap<>(full.secret());
        secret.put(AlerceTms.SECRET_PASSWORD, " login-password ");
        secret.put(AlerceTms.SECRET_ORDER_PASSWORD, " order-password ");
        secret.put(AlerceTms.SECRET_ORDER_SEED, " seed ");
        var settings = AlerceTmsSettings.from(new ResolvedConnection(full.connectionId(), full.baseUrl(),
                full.metadata(), secret, full.authType(), full.credentialType(), full.publicConfig()));

        assertEquals(" login-password ", settings.tmsPassword());
        assertEquals(" order-password ", settings.orderPassword());
        assertEquals(" seed ", settings.orderSeed());
    }

    @Test
    void namesEveryMissingField() {
        ResolvedConnection full = AlerceFixtures.tmsConnection();
        Map<String, Object> metadata = new HashMap<>(full.metadata());
        metadata.remove(AlerceTms.META_SIGNER_NAME);
        Map<String, Object> secret = new HashMap<>(full.secret());
        secret.remove(AlerceTms.SECRET_ORDER_SEED);

        ResolvedConnection incomplete = new ResolvedConnection(full.connectionId(), full.baseUrl(), metadata,
                secret, full.authType(), full.credentialType(), full.publicConfig());

        ConnectionResolutionException error = assertThrows(ConnectionResolutionException.class,
                () -> AlerceTmsSettings.from(incomplete));

        assertTrue(error.getMessage().contains("metadata signerName"), error.getMessage());
        assertTrue(error.getMessage().contains("credential secret orderSeed"), error.getMessage());
    }

    @Test
    void rejectsAnUnknownTimeZone() {
        ResolvedConnection full = AlerceFixtures.tmsConnection();
        Map<String, Object> metadata = new HashMap<>(full.metadata());
        metadata.put(AlerceTms.META_TIME_ZONE, "Mars/Base");

        ResolvedConnection badZone = new ResolvedConnection(full.connectionId(), full.baseUrl(), metadata,
                full.secret(), full.authType(), full.credentialType(), full.publicConfig());

        assertThrows(ConnectionResolutionException.class, () -> AlerceTmsSettings.from(badZone));
    }
}
