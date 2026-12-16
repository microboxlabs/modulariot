package com.microboxlabs.miot.integrations.auth.diana;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Map;
import org.junit.jupiter.api.Test;

class DianaTokenCredentialTest {

    private static final DianaTokenCredential CREDENTIAL =
            new DianaTokenCredential("order-user", "order-pass", "SITRANS", "s33d");

    @Test
    void theTokenNamesTheService() {
        // md5("000@SITRANS#enviaOrden|ABCD12|s33d"), computed outside the code under test.
        assertEquals("6d6aef96083aab8230a81d6c0d8dc27c", CREDENTIAL.token("000", "enviaOrden", "ABCD12"));
        // md5("000@SITRANS#enviaImagen|ABCD12|s33d")
        assertEquals("ce3950264939505da5e5cca7b6144c70", CREDENTIAL.token("000", "enviaImagen", "ABCD12"));
    }

    @Test
    void namesEveryMissingField() {
        Map<String, Object> publicConfig = Map.of("username", "u");
        Map<String, Object> secret = Map.of("password", "p");
        IllegalArgumentException error = assertThrows(IllegalArgumentException.class,
                () -> DianaTokenCredential.from(publicConfig, secret));

        assertTrue(error.getMessage().contains("publicConfig organization"), error.getMessage());
        assertTrue(error.getMessage().contains("secret seed"), error.getMessage());
    }

    @Test
    void thePublicHalfNeedsAUserAndAnOrganization() {
        Map<String, Object> noOrganization = Map.of("username", "u");
        assertThrows(IllegalArgumentException.class,
                () -> DianaTokenCredential.validatePublicConfig(noOrganization));
        DianaTokenCredential.validatePublicConfig(Map.of("username", "u", "organization", "SITRANS"));
    }
}
