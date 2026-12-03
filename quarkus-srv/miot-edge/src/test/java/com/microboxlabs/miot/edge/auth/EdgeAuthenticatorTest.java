package com.microboxlabs.miot.edge.auth;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.sun.net.httpserver.HttpServer;
import io.vertx.core.Vertx;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.jose4j.jws.AlgorithmIdentifiers;
import org.jose4j.jws.JsonWebSignature;
import org.jose4j.jwt.JwtClaims;
import org.jose4j.keys.HmacKey;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

class EdgeAuthenticatorTest {

    static final String SECRET = "test-secret-with-at-least-thirty-two-bytes";
    static final String ISSUER = "https://auth.example/";
    static final String AUDIENCE = "https://ingest.example/v1";
    static final String KEY = "miot_sk_AbCdEf123456_" + "a".repeat(40);

    private HttpServer server;
    private final AtomicInteger status = new AtomicInteger(200);
    private final AtomicReference<String> body = new AtomicReference<>();
    private final AtomicInteger calls = new AtomicInteger();

    @AfterEach
    void stop() {
        if (server != null) {
            server.stop(0);
        }
    }

    @Test
    void anM2mTokenGivesItsClientWithoutTheClientsSuffix() {
        EdgeCaller caller = authenticator(Optional.empty())
                .authenticate("Bearer " + token("abc123@clients", "asset:track:write other", 300))
                .await().indefinitely();
        assertEquals("abc123", caller.clientId());
        assertNull(caller.keyId());
    }

    @Test
    void aTokenWithoutTheScopeIsForbidden() {
        assertEquals(403, refusal(authenticator(Optional.empty()), "Bearer " + token("abc@clients", "read", 300)));
    }

    @Test
    void anExpiredOrForeignTokenIsUnauthorized() {
        EdgeAuthenticator auth = authenticator(Optional.empty());
        assertEquals(401, refusal(auth, "Bearer " + token("abc@clients", "asset:track:write", -120)));
        assertEquals(401, refusal(auth, null));
        assertEquals(401, refusal(auth, "Basic abc"));
        String other = sign(claims("abc@clients", "asset:track:write", 300), "another-secret-with-thirty-two-bytes!!");
        assertEquals(401, refusal(auth, "Bearer " + other));
    }

    @Test
    void anApiKeyIsExchangedOnceAndItsTokenReused() throws IOException {
        start();
        body.set("{\"access_token\":\"" + token("org-app@clients", "asset:track:write", 3600)
                + "\",\"token_type\":\"Bearer\",\"expires_in\":3600}");
        EdgeAuthenticator auth = authenticator(Optional.of(baseUrl()));
        EdgeCaller first = auth.authenticate("Bearer " + KEY).await().indefinitely();
        EdgeCaller second = auth.authenticate("Bearer " + KEY).await().indefinitely();
        assertEquals("org-app", first.clientId());
        assertEquals("AbCdEf123456", first.keyId());
        assertEquals(first, second);
        assertEquals(1, calls.get());
    }

    @Test
    void aRefusedKeyIsUnauthorizedAndRemembered() throws IOException {
        start();
        status.set(401);
        EdgeAuthenticator auth = authenticator(Optional.of(baseUrl()));
        assertEquals(401, refusal(auth, "Bearer " + KEY));
        assertEquals(401, refusal(auth, "Bearer " + KEY));
        assertEquals(1, calls.get());
    }

    @Test
    void exchangeDownWithNothingCachedIs503() {
        EdgeAuthenticator auth = authenticator(Optional.of("http://127.0.0.1:1"));
        EdgeAuthException e = assertThrows(EdgeAuthException.class,
                () -> auth.authenticate("Bearer " + KEY).await().indefinitely());
        assertEquals(503, e.status());
        assertEquals("auth.exchange_unavailable", e.reason());
    }

    @Test
    void exchangeErrorWithNothingCachedIs503() throws IOException {
        start();
        status.set(500);
        assertEquals(503, refusal(authenticator(Optional.of(baseUrl())), "Bearer " + KEY));
    }

    @Test
    void exchangeDownUsesACachedTokenUntilItExpires() throws IOException {
        start();
        body.set("{\"access_token\":\"" + token("org-app@clients", "asset:track:write", 3600)
                + "\",\"expires_in\":30}");
        AtomicReference<Instant> now = new AtomicReference<>(Instant.now());
        Clock clock = new Clock() {
            @Override
            public ZoneOffset getZone() {
                return ZoneOffset.UTC;
            }

            @Override
            public Clock withZone(java.time.ZoneId zone) {
                return this;
            }

            @Override
            public Instant instant() {
                return now.get();
            }
        };
        EdgeAuthenticator auth = new EdgeAuthenticator(EdgeAuthenticator.consumer(SECRET, ISSUER, AUDIENCE),
                new ApiKeyExchange(Optional.of(baseUrl()), Duration.ofSeconds(2), clock), "asset:track:write");
        auth.authenticate("Bearer " + KEY).await().indefinitely();
        status.set(503);
        // Within the last minute of the token: refreshed, the exchange fails, the cached token is used.
        assertEquals("org-app", auth.authenticate("Bearer " + KEY).await().indefinitely().clientId());
        assertEquals(2, calls.get());
        now.set(now.get().plusSeconds(31));
        assertEquals(503, refusal(auth, "Bearer " + KEY));
    }

    @Test
    void anExchangeThatCompletesAtOnceIsNotReusedByTheNextRequest() {
        AtomicInteger exchanges = new AtomicInteger();
        ApiKeyExchange exchange = new ApiKeyExchange(Optional.of("http://127.0.0.1:1"), Duration.ofSeconds(1),
                Clock.systemUTC()) {
            @Override
            CompletableFuture<String> exchange(String id, String apiKey) {
                return exchanges.incrementAndGet() == 1
                        ? CompletableFuture.failedFuture(EdgeAuthException.unavailable("down"))
                        : CompletableFuture.completedFuture("token");
            }
        };
        assertThrows(Exception.class, () -> exchange.token(KEY).join());
        assertEquals("token", exchange.token(KEY).join());
        assertEquals(2, exchanges.get());
    }

    @Test
    void anExchangedKeyIsVerifiedOnTheCallersVertxContext() throws Exception {
        ApiKeyExchange exchange = new ApiKeyExchange(Optional.of("http://127.0.0.1:1"), Duration.ofSeconds(1),
                Clock.systemUTC()) {
            @Override
            CompletableFuture<String> exchange(String id, String apiKey) {
                return CompletableFuture.supplyAsync(() -> EdgeAuthenticatorTest.token("org-app@clients", "asset:track:write", 300),
                        CompletableFuture.delayedExecutor(50, TimeUnit.MILLISECONDS));
            }
        };
        EdgeAuthenticator auth = new EdgeAuthenticator(EdgeAuthenticator.consumer(SECRET, ISSUER, AUDIENCE),
                exchange, "asset:track:write");
        Vertx vertx = Vertx.vertx();
        try {
            CompletableFuture<String[]> threads = new CompletableFuture<>();
            vertx.getOrCreateContext().runOnContext(ignored -> {
                String caller = Thread.currentThread().getName();
                auth.authenticate("Bearer " + KEY).subscribe().with(
                        c -> threads.complete(new String[] {caller, Thread.currentThread().getName()}),
                        threads::completeExceptionally);
            });
            String[] names = threads.get(5, TimeUnit.SECONDS);
            assertEquals(names[0], names[1]);
        } finally {
            vertx.close().toCompletionStage().toCompletableFuture().get(5, TimeUnit.SECONDS);
        }
    }

    @Test
    void apiKeysWithoutAnExchangeUrlAreRefused() {
        assertEquals(401, refusal(authenticator(Optional.empty()), "Bearer " + KEY));
        assertEquals(401, refusal(authenticator(Optional.empty()), "Bearer miot_sk_short"));
    }

    @Test
    void withoutASecretNothingIsVerified() {
        EdgeAuthenticator auth = new EdgeAuthenticator(null,
                new ApiKeyExchange(Optional.empty(), Duration.ofSeconds(1), Clock.systemUTC()), "asset:track:write");
        assertEquals(401, refusal(auth, "Bearer " + token("abc@clients", "asset:track:write", 300)));
    }

    private static int refusal(EdgeAuthenticator auth, String header) {
        return assertThrows(EdgeAuthException.class, () -> auth.authenticate(header).await().indefinitely()).status();
    }

    private static EdgeAuthenticator authenticator(Optional<String> iam) {
        return new EdgeAuthenticator(EdgeAuthenticator.consumer(SECRET, ISSUER, AUDIENCE),
                new ApiKeyExchange(iam, Duration.ofSeconds(2), Clock.systemUTC()), "asset:track:write");
    }

    private void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext(ApiKeyExchange.TOKEN_PATH, exchange -> {
            calls.incrementAndGet();
            String auth = exchange.getRequestHeaders().getFirst("Authorization");
            byte[] out = ("Bearer " + KEY).equals(auth) && body.get() != null
                    ? body.get().getBytes(StandardCharsets.UTF_8)
                    : new byte[0];
            exchange.sendResponseHeaders(status.get(), out.length == 0 ? -1 : out.length);
            if (out.length > 0) {
                exchange.getResponseBody().write(out);
            }
            exchange.close();
        });
        server.start();
    }

    private String baseUrl() {
        return "http://127.0.0.1:" + server.getAddress().getPort() + "/";
    }

    static String token(String subject, String scope, long expiresInSeconds) {
        return sign(claims(subject, scope, expiresInSeconds), SECRET);
    }

    private static JwtClaims claims(String subject, String scope, long expiresInSeconds) {
        JwtClaims claims = new JwtClaims();
        claims.setIssuer(ISSUER);
        claims.setAudience(List.of(AUDIENCE));
        claims.setSubject(subject);
        claims.setClaim("scope", scope);
        claims.setIssuedAtToNow();
        claims.setExpirationTimeMinutesInTheFuture(expiresInSeconds / 60f);
        return claims;
    }

    private static String sign(JwtClaims claims, String secret) {
        try {
            JsonWebSignature jws = new JsonWebSignature();
            jws.setPayload(claims.toJson());
            jws.setAlgorithmHeaderValue(AlgorithmIdentifiers.HMAC_SHA256);
            jws.setKey(new HmacKey(secret.getBytes(StandardCharsets.UTF_8)));
            return jws.getCompactSerialization();
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }
}
