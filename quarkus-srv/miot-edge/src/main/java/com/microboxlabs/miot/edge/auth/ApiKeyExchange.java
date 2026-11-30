package com.microboxlabs.miot.edge.auth;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.ConcurrentHashMap;
import org.jboss.logging.Logger;

/**
 * Trades a MIOT API key for an access token at the modulith's {@code /api/v1/iam/token}. A token is reused until a
 * minute before it expires. A refused key is remembered for 30 seconds. Keys are cached by their SHA-256.
 *
 * <p>When the exchange endpoint fails, a cached token that has not expired yet is still used. Without one the
 * request fails with 503.
 */
public class ApiKeyExchange {

    public static final String TOKEN_PATH = "/api/v1/iam/token";
    static final Duration EARLY = Duration.ofSeconds(60);
    static final Duration REFUSED = Duration.ofSeconds(30);
    static final int MAX_ENTRIES = 10_000;
    private static final Set<Integer> KEY_REFUSED = Set.of(401, 403, 404, 409);
    private static final Logger LOG = Logger.getLogger(ApiKeyExchange.class);

    private record Entry(String token, Instant expiresAt) {
    }

    private final Optional<URI> endpoint;
    private final HttpClient http;
    private final Duration timeout;
    private final Clock clock;
    private final ObjectMapper mapper = new ObjectMapper();
    private final Map<String, Entry> tokens = new ConcurrentHashMap<>();
    private final Map<String, Instant> refusals = new ConcurrentHashMap<>();
    private final Map<String, CompletableFuture<String>> inFlight = new ConcurrentHashMap<>();

    /** @param baseUrl the modulith base URL, such as {@code http://miot-modulith:8180}; blank refuses every key */
    public ApiKeyExchange(Optional<String> baseUrl, Duration timeout, Clock clock) {
        this.endpoint = baseUrl.map(String::trim).filter(u -> !u.isEmpty())
                .map(u -> URI.create(u.replaceAll("/+$", "") + TOKEN_PATH));
        this.timeout = timeout;
        this.clock = clock;
        this.http = HttpClient.newBuilder().connectTimeout(timeout).build();
    }

    public boolean enabled() {
        return endpoint.isPresent();
    }

    /** Completes with the token, or fails with {@link EdgeAuthException} (401 refused, 503 exchange down). */
    public CompletableFuture<String> token(String apiKey) {
        if (endpoint.isEmpty()) {
            return CompletableFuture.failedFuture(
                    EdgeAuthException.unauthorized("auth.api_key_not_accepted", "API keys are not accepted here"));
        }
        String id = sha256(apiKey);
        Instant now = clock.instant();
        Entry entry = tokens.get(id);
        if (entry != null && entry.expiresAt().minus(EARLY).isAfter(now)) {
            return CompletableFuture.completedFuture(entry.token());
        }
        Instant refusedUntil = refusals.get(id);
        if (refusedUntil != null && refusedUntil.isAfter(now)) {
            return CompletableFuture.failedFuture(refused());
        }
        CompletableFuture<String> created = new CompletableFuture<>();
        CompletableFuture<String> running = inFlight.putIfAbsent(id, created);
        if (running != null) {
            return running;
        }
        exchange(id, apiKey).whenComplete((token, error) -> {
            inFlight.remove(id, created);
            if (error != null) {
                created.completeExceptionally(error);
            } else {
                created.complete(token);
            }
        });
        return created;
    }

    CompletableFuture<String> exchange(String id, String apiKey) {
        HttpRequest request = HttpRequest.newBuilder(endpoint.orElseThrow())
                .timeout(timeout)
                .header("Authorization", "Bearer " + apiKey)
                .header("Accept", "application/json")
                .POST(HttpRequest.BodyPublishers.noBody())
                .build();
        return http.sendAsync(request, HttpResponse.BodyHandlers.ofString())
                .handle((response, error) -> {
                    if (error == null && response.statusCode() == 200) {
                        return accept(id, response.body());
                    }
                    if (error == null && KEY_REFUSED.contains(response.statusCode())) {
                        put(refusals, id, clock.instant().plus(REFUSED), false);
                        throw new CompletionException(refused());
                    }
                    String cause = error != null ? error.toString() : "HTTP " + response.statusCode();
                    return stale(id, cause);
                });
    }

    private String accept(String id, String body) {
        try {
            JsonNode json = mapper.readTree(body);
            String token = json.path("access_token").asText("");
            if (token.isBlank()) {
                throw new IllegalStateException("no access_token");
            }
            Instant expiresAt = clock.instant().plusSeconds(json.path("expires_in").asLong(0));
            put(tokens, id, new Entry(token, expiresAt), true);
            refusals.remove(id);
            return token;
        } catch (Exception e) {
            return stale(id, "unreadable token response: " + e.getMessage());
        }
    }

    private String stale(String id, String cause) {
        Entry entry = tokens.get(id);
        if (entry != null && entry.expiresAt().isAfter(clock.instant())) {
            LOG.warnf("API key exchange failed (%s); using the cached token until %s", cause, entry.expiresAt());
            return entry.token();
        }
        LOG.errorf("API key exchange failed and no token is cached: %s", cause);
        throw new CompletionException(EdgeAuthException.unavailable("The API key exchange is unavailable"));
    }

    private static EdgeAuthException refused() {
        return EdgeAuthException.unauthorized("auth.api_key_refused", "The API key was refused");
    }

    /** Drops expired entries when the map is full; then clears it ({@code evictAll}) or skips the new entry. */
    private <T> void put(Map<String, T> map, String id, T value, boolean evictAll) {
        if (map.size() >= MAX_ENTRIES) {
            Instant now = clock.instant();
            map.values().removeIf(v -> !(v instanceof Entry e ? e.expiresAt() : (Instant) v).isAfter(now));
            if (map.size() >= MAX_ENTRIES) {
                if (!evictAll) {
                    return;
                }
                map.clear();
            }
        }
        map.put(id, value);
    }

    static String sha256(String value) {
        try {
            return HexFormat.of().formatHex(
                    MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
