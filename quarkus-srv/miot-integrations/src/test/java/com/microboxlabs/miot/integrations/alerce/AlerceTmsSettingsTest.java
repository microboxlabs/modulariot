package com.microboxlabs.miot.integrations.alerce;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.microboxlabs.miot.integrations.auth.diana.DianaTokenCredential;
import com.microboxlabs.miot.integrations.domain.CredentialType;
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
    void readsTheDianaConnectionAndItsTokenCredential() {
        DianaSettings settings = AlerceFixtures.dianaSettings();

        assertEquals("000", settings.delegation());
        assertEquals("SITRANS", settings.credential().organization());
        assertEquals("s33d", settings.credential().seed());
        assertFalse(settings.toString().contains("s33d"));
        assertFalse(settings.credential().toString().contains("s33d"));
    }

    @Test
    void preservesSignificantWhitespaceInSecrets() {
        ResolvedConnection full = AlerceFixtures.dianaConnection();
        Map<String, Object> secret = new HashMap<>(full.secret());
        secret.put(DianaTokenCredential.SECRET_PASSWORD, " order-password ");
        secret.put(DianaTokenCredential.SECRET_SEED, " seed ");
        var settings = DianaSettings.from(new ResolvedConnection(full.connectionId(), full.baseUrl(),
                full.metadata(), secret, full.authType(), full.credentialType(), full.publicConfig()));

        assertEquals(" order-password ", settings.credential().password());
        assertEquals(" seed ", settings.credential().seed());
    }

    @Test
    void namesEveryMissingDianaField() {
        ResolvedConnection full = AlerceFixtures.dianaConnection();
        Map<String, Object> metadata = new HashMap<>(full.metadata());
        metadata.remove(AlerceTms.META_SIGNER_NAME);
        Map<String, Object> secret = new HashMap<>(full.secret());
        secret.remove(DianaTokenCredential.SECRET_SEED);

        ResolvedConnection incomplete = new ResolvedConnection(full.connectionId(), full.baseUrl(), metadata,
                secret, full.authType(), full.credentialType(), full.publicConfig());

        ConnectionResolutionException error = assertThrows(ConnectionResolutionException.class,
                () -> DianaSettings.from(incomplete));

        assertTrue(error.getMessage().contains("metadata signerName"), error.getMessage());
        assertTrue(error.getMessage().contains("secret seed"), error.getMessage());
    }

    @Test
    void refusesADianaConnectionWithAPlainBasicCredential() {
        ResolvedConnection full = AlerceFixtures.dianaConnection();
        ResolvedConnection basic = new ResolvedConnection(full.connectionId(), full.baseUrl(), full.metadata(),
                full.secret(), full.authType(), CredentialType.BASIC_AUTH, full.publicConfig());

        ConnectionResolutionException error = assertThrows(ConnectionResolutionException.class,
                () -> DianaSettings.from(basic));

        assertTrue(error.getMessage().contains("ALERCE_DIANA_TOKEN"), error.getMessage());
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
