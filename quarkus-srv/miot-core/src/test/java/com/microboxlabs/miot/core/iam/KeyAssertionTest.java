package com.microboxlabs.miot.core.iam;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.time.Instant;
import java.util.Arrays;
import java.util.Base64;
import java.util.List;
import java.util.UUID;
import java.util.function.Consumer;
import org.jose4j.jws.AlgorithmIdentifiers;
import org.jose4j.jws.JsonWebSignature;
import org.jose4j.jwt.JwtClaims;
import org.jose4j.jwt.NumericDate;
import org.jose4j.keys.HmacKey;
import org.junit.jupiter.api.Test;

class KeyAssertionTest {

    private static final String AUDIENCE = "https://api.example.test";
    private static final List<String> AUDIENCES = List.of("http://localhost:8080", AUDIENCE);
    private static final Instant NOW = Instant.parse("2026-12-24T12:00:00Z");

    private final KeyPair keys = ed25519();
    private final UUID keyId = UUID.randomUUID();
    private final UUID account = UUID.randomUUID();

    @Test
    void acceptsAFreshAssertionSignedByTheAccountsKey() {
        String token = sign(claims(), keyId.toString());

        assertTrue(KeyAssertion.looksLikeAssertion(token));
        KeyAssertion.Claims read = KeyAssertion.read(token, AUDIENCES, NOW);
        assertNotNull(read);
        assertEquals(keyId, read.keyId());
        assertEquals(account, read.serviceAccountId());
        assertTrue(KeyAssertion.accepts(read, stored(account, null)));
        assertTrue(KeyAssertion.signedBy(token, raw(keys)));
    }

    @Test
    void anotherAlgorithmIsNoAssertion() throws Exception {
        JsonWebSignature hs = new JsonWebSignature();
        hs.setPayload(claims().toJson());
        hs.setKey(new HmacKey("a-shared-secret-of-at-least-32-bytes!!".getBytes(StandardCharsets.UTF_8)));
        hs.setAlgorithmHeaderValue(AlgorithmIdentifiers.HMAC_SHA256);
        hs.setKeyIdHeaderValue(keyId.toString());
        String token = hs.getCompactSerialization();

        assertFalse(KeyAssertion.looksLikeAssertion(token));
        assertNull(KeyAssertion.read(token, AUDIENCES, NOW));
        assertFalse(KeyAssertion.looksLikeAssertion("miot_sk_abcdefghijkl_" + "x".repeat(40)));
        assertFalse(KeyAssertion.looksLikeAssertion("not-a-jwt"));

        String eddsa = sign(claims(), keyId.toString());
        String none = base64("{\"alg\":\"none\",\"kid\":\"" + keyId + "\"}") + eddsa.substring(eddsa.indexOf('.'));
        assertNull(KeyAssertion.read(none, AUDIENCES, NOW));
        assertFalse(KeyAssertion.signedBy(none, raw(keys)));
    }

    @Test
    void theKeyIdMustBeAKnownUnrevokedKeyOfTheSubject() {
        assertNull(KeyAssertion.read(sign(claims(), null), AUDIENCES, NOW));
        assertNull(KeyAssertion.read(sign(claims(), "key-1"), AUDIENCES, NOW));

        KeyAssertion.Claims read = KeyAssertion.read(sign(claims(), keyId.toString()), AUDIENCES, NOW);
        assertFalse(KeyAssertion.accepts(read, null), "unknown key");
        assertFalse(KeyAssertion.accepts(read, stored(UUID.randomUUID(), null)), "another account's key");
        assertFalse(KeyAssertion.accepts(read, stored(account, NOW.minusSeconds(1))), "revoked");
        assertFalse(KeyAssertion.accepts(read, new KeyAssertion.StoredKey(account, "RSA", raw(keys), null)));
    }

    @Test
    void theSubjectIsTheIssuerAndAnAccountId() {
        assertNull(read(c -> c.setIssuer(UUID.randomUUID().toString())));
        assertNull(read(c -> c.setIssuer(null)));
        assertNull(read(c -> {
            c.setSubject("service-account");
            c.setIssuer("service-account");
        }));
    }

    @Test
    void theAudienceMustBeConfigured() {
        assertNull(read(c -> c.setAudience("https://elsewhere.test")));
        assertNull(read(c -> c.unsetClaim("aud")));
        assertNotNull(read(c -> c.setAudience("https://elsewhere.test", AUDIENCE)));
        assertNull(KeyAssertion.read(sign(claims(), keyId.toString()), List.of(), NOW), "no audiences: refuse");
    }

    @Test
    void lastsAtMostSixtySecondsWithThirtySecondsOfSkew() {
        long t = NOW.getEpochSecond();
        assertNotNull(read(c -> times(c, t - 60, t)));
        assertNull(read(c -> times(c, t - 61, t)), "longer than 60 s");
        assertNotNull(read(c -> times(c, t + 30, t + 60)));
        assertNull(read(c -> times(c, t + 31, t + 60)), "issued too far in the future");
        assertNotNull(read(c -> times(c, t - 89, t - 29)));
        assertNull(read(c -> times(c, t - 90, t - 30)), "expired beyond the skew");
        assertNull(read(c -> times(c, t, t)), "expires when issued");
        assertNull(read(c -> c.unsetClaim("iat")));
        assertNull(read(c -> c.unsetClaim("exp")));
    }

    @Test
    void aLifetimeThatOverflowsIsRefused() {
        assertNull(read(c -> times(c, Long.MIN_VALUE, Long.MAX_VALUE)), "exp - iat wraps to -1");
        assertNull(read(c -> {
            c.setClaim("iat", -1e300);
            c.setClaim("exp", 1e300);
        }), "doubles saturate to the long bounds");
    }

    @Test
    void onlyAKeyAssertionsIdentityNamesItsSigningKey() {
        var signed = IamIdentityAugmentor.serviceAccountIdentity(new ApiKeyService.Holder(account, 7L, "Isla", keyId));
        var apiKey = IamIdentityAugmentor.serviceAccountIdentity(new ApiKeyService.Holder(account, 7L, "Isla"));

        assertEquals(keyId, IamIdentityAugmentor.signingKeyOf(signed));
        assertEquals(account, IamIdentityAugmentor.serviceAccountOf(signed).serviceAccountId());
        assertNull(IamIdentityAugmentor.signingKeyOf(apiKey));
        assertNull(IamIdentityAugmentor.signingKeyOf(null));
    }

    @Test
    void theSignatureMustBeTheKeysAndCoverThePayload() {
        String token = sign(claims(), keyId.toString());
        assertFalse(KeyAssertion.signedBy(token, raw(ed25519())), "another key");

        String[] parts = token.split("\\.");
        String forged = parts[0] + "." + base64(claims().toJson().replace(account.toString(),
                UUID.randomUUID().toString())) + "." + parts[2];
        assertFalse(KeyAssertion.signedBy(forged, raw(keys)));
        assertFalse(KeyAssertion.signedBy(token, Arrays.copyOf(raw(keys), 31)));
        assertThrows(GeneralSecurityException.class, () -> KeyAssertion.publicKey(new byte[31]));
    }

    private KeyAssertion.Claims read(Consumer<JwtClaims> change) {
        JwtClaims c = claims();
        change.accept(c);
        return KeyAssertion.read(sign(c, keyId.toString()), AUDIENCES, NOW);
    }

    private KeyAssertion.StoredKey stored(UUID owner, Instant revokedAt) {
        return new KeyAssertion.StoredKey(owner, "Ed25519", raw(keys), revokedAt);
    }

    private JwtClaims claims() {
        JwtClaims c = new JwtClaims();
        c.setIssuer(account.toString());
        c.setSubject(account.toString());
        c.setAudience(AUDIENCE);
        times(c, NOW.getEpochSecond() - 5, NOW.getEpochSecond() + 55);
        c.setJwtId(UUID.randomUUID().toString());
        return c;
    }

    private static void times(JwtClaims c, long issuedAt, long expires) {
        c.setIssuedAt(NumericDate.fromSeconds(issuedAt));
        c.setExpirationTime(NumericDate.fromSeconds(expires));
    }

    private String sign(JwtClaims claims, String kid) {
        try {
            JsonWebSignature jws = new JsonWebSignature();
            jws.setPayload(claims.toJson());
            jws.setKey(keys.getPrivate());
            jws.setAlgorithmHeaderValue(AlgorithmIdentifiers.EDDSA);
            jws.setHeader("typ", "JWT");
            if (kid != null) {
                jws.setKeyIdHeaderValue(kid);
            }
            return jws.getCompactSerialization();
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private static String base64(String json) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(json.getBytes(StandardCharsets.UTF_8));
    }

    static KeyPair ed25519() {
        try {
            return KeyPairGenerator.getInstance("Ed25519").generateKeyPair();
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    /** The raw 32 bytes: the end of the X.509 encoding. */
    static byte[] raw(KeyPair pair) {
        byte[] der = pair.getPublic().getEncoded();
        return Arrays.copyOfRange(der, der.length - 32, der.length);
    }
}
