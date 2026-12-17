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
    void readsTheTmsConnectionAndDefaultsTheStatusPath() {
        AlerceTmsSettings settings = AlerceFixtures.settings();

        assertEquals("rpc/fn_status_alerce", settings.statusPath());
        assertEquals("America/Santiago", settings.timeZone().getId());
        assertEquals("tms-pass", settings.tmsPassword());
        assertFalse(settings.toString().contains("tms-pass"));
    }

    @Test
    void preservesSignificantWhitespaceInThePassword() {
        ResolvedConnection full = AlerceFixtures.tmsConnection();
        var settings = AlerceTmsSettings.from(new ResolvedConnection(full.connectionId(), full.baseUrl(),
                full.metadata(), Map.of(AlerceTms.SECRET_PASSWORD, " login-password "), full.authType(),
                full.credentialType(), full.publicConfig()));

        assertEquals(" login-password ", settings.tmsPassword());
    }

    @Test
    void namesEveryMissingTmsField() {
        ResolvedConnection full = AlerceFixtures.tmsConnection();
        Map<String, Object> metadata = new HashMap<>(full.metadata());
        metadata.remove(AlerceTms.META_LOGIN_PATH);

        ResolvedConnection incomplete = new ResolvedConnection(full.connectionId(), full.baseUrl(), metadata,
                Map.of(), full.authType(), full.credentialType(), full.publicConfig());

        ConnectionResolutionException error = assertThrows(ConnectionResolutionException.class,
                () -> AlerceTmsSettings.from(incomplete));

        assertTrue(error.getMessage().contains("metadata loginPath"), error.getMessage());
        assertTrue(error.getMessage().contains("credential secret password"), error.getMessage());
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
