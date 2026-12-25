package com.microboxlabs.miot.trama.api;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.PrivateKey;
import java.security.interfaces.RSAPublicKey;
import java.time.Instant;
import java.util.Arrays;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.jose4j.jws.AlgorithmIdentifiers;
import org.jose4j.jws.JsonWebSignature;
import org.jose4j.jwt.JwtClaims;
import org.jose4j.jwt.NumericDate;

/** User tokens (RS256, JWKS served at {@code /_test/oidc/jwks}) and island key assertions (EdDSA) for tests. */
@ApplicationScoped
@Path("/_test/oidc")
public class TestAuth {

    static final String ISSUER = "https://mock-oidc.test/";
    static final String WEB_AUDIENCE = "https://api.miot.test/web";
    private static final String KID = "trama-test-rs256";
    private static final KeyPair RSA = generate("RSA");

    @GET
    @Path("/jwks")
    @Produces(MediaType.APPLICATION_JSON)
    public Map<String, Object> jwks() {
        RSAPublicKey key = (RSAPublicKey) RSA.getPublic();
        return Map.of("keys", List.of(Map.of("kty", "RSA", "use", "sig", "alg", "RS256", "kid", KID,
                "n", unsigned(key.getModulus().toByteArray()), "e", unsigned(key.getPublicExponent().toByteArray()))));
    }

    static String user(String email) {
        JwtClaims claims = claims(WEB_AUDIENCE, Instant.now().getEpochSecond(), 300);
        claims.setIssuer(ISSUER);
        claims.setSubject("auth0|" + email);
        claims.setStringClaim("email", email);
        claims.setClaim("email_verified", true);
        claims.setStringClaim("azp", "web-client-id");
        return "Bearer " + sign(claims, RSA.getPrivate(), AlgorithmIdentifiers.RSA_USING_SHA256, KID);
    }

    /** An island's JWT: signed with its Ed25519 key, {@code iss} = {@code sub} = its service account. */
    static String island(PrivateKey signingKey, UUID serviceAccount, UUID keyId) {
        JwtClaims claims = claims(TramaTestProfile.AUDIENCE, Instant.now().getEpochSecond(), 60);
        claims.setIssuer(serviceAccount.toString());
        claims.setSubject(serviceAccount.toString());
        return "Bearer " + sign(claims, signingKey, AlgorithmIdentifiers.EDDSA, keyId.toString());
    }

    static KeyPair generate(String algorithm) {
        try {
            return KeyPairGenerator.getInstance(algorithm).generateKeyPair();
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    /** The raw 32 public key bytes in base64url: the end of the X.509 encoding of an Ed25519 or X25519 key. */
    static String raw(KeyPair pair) {
        byte[] der = pair.getPublic().getEncoded();
        return Base64.getUrlEncoder().withoutPadding().encodeToString(Arrays.copyOfRange(der, der.length - 32,
                der.length));
    }

    private static JwtClaims claims(String audience, long issuedAt, long lifetime) {
        JwtClaims claims = new JwtClaims();
        claims.setAudience(audience);
        claims.setIssuedAt(NumericDate.fromSeconds(issuedAt));
        claims.setExpirationTime(NumericDate.fromSeconds(issuedAt + lifetime));
        claims.setJwtId(UUID.randomUUID().toString());
        return claims;
    }

    private static String sign(JwtClaims claims, PrivateKey key, String algorithm, String kid) {
        try {
            JsonWebSignature jws = new JsonWebSignature();
            jws.setPayload(claims.toJson());
            jws.setKey(key);
            jws.setAlgorithmHeaderValue(algorithm);
            jws.setHeader("typ", "JWT");
            jws.setKeyIdHeaderValue(kid);
            return jws.getCompactSerialization();
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private static String unsigned(byte[] bytes) {
        byte[] trimmed = bytes.length > 1 && bytes[0] == 0 ? Arrays.copyOfRange(bytes, 1, bytes.length) : bytes;
        return Base64.getUrlEncoder().withoutPadding().encodeToString(trimmed);
    }
}
