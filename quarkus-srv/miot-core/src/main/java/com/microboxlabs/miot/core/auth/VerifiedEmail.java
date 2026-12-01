package com.microboxlabs.miot.core.auth;

import io.quarkus.security.identity.SecurityIdentity;
import jakarta.json.JsonString;
import jakarta.json.JsonValue;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.util.Arrays;
import java.util.List;
import org.eclipse.microprofile.config.Config;
import org.eclipse.microprofile.config.ConfigProvider;
import org.eclipse.microprofile.config.ConfigValue;
import org.eclipse.microprofile.jwt.JsonWebToken;

/**
 * The email a token proves. A token whose subject starts with one of
 * {@value #SUBJECT_PREFIXES} proves its {@code email} claim only when {@code email_verified} is true.
 */
public final class VerifiedEmail {

    public static final String SUBJECT_PREFIXES = "miot.auth.verified-email-required-subject-prefixes";
    static final String DEFAULT_SUBJECT_PREFIXES = "auth0|";
    public static final String UNVERIFIED = "email_unverified";

    private VerifiedEmail() {
    }

    /** The email the caller's token proves, or null. */
    public static String of(SecurityIdentity identity) {
        JsonWebToken jwt = token(identity);
        return jwt == null ? null : of(jwt, subjectPrefixes());
    }

    /** True when the token carries an email that the rule does not accept. */
    public static boolean withheld(SecurityIdentity identity) {
        JsonWebToken jwt = token(identity);
        return jwt != null && claimed(jwt) != null && of(jwt, subjectPrefixes()) == null;
    }

    /** Whether the token says the email is verified ({@code email_verified}). */
    public static boolean verified(SecurityIdentity identity) {
        JsonWebToken jwt = token(identity);
        return jwt != null && verified(jwt);
    }

    /** 403 with the code {@value #UNVERIFIED}, for a caller refused only because of this rule. */
    public static Response refusal() {
        return Response.status(Response.Status.FORBIDDEN)
                .entity("{\"error\":\"Email not verified\",\"code\":\"" + UNVERIFIED + "\"}")
                .type(MediaType.APPLICATION_JSON)
                .build();
    }

    static String of(JsonWebToken jwt, List<String> prefixes) {
        String email = claimed(jwt);
        if (email == null || verified(jwt)) {
            return email;
        }
        String subject = jwt.getSubject();
        boolean required = subject != null && prefixes.stream().anyMatch(subject::startsWith);
        return required ? null : email;
    }

    /** Unset: {@value #DEFAULT_SUBJECT_PREFIXES}. Set to an empty value: none, so the rule is off. */
    static List<String> subjectPrefixes(Config config) {
        ConfigValue value = config.getConfigValue(SUBJECT_PREFIXES);
        String raw = value == null || value.getRawValue() == null ? DEFAULT_SUBJECT_PREFIXES : value.getRawValue();
        return Arrays.stream(raw.split(","))
                .map(String::trim)
                .filter(prefix -> !prefix.isEmpty())
                .toList();
    }

    private static List<String> subjectPrefixes() {
        return subjectPrefixes(ConfigProvider.getConfig());
    }

    private static JsonWebToken token(SecurityIdentity identity) {
        return identity != null && !identity.isAnonymous() && identity.getPrincipal() instanceof JsonWebToken jwt
                ? jwt
                : null;
    }

    private static String claimed(JsonWebToken jwt) {
        Object email = jwt.getClaim("email");
        if (email == null) {
            return null;
        }
        String value = email instanceof JsonString json ? json.getString() : email.toString();
        return value.isBlank() ? null : value;
    }

    private static boolean verified(JsonWebToken jwt) {
        Object claim = jwt.getClaim("email_verified");
        if (claim instanceof Boolean b) {
            return b;
        }
        if (claim instanceof JsonValue v) {
            return v.getValueType() == JsonValue.ValueType.TRUE;
        }
        return claim != null && "true".equalsIgnoreCase(claim.toString());
    }
}
