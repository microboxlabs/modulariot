package com.microboxlabs.miot.integrations.auth.diana;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;

/**
 * An Alerce Diana Token credential ({@code ALERCE_DIANA_TOKEN}): HTTP basic auth for the call, plus the
 * organization and seed of the {@code token} that every Diana Pocket request carries in its body.
 *
 * <p>The token is {@code MD5("<delegation>@<organization>#<service>|<driver>|<seed>")}, where the service is the
 * last segment of the endpoint ({@code enviaOrden}, {@code enviaImagen}, {@code cargaOrdenes}).
 */
public record DianaTokenCredential(String username, String password, String organization, String seed) {

    public static final String PUBLIC_USERNAME = "username";
    public static final String PUBLIC_ORGANIZATION = "organization";
    public static final String SECRET_PASSWORD = "password";
    public static final String SECRET_SEED = "seed";

    /**
     * @throws IllegalArgumentException naming every missing field
     */
    public static DianaTokenCredential from(Map<String, Object> publicConfig, Map<String, Object> secret) {
        Map<String, Object> pub = publicConfig == null ? Map.of() : publicConfig;
        Map<String, Object> sec = secret == null ? Map.of() : secret;
        List<String> missing = new ArrayList<>();
        String username = publicText(pub, PUBLIC_USERNAME, missing);
        String organization = publicText(pub, PUBLIC_ORGANIZATION, missing);
        String password = secretText(sec, SECRET_PASSWORD, missing);
        String seed = secretText(sec, SECRET_SEED, missing);
        if (!missing.isEmpty()) {
            throw new IllegalArgumentException("The Alerce Diana Token credential is missing " + String.join(", ", missing));
        }
        return new DianaTokenCredential(username, password, organization, seed);
    }

    /** Checks the non-secret half when a credential is created or edited. */
    public static void validatePublicConfig(Map<String, Object> publicConfig) {
        Map<String, Object> pub = publicConfig == null ? Map.of() : publicConfig;
        List<String> missing = new ArrayList<>();
        publicText(pub, PUBLIC_USERNAME, missing);
        publicText(pub, PUBLIC_ORGANIZATION, missing);
        if (!missing.isEmpty()) {
            throw new IllegalArgumentException("publicConfig is missing " + String.join(", ", missing));
        }
    }

    public String token(String delegation, String service, String driver) {
        String plain = delegation + "@" + organization + "#" + service + "|" + driver + "|" + seed;
        try {
            // Alerce defines the Diana token as MD5; it protects nothing on our side.
            MessageDigest md5 = MessageDigest.getInstance("MD5"); // NOSONAR java:S4790
            return HexFormat.of().formatHex(md5.digest(plain.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("MD5 is not available", e);
        }
    }

    private static String publicText(Map<String, Object> source, String key, List<String> missing) {
        Object value = source.get(key);
        String text = value == null ? "" : value.toString().trim();
        if (text.isEmpty()) {
            missing.add("publicConfig " + key);
            return null;
        }
        return text;
    }

    /** Secrets are kept as typed: spaces can be part of them. */
    private static String secretText(Map<String, Object> source, String key, List<String> missing) {
        if (source.get(key) instanceof String value && !value.isBlank()) {
            return value;
        }
        missing.add("secret " + key);
        return null;
    }

    @Override
    public String toString() {
        return "DianaTokenCredential[username=" + username + ", organization=" + organization + ", <redacted>]";
    }
}
