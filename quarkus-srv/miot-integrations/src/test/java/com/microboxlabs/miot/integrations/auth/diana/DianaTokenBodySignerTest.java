package com.microboxlabs.miot.integrations.auth.diana;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.microboxlabs.miot.integrations.auth.AuthResolutionException;
import com.microboxlabs.miot.integrations.auth.CredentialAuthContext;
import com.microboxlabs.miot.integrations.auth.CredentialBodySigner;
import com.microboxlabs.miot.integrations.domain.AuthType;
import com.microboxlabs.miot.integrations.domain.CredentialType;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;

class DianaTokenBodySignerTest {

    private static final CredentialAuthContext CONTEXT = new CredentialAuthContext(
            AuthType.BASIC, CredentialType.ALERCE_DIANA_TOKEN,
            Map.of("username", "order-user", "organization", "SITRANS"),
            Map.of("password", "order-pass", "seed", "s33d"));

    private final DianaTokenBodySigner signer = new DianaTokenBodySigner();

    @Test
    void addsTheOrganizationAndTheTokenOfTheCalledService() {
        CredentialBodySigner.SignedBody signed = signer.sign(CONTEXT, "/RESTAdapter/SITRANSDiana/enviaOrden",
                Map.of("delegacion", "000", "repartidor", "ABCD12", "datos", Map.of()));

        Map<?, ?> body = (Map<?, ?>) signed.body();
        assertEquals("SITRANS", body.get("organizacion"));
        // md5("000@SITRANS#enviaOrden|ABCD12|s33d"), computed outside the code under test.
        assertEquals("6d6aef96083aab8230a81d6c0d8dc27c", body.get("token"));
        assertEquals(Map.of(), body.get("datos"));
        assertEquals(Set.of("token"), signed.secretFields());
    }

    @Test
    void sendsTheValuesItSigned() {
        Map<?, ?> body = (Map<?, ?>) signer.sign(CONTEXT, "/enviaOrden",
                Map.of("delegacion", " 000 ", "repartidor", "ABCD12 ")).body();

        assertEquals("000", body.get("delegacion"));
        assertEquals("ABCD12", body.get("repartidor"));
        assertEquals("6d6aef96083aab8230a81d6c0d8dc27c", body.get("token"));
    }

    @Test
    void theServiceIsTheLastPathSegment() {
        assertEquals("enviaImagen", DianaTokenBodySigner.service("/diana/enviaImagen/"));
        assertEquals("enviaOrden", DianaTokenBodySigner.service("enviaOrden?x=1"));
    }

    @Test
    void refusesABodyWithoutTheDriver() {
        Map<String, Object> noDriver = Map.of("delegacion", "000");
        AuthResolutionException error = assertThrows(AuthResolutionException.class,
                () -> signer.sign(CONTEXT, "/enviaOrden", noDriver));

        assertTrue(error.getMessage().contains("repartidor"), error.getMessage());
    }

    @Test
    void supportsOnlyTheDianaTokenCredential() {
        assertTrue(signer.supports(CredentialType.ALERCE_DIANA_TOKEN));
        assertTrue(!signer.supports(CredentialType.BASIC_AUTH));
    }
}
