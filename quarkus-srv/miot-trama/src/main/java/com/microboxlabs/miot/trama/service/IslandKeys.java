package com.microboxlabs.miot.trama.service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Optional;
import java.util.regex.Pattern;

/** The encodings of island keys and enrollment tokens. */
public final class IslandKeys {

    public static final String TOKEN_PREFIX = "mti_";
    private static final Pattern KEY = Pattern.compile("[A-Za-z0-9_-]{43}");
    private static final Pattern TOKEN = Pattern.compile("mti_[A-Za-z0-9_-]{43}");
    private static final Base64.Encoder URL = Base64.getUrlEncoder().withoutPadding();

    private IslandKeys() {
    }

    /** The raw 32 bytes of a base64url key without padding; empty when it is anything else. */
    public static Optional<byte[]> decodeKey(String base64url) {
        if (base64url == null || !KEY.matcher(base64url).matches()) {
            return Optional.empty();
        }
        try {
            byte[] raw = Base64.getUrlDecoder().decode(base64url);
            return raw.length == 32 && URL.encodeToString(raw).equals(base64url) ? Optional.of(raw) : Optional.empty();
        } catch (IllegalArgumentException e) {
            return Optional.empty();
        }
    }

    public static String encodeKey(byte[] raw) {
        return raw == null ? null : URL.encodeToString(raw);
    }

    /** Lowercase hex of the first 8 bytes of SHA-256 of the raw X25519 public key. */
    public static String encryptionKeyId(byte[] publicKey) {
        return HexFormat.of().formatHex(Arrays.copyOf(sha256(publicKey), 8));
    }

    /** {@code mti_} and 32 random bytes in base64url. */
    public static String newToken(SecureRandom random) {
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        return TOKEN_PREFIX + URL.encodeToString(bytes);
    }

    public static boolean wellFormedToken(String token) {
        return token != null && TOKEN.matcher(token).matches();
    }

    /** Only this is stored. */
    public static String tokenHash(String token) {
        return HexFormat.of().formatHex(sha256(token.getBytes(StandardCharsets.UTF_8)));
    }

    static byte[] sha256(byte[] bytes) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(bytes);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
