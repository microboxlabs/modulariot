package com.microboxlabs.miot.core.iam;

import com.microboxlabs.miot.core.iam.model.IamServiceAccountKey;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.PublicKey;
import java.security.spec.X509EncodedKeySpec;
import java.time.Instant;
import java.util.Arrays;
import java.util.Base64;
import java.util.Collection;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.jose4j.json.JsonUtil;
import org.jose4j.jwa.AlgorithmConstraints;
import org.jose4j.jws.JsonWebSignature;
import org.jose4j.lang.JoseException;

/**
 * An EdDSA JWT that a service account signs with one of its Ed25519 keys and sends as its bearer token. These are
 * the checks that need no database; {@link KeyAssertions} looks up the key and the account.
 */
public final class KeyAssertion {

    public static final String ALGORITHM = "EdDSA";
    public static final int KEY_LENGTH = 32;
    static final long MAX_LIFETIME_SECONDS = 60;
    static final long SKEW_SECONDS = 30;
    private static final int MAX_TOKEN_LENGTH = 4096;
    /** DER prefix of an X.509 Ed25519 public key; the raw 32 bytes follow. */
    private static final byte[] ED25519_PREFIX = HexFormat.of().parseHex("302a300506032b6570032100");

    /** The key ({@code kid}) and the service account ({@code sub}) an assertion names. */
    public record Claims(UUID keyId, UUID serviceAccountId) {
    }

    /** A stored key as the checks need it. */
    public record StoredKey(UUID serviceAccountId, String algorithm, byte[] publicKey, Instant revokedAt) {

        @Override
        public boolean equals(Object o) {
            return o instanceof StoredKey(UUID account, String alg, byte[] key, Instant revoked)
                    && Objects.equals(serviceAccountId, account) && Objects.equals(algorithm, alg)
                    && Arrays.equals(publicKey, key) && Objects.equals(revokedAt, revoked);
        }

        @Override
        public int hashCode() {
            return Objects.hash(serviceAccountId, algorithm, Arrays.hashCode(publicKey), revokedAt);
        }

        @Override
        public String toString() {
            return "StoredKey[serviceAccountId=" + serviceAccountId + ", algorithm=" + algorithm + ", publicKey="
                    + (publicKey == null ? null : publicKey.length + " bytes") + ", revokedAt=" + revokedAt + "]";
        }
    }

    private KeyAssertion() {
    }

    /** Whether the token's JOSE header says {@value #ALGORITHM}: such a bearer is a key assertion. */
    public static boolean looksLikeAssertion(String token) {
        if (token == null || token.length() > MAX_TOKEN_LENGTH) {
            return false;
        }
        int dot = token.indexOf('.');
        return dot > 0 && ALGORITHM.equals(json(token.substring(0, dot)).get("alg"));
    }

    /**
     * The key and account the assertion names, when its header and claims pass every check that needs no key;
     * null otherwise. An empty {@code audiences} accepts nothing.
     */
    public static Claims read(String token, Collection<String> audiences, Instant now) {
        if (token == null || token.length() > MAX_TOKEN_LENGTH || audiences == null || audiences.isEmpty()) {
            return null;
        }
        String[] parts = token.split("\\.", -1);
        if (parts.length != 3) {
            return null;
        }
        Map<String, Object> header = json(parts[0]);
        Map<String, Object> claims = json(parts[1]);
        if (!ALGORITHM.equals(header.get("alg"))) {
            return null;
        }
        UUID keyId = uuid(header.get("kid"));
        UUID subject = uuid(claims.get("sub"));
        if (keyId == null || subject == null || !claims.get("sub").equals(claims.get("iss"))) {
            return null;
        }
        if (!audienceAccepted(claims.get("aud"), audiences)) {
            return null;
        }
        Long issuedAt = seconds(claims.get("iat"));
        Long expires = seconds(claims.get("exp"));
        if (issuedAt == null || expires == null) {
            return null;
        }
        long t = now.getEpochSecond();
        boolean window = lifetimeAllowed(issuedAt, expires)
                && issuedAt <= t + SKEW_SECONDS && expires > t - SKEW_SECONDS;
        return window ? new Claims(keyId, subject) : null;
    }

    /** Whether {@code exp - iat} is positive and at most {@link #MAX_LIFETIME_SECONDS}; false when it overflows. */
    private static boolean lifetimeAllowed(long issuedAt, long expires) {
        try {
            long lifetime = Math.subtractExact(expires, issuedAt);
            return lifetime > 0 && lifetime <= MAX_LIFETIME_SECONDS;
        } catch (ArithmeticException e) {
            return false;
        }
    }

    /** Whether {@code key} may verify an assertion with these claims: it exists, is not revoked, is the account's. */
    public static boolean accepts(Claims claims, StoredKey key) {
        return claims != null && key != null && key.revokedAt() == null
                && claims.serviceAccountId().equals(key.serviceAccountId())
                && IamServiceAccountKey.ED25519.equals(key.algorithm());
    }

    /** Whether the token's signature verifies with the raw Ed25519 public key. */
    public static boolean signedBy(String token, byte[] publicKey) {
        try {
            JsonWebSignature jws = new JsonWebSignature();
            jws.setAlgorithmConstraints(
                    new AlgorithmConstraints(AlgorithmConstraints.ConstraintType.PERMIT, ALGORITHM));
            jws.setCompactSerialization(token);
            jws.setKey(publicKey(publicKey));
            return jws.verifySignature();
        } catch (JoseException | GeneralSecurityException | IllegalArgumentException e) {
            return false;
        }
    }

    /** The JDK key of a raw 32-byte Ed25519 public key. */
    public static PublicKey publicKey(byte[] raw) throws GeneralSecurityException {
        if (raw == null || raw.length != KEY_LENGTH) {
            throw new GeneralSecurityException("An Ed25519 public key has 32 bytes");
        }
        byte[] der = new byte[ED25519_PREFIX.length + KEY_LENGTH];
        System.arraycopy(ED25519_PREFIX, 0, der, 0, ED25519_PREFIX.length);
        System.arraycopy(raw, 0, der, ED25519_PREFIX.length, KEY_LENGTH);
        return KeyFactory.getInstance("Ed25519").generatePublic(new X509EncodedKeySpec(der));
    }

    private static boolean audienceAccepted(Object aud, Collection<String> audiences) {
        if (aud instanceof String s) {
            return audiences.contains(s);
        }
        if (aud instanceof List<?> list) {
            return list.stream().anyMatch(a -> a instanceof String s && audiences.contains(s));
        }
        return false;
    }

    private static Map<String, Object> json(String base64url) {
        try {
            return JsonUtil.parseJson(new String(Base64.getUrlDecoder().decode(base64url), StandardCharsets.UTF_8));
        } catch (JoseException | IllegalArgumentException | ClassCastException e) {
            return Map.of();
        }
    }

    private static UUID uuid(Object value) {
        if (!(value instanceof String s)) {
            return null;
        }
        try {
            UUID id = UUID.fromString(s);
            return id.toString().equalsIgnoreCase(s) ? id : null;
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private static Long seconds(Object value) {
        return value instanceof Number n && Double.isFinite(n.doubleValue()) ? n.longValue() : null;
    }
}
