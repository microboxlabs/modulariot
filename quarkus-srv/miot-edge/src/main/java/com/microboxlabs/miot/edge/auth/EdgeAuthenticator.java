package com.microboxlabs.miot.edge.auth;

import io.smallrye.mutiny.Uni;
import io.vertx.core.Context;
import io.vertx.core.Vertx;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.util.Arrays;
import java.util.Optional;
import java.util.concurrent.CompletionException;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import org.jose4j.jwa.AlgorithmConstraints;
import org.jose4j.jws.AlgorithmIdentifiers;
import org.jose4j.jwt.JwtClaims;
import org.jose4j.jwt.consumer.JwtConsumer;
import org.jose4j.jwt.consumer.JwtConsumerBuilder;
import org.jose4j.keys.HmacKey;

/**
 * Verifies the {@code Authorization} header of an edge request without a database: an Auth0 M2M token (HS256,
 * same issuer, audience and secret as the modulith's M2M paths), or a MIOT API key exchanged for one at the
 * modulith. The token must carry the configured scope.
 */
@ApplicationScoped
public class EdgeAuthenticator {

    static final String NOT_CONFIGURED = "not-configured";
    private static final String BEARER = "Bearer ";
    private static final String M2M_SUFFIX = "@clients";
    private static final Pattern KEY = Pattern.compile("miot_sk_([A-Za-z0-9]{12})_[A-Za-z0-9]{40}");

    private final JwtConsumer consumer;
    private final ApiKeyExchange exchange;
    private final String scope;

    @Inject
    EdgeAuthenticator(
            @ConfigProperty(name = "miot.auth.hs256-secret", defaultValue = NOT_CONFIGURED) String secret,
            @ConfigProperty(name = "miot.auth.hs256-issuer", defaultValue = NOT_CONFIGURED) String issuer,
            @ConfigProperty(name = "miot.auth.hs256-audience", defaultValue = NOT_CONFIGURED) String audience,
            @ConfigProperty(name = "miot.edge.auth.scope", defaultValue = "asset:track:write") String scope,
            @ConfigProperty(name = "miot.edge.iam-base-url") Optional<String> iamBaseUrl,
            @ConfigProperty(name = "miot.edge.iam-timeout", defaultValue = "5s") Duration iamTimeout) {
        this(consumer(secret, issuer, audience), new ApiKeyExchange(iamBaseUrl, iamTimeout, Clock.systemUTC()),
                scope);
    }

    EdgeAuthenticator(JwtConsumer consumer, ApiKeyExchange exchange, String scope) {
        this.consumer = consumer;
        this.exchange = exchange;
        this.scope = scope;
    }

    static JwtConsumer consumer(String secret, String issuer, String audience) {
        if (NOT_CONFIGURED.equals(secret) || secret.isBlank()) {
            return null;
        }
        JwtConsumerBuilder builder = new JwtConsumerBuilder()
                .setVerificationKey(new HmacKey(secret.getBytes(StandardCharsets.UTF_8)))
                .setJwsAlgorithmConstraints(AlgorithmConstraints.ConstraintType.PERMIT,
                        AlgorithmIdentifiers.HMAC_SHA256)
                .setRequireExpirationTime()
                .setAllowedClockSkewInSeconds(30);
        if (!NOT_CONFIGURED.equals(issuer)) {
            builder.setExpectedIssuer(issuer);
        }
        if (NOT_CONFIGURED.equals(audience)) {
            builder.setSkipDefaultAudienceValidation();
        } else {
            builder.setExpectedAudience(audience);
        }
        return builder.build();
    }

    /** Whether tokens can be verified: the HS256 secret is set. */
    public boolean configured() {
        return consumer != null;
    }

    /** The API key id in the header, or null. Also for logging a refused request. */
    public static String keyId(String authorization) {
        String token = bearer(authorization);
        Matcher m = KEY.matcher(token == null ? "" : token);
        return m.matches() ? m.group(1) : null;
    }

    /** Completes with the caller, or fails with {@link EdgeAuthException}. */
    public Uni<EdgeCaller> authenticate(String authorization) {
        String token = bearer(authorization);
        if (token == null || token.isEmpty()) {
            return Uni.createFrom().failure(
                    EdgeAuthException.unauthorized("auth.missing", "Send Authorization: Bearer <token or API key>"));
        }
        if (!token.startsWith("miot_sk_")) {
            return Uni.createFrom().item(() -> verify(token, null));
        }
        String keyId = keyId(authorization);
        if (keyId == null) {
            return Uni.createFrom().failure(
                    EdgeAuthException.unauthorized("auth.api_key_malformed", "The API key is malformed"));
        }
        Uni<String> exchanged = Uni.createFrom().completionStage(() -> exchange.token(token));
        // The exchange completes on a JDK HttpClient thread, whose class loader cannot see the application's classes.
        Context context = Vertx.currentContext();
        if (context != null) {
            exchanged = exchanged.emitOn(task -> context.runOnContext(ignored -> task.run()));
        }
        return exchanged
                .onFailure(CompletionException.class).transform(Throwable::getCause)
                .map(t -> verify(t, keyId));
    }

    EdgeCaller verify(String token, String keyId) {
        if (consumer == null) {
            throw EdgeAuthException.unauthorized("auth.not_configured", "Token verification is not configured");
        }
        JwtClaims claims;
        String subject;
        try {
            claims = consumer.processToClaims(token);
            subject = claims.getSubject();
        } catch (Exception e) {
            throw EdgeAuthException.unauthorized("auth.invalid_token", "The token is invalid or expired");
        }
        if (subject == null || subject.isBlank()) {
            throw EdgeAuthException.unauthorized("auth.invalid_token", "The token has no subject");
        }
        Object scopes = claims.getClaimValue("scope");
        if (!(scopes instanceof String s) || Arrays.stream(s.split("\\s+")).noneMatch(scope::equals)) {
            throw EdgeAuthException.forbidden("The token needs the " + scope + " scope");
        }
        String clientId = subject.endsWith(M2M_SUFFIX)
                ? subject.substring(0, subject.length() - M2M_SUFFIX.length())
                : subject;
        return new EdgeCaller(clientId, keyId);
    }

    private static String bearer(String authorization) {
        if (authorization == null || !authorization.regionMatches(true, 0, BEARER, 0, BEARER.length())) {
            return null;
        }
        return authorization.substring(BEARER.length()).trim();
    }
}
