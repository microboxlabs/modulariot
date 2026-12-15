package com.microboxlabs.miot.integrations.alerce;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.fasterxml.jackson.databind.node.TextNode;
import com.microboxlabs.miot.integrations.auth.AuthResolutionException;
import com.microboxlabs.miot.integrations.auth.CredentialAuthRegistry;
import com.microboxlabs.miot.integrations.auth.ResolvedAuth;
import com.microboxlabs.miot.integrations.jobs.JobHttpTrace;
import com.microboxlabs.miot.integrations.net.OutboundUrlGuard;
import com.microboxlabs.miot.integrations.service.ResolvedConnection;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.eclipse.microprofile.config.inject.ConfigProperty;

/**
 * Calls the Alerce TMS adapter: login, trip arrival (4.7) and Diana Pocket {@code enviaOrden} (5.11), plus the
 * coordinator's {@code fn_status_alerce} over PostgREST. Every call is recorded in the job's HTTP trace with
 * credentials, tokens and the seed masked. Every failure throws {@link AlerceCallException}.
 */
@ApplicationScoped
public class AlerceTmsClient {

    static final String ARRIVAL_ALREADY_DONE = "PARADA LLEGADA EFECTUADA";
    private static final DateTimeFormatter ARRIVAL_FORMAT = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm");
    private static final DateTimeFormatter ORDER_FORMAT = DateTimeFormatter.ofPattern("dd-MM-yyyy HH:mm:ss");
    private static final String AUTH_TOKEN = "auth_token";
    private static final String SERVICE_KEY = "service_key";
    private static final String ORDER_TOKEN = "token";
    private static final String JSON_TYPE = "application/json";
    private static final Set<String> SECRET_KEYS = Set.of(ORDER_TOKEN, AUTH_TOKEN, SERVICE_KEY, "authorization",
            "password", "seed", "orderseed", "orderpassword", "access_token", "refresh_token");
    private static final String REDACTED = "<redacted>";
    private static final int MAX_DETAIL_CHARS = 500;

    /** One HTTP POST. A seam for tests; the default checks the URL is public before sending. */
    interface Transport {
        Reply post(URI url, Map<String, String> headers, String body) throws IOException, InterruptedException;
    }

    record Reply(int status, String body) {
    }

    private record Exchange(int status, String body, String redactedBody) {
    }

    record LoginTokens(String authToken, String serviceKey) {
        @Override
        public String toString() {
            return "LoginTokens[<redacted>]";
        }
    }

    public record ServiceStatus(boolean arrived, boolean liquidated) {
    }

    public enum ArrivalResult { ACCEPTED, ALREADY_REGISTERED }

    private final Transport transport;
    private final CredentialAuthRegistry authRegistry;
    private final ObjectMapper mapper = new ObjectMapper().enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS);

    @Inject
    public AlerceTmsClient(
            CredentialAuthRegistry authRegistry,
            @ConfigProperty(name = "miot.integrations.alerce-tms.timeout-seconds", defaultValue = "20")
                    int timeoutSeconds) {
        this(jdkTransport(HttpClient.newHttpClient(), java.time.Duration.ofSeconds(timeoutSeconds)), authRegistry);
    }

    AlerceTmsClient(Transport transport, CredentialAuthRegistry authRegistry) {
        this.transport = transport;
        this.authRegistry = authRegistry;
    }

    private static Transport jdkTransport(HttpClient client, java.time.Duration timeout) {
        return (url, headers, body) -> {
            OutboundUrlGuard.requirePublicHttpUrl(url, "Connection URL " + url.getHost());
            HttpRequest.Builder request = HttpRequest.newBuilder(url).timeout(timeout)
                    .POST(HttpRequest.BodyPublishers.ofString(body, StandardCharsets.UTF_8));
            headers.forEach(request::header);
            HttpResponse<String> response = client.send(request.build(), HttpResponse.BodyHandlers.ofString());
            return new Reply(response.statusCode(), response.body());
        };
    }

    /** Reads {@code fn_status_alerce} for the service. Null flags count as 0. */
    public ServiceStatus status(ResolvedConnection postgrest, String statusPath, String serviceCode,
                                boolean checkArrival) {
        Map<String, String> headers = new LinkedHashMap<>();
        Map<String, String> queryParams = Map.of();
        if (postgrest.hasAuth()) {
            try {
                ResolvedAuth auth = authRegistry.resolve(postgrest.authContext());
                headers.putAll(auth.headers());
                queryParams = auth.queryParams() == null ? Map.of() : auth.queryParams();
            } catch (AuthResolutionException e) {
                throw new AlerceCallException("Could not authenticate the fn_status_alerce connection");
            }
        }
        URI base = join(postgrest.baseUrl(), statusPath);
        Map<String, Object> body = Map.of("parametro", serviceCode);
        Exchange reply = post(withQuery(base, queryParams), headers, body, List.copyOf(queryParams.values()), false);
        requireSuccessStatus("fn_status_alerce", reply);
        JsonNode node = parse("fn_status_alerce", reply);
        if (node.isArray() && node.size() == 1) {
            node = node.get(0);
        }
        if (!node.isObject()) {
            throw new AlerceCallException("fn_status_alerce returned no object: " + detail(reply.redactedBody()));
        }
        boolean liquidated = flag(node, "liquidated_alerce");
        return new ServiceStatus(checkArrival && !liquidated && flag(node, "arrival_alerce"), liquidated);
    }

    LoginTokens login(AlerceTmsSettings settings) {
        Map<String, Object> body = Map.of("organizacion", settings.tmsOrganization());
        Exchange reply = post(join(settings.baseUrl(), settings.loginPath()),
                basicAuth(settings.tmsUsername(), settings.tmsPassword()), body, List.of(), true);
        requireSuccessStatus("Alerce login", reply);
        JsonNode node = parse("Alerce login", reply);
        String authToken = text(node, AUTH_TOKEN);
        String serviceKey = text(node, SERVICE_KEY);
        JsonNode involved = node.path("involvedObject");
        if (authToken == null) {
            authToken = text(involved, AUTH_TOKEN);
        }
        if (serviceKey == null) {
            serviceKey = text(involved, SERVICE_KEY);
        }
        if (authToken == null || serviceKey == null) {
            throw new AlerceCallException("Alerce login returned no auth_token/service_key");
        }
        return new LoginTokens(authToken, serviceKey);
    }

    /** Logs in and posts the arrival (4.7) of the service. */
    public ArrivalResult notifyArrival(AlerceTmsSettings settings, String serviceCode, String delegateCode,
                                       OffsetDateTime arrivalAt, String comment) {
        LoginTokens tokens = login(settings);
        Map<String, Object> body = arrivalBody(serviceCode, delegateCode, arrivalAt, comment, settings.timeZone());
        Map<String, Object> sent = new LinkedHashMap<>(body);
        sent.put(SERVICE_KEY, tokens.serviceKey());
        sent.put(AUTH_TOKEN, tokens.authToken());
        Exchange reply = post(join(settings.baseUrl(), settings.arrivalPath()),
                basicAuth(settings.tmsUsername(), settings.tmsPassword()), sent,
                List.of(settings.tmsPassword(), tokens.serviceKey(), tokens.authToken()), false);
        requireSuccessStatus("Alerce arrival", reply);
        JsonNode node = parse("Alerce arrival", reply);
        if ("OK".equals(text(node, "code"))) {
            return ArrivalResult.ACCEPTED;
        }
        String answer = text(node.path("involvedObject"), "respuesta");
        if (answer != null && ARRIVAL_ALREADY_DONE.equalsIgnoreCase(answer.trim())) {
            return ArrivalResult.ALREADY_REGISTERED;
        }
        throw new AlerceCallException("Alerce rejected the arrival: " + detail(reply.redactedBody()));
    }

    /** Posts one {@code enviaOrden} for one expedition. Accepted only on 2xx with {@code resultados.correcto=true}. */
    public void sendOrder(AlerceTmsSettings settings, String truckLicensePlate, String serviceCode,
                          OffsetDateTime deliveredAt, String expeditionCode, String expeditionNumber) {
        Map<String, Object> body = orderBody(settings, truckLicensePlate, serviceCode, deliveredAt,
                expeditionCode, expeditionNumber);
        Exchange reply = post(join(settings.baseUrl(), settings.orderPath()),
                basicAuth(settings.orderUsername(), settings.orderPassword()), body,
                List.of(settings.orderPassword(), settings.orderSeed(), body.get(ORDER_TOKEN).toString()), false);
        requireSuccessStatus("Alerce enviaOrden", reply);
        JsonNode node = parse("Alerce enviaOrden", reply);
        JsonNode correct = node.path("resultados").path("correcto");
        if (!correct.isBoolean()) {
            throw new AlerceCallException("Alerce enviaOrden returned no acknowledgement: " + detail(reply.redactedBody()));
        }
        if (!correct.booleanValue()) {
            throw new AlerceCallException("Alerce rejected enviaOrden for expedition " + expeditionCode + ": "
                    + detail(reply.redactedBody()));
        }
    }

    static Map<String, Object> arrivalBody(String serviceCode, String delegateCode, OffsetDateTime arrivalAt,
                                           String comment, ZoneId zone) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("numero_servicio", serviceCode);
        body.put("delegacion", delegateCode);
        body.put("fecha_llegada", ARRIVAL_FORMAT.format(arrivalAt.atZoneSameInstant(zone)));
        body.put("numero_precinto", serviceCode);
        // Capitalized as the ECM's AlerceTripArrivalModel sends it.
        body.put("Observaciones", comment);
        return body;
    }

    static Map<String, Object> orderBody(AlerceTmsSettings settings, String truckLicensePlate, String serviceCode,
                                         OffsetDateTime deliveredAt, String expeditionCode,
                                         String expeditionNumber) {
        String at = ORDER_FORMAT.format(deliveredAt.atZoneSameInstant(settings.timeZone()));
        Map<String, Object> expedition = new LinkedHashMap<>();
        expedition.put("expedicion", expeditionCode);
        expedition.put("hoja", serviceCode);
        expedition.put("latitud", "");
        expedition.put("longitud", "");
        expedition.put("operacion", "E");
        expedition.put("fecha_inicio", at);
        expedition.put("fecha_fin", at);
        expedition.put("incidencia", "");
        expedition.put("incidencia_texto", "");
        expedition.put("temperatura", "");
        expedition.put("nombre_firmante", settings.signerName());
        expedition.put("doc_firmante", settings.signerDocument());
        expedition.put("num_documentos_entrega", "");
        expedition.put("envio", expeditionNumber);
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("organizacion", settings.orderOrganization());
        body.put("delegacion", settings.orderDelegation());
        body.put("repartidor", truckLicensePlate);
        body.put(ORDER_TOKEN, orderToken(settings.orderDelegation(), settings.orderOrganization(), truckLicensePlate,
                settings.orderSeed()));
        body.put("datos", Map.of("expedicion", expedition));
        return body;
    }

    /** MD5 hex of {@code <delegation>@<organization>#enviaOrden|<driver>|<seed>}. */
    static String orderToken(String delegation, String organization, String driver, String seed) {
        String plain = delegation + "@" + organization + "#enviaOrden|" + driver + "|" + seed;
        try {
            // Alerce defines the enviaOrden token as MD5; it protects nothing on our side.
            MessageDigest md5 = MessageDigest.getInstance("MD5"); // NOSONAR java:S4790
            byte[] digest = md5.digest(plain.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("MD5 is not available", e);
        }
    }

    private Exchange post(URI url, Map<String, String> headers, Map<String, Object> body,
                          List<String> secrets, boolean secretResponse) {
        List<String> sensitive = new ArrayList<>(secrets);
        Map<String, String> recorded = new LinkedHashMap<>();
        headers.forEach((name, value) -> {
            recorded.put(name, REDACTED);
            sensitive.add(value);
            if ("Authorization".equalsIgnoreCase(name) && value.contains(" ")) {
                sensitive.add(value.substring(value.indexOf(' ') + 1));
            }
        });
        Map<String, String> sent = new LinkedHashMap<>(headers);
        sent.put("Content-Type", JSON_TYPE);
        sent.put("Accept", JSON_TYPE);
        recorded.put("Content-Type", JSON_TYPE);
        recorded.put("Accept", JSON_TYPE);
        String recordedUrl = redactValues(traceUrl(url), sensitive);
        String requestBody = json(body);
        String recordedBody = redactBody(requestBody, sensitive);
        long started = System.nanoTime();
        try {
            Reply reply = transport.post(url, sent, requestBody);
            String responseBody = secretResponse ? REDACTED : redactBody(reply.body(), sensitive);
            JobHttpTrace.record("POST", recordedUrl, reply.status(), elapsedMs(started), recordedBody, responseBody,
                    null, recorded);
            return new Exchange(reply.status(), reply.body(), responseBody);
        } catch (IOException | IllegalArgumentException e) {
            String failure = e.getClass().getSimpleName();
            JobHttpTrace.record("POST", recordedUrl, null, elapsedMs(started), recordedBody, null, failure, recorded);
            throw new AlerceCallException("Call to " + recordedUrl + " failed: " + failure);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            JobHttpTrace.record("POST", recordedUrl, null, elapsedMs(started), recordedBody, null,
                    "Interrupted", recorded);
            throw new AlerceCallException("Call to " + recordedUrl + " was interrupted");
        }
    }

    private static String traceUrl(URI url) {
        if (url.getHost() == null) {
            return "[invalid connection URL]";
        }
        String port = url.getPort() < 0 ? "" : ":" + url.getPort();
        return url.getScheme() + "://" + url.getHost() + port + url.getRawPath();
    }

    private void requireSuccessStatus(String call, Exchange reply) {
        if (reply.status() < 200 || reply.status() >= 300) {
            throw new AlerceCallException(call + " returned HTTP " + reply.status() + ": " + detail(reply.redactedBody()));
        }
    }

    private JsonNode parse(String call, Exchange reply) {
        try {
            JsonNode node = reply.body() == null ? null : mapper.readTree(reply.body());
            if (node == null || node.isMissingNode()) {
                throw new AlerceCallException(call + " returned an empty body");
            }
            return node;
        } catch (JsonProcessingException e) {
            throw new AlerceCallException(call + " returned a body that is not JSON: " + detail(reply.redactedBody()));
        }
    }

    private static boolean flag(JsonNode node, String field) {
        JsonNode value = node.path(field);
        if (value.isNull()) {
            return false;
        }
        if (value.isBoolean()) {
            return value.booleanValue();
        }
        return switch (value.asText().trim()) {
            case "0" -> false;
            case "1" -> true;
            default -> throw new AlerceCallException("fn_status_alerce returned an invalid " + field);
        };
    }

    private static String text(JsonNode node, String field) {
        JsonNode value = node.path(field);
        if (value.isMissingNode() || value.isNull()) {
            return null;
        }
        String text = value.asText();
        return text.isBlank() ? null : text;
    }

    private static Map<String, String> basicAuth(String username, String password) {
        String encoded = Base64.getEncoder()
                .encodeToString((username + ":" + password).getBytes(StandardCharsets.UTF_8));
        return Map.of("Authorization", "Basic " + encoded);
    }

    private String redactBody(String body, List<String> secrets) {
        if (body == null || body.isBlank()) {
            return body;
        }
        try {
            JsonNode node = mapper.readTree(body);
            return mapper.writeValueAsString(redactNode(node, secrets));
        } catch (JsonProcessingException e) {
            return redactValues(body, secrets);
        }
    }

    private static JsonNode redactNode(JsonNode node, List<String> secrets) {
        if (node instanceof ObjectNode object) {
            object.properties().forEach(field -> {
                String name = field.getKey().toLowerCase(Locale.ROOT);
                field.setValue(SECRET_KEYS.contains(name) ? TextNode.valueOf(REDACTED)
                        : redactNode(field.getValue(), secrets));
            });
        } else if (node instanceof ArrayNode array) {
            for (int i = 0; i < array.size(); i++) {
                array.set(i, redactNode(array.get(i), secrets));
            }
        } else if (node != null && node.isTextual()) {
            return TextNode.valueOf(redactValues(node.asText(), secrets));
        }
        return node;
    }

    private static String redactValues(String text, List<String> secrets) {
        for (String secret : secrets) {
            if (!secret.isBlank()) {
                text = text.replace(secret, REDACTED)
                        .replace(URLEncoder.encode(secret, StandardCharsets.UTF_8), REDACTED);
            }
        }
        return text;
    }

    private String json(Object body) {
        try {
            return mapper.writeValueAsString(body);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Request body could not be serialized", e);
        }
    }

    static URI join(URI base, String path) {
        if (base == null) {
            throw new AlerceCallException("The connection has no base URL");
        }
        String root = base.toString();
        while (root.endsWith("/")) {
            root = root.substring(0, root.length() - 1);
        }
        String suffix = path == null ? "" : path.trim();
        if (!suffix.isEmpty() && !suffix.startsWith("/")) {
            suffix = "/" + suffix;
        }
        try {
            return URI.create(root + suffix);
        } catch (IllegalArgumentException e) {
            throw new AlerceCallException("The connection URL is invalid");
        }
    }

    static URI withQuery(URI url, Map<String, String> params) {
        if (params.isEmpty()) {
            return url;
        }
        StringBuilder query = new StringBuilder(url.toString()).append(url.getRawQuery() == null ? '?' : '&');
        params.forEach((name, value) -> {
            if (query.charAt(query.length() - 1) != '?' && query.charAt(query.length() - 1) != '&') {
                query.append('&');
            }
            query.append(URLEncoder.encode(name, StandardCharsets.UTF_8)).append('=')
                    .append(URLEncoder.encode(value, StandardCharsets.UTF_8));
        });
        return URI.create(query.toString());
    }

    private static String detail(String body) {
        if (body == null) {
            return "(no body)";
        }
        return body.length() <= MAX_DETAIL_CHARS ? body : body.substring(0, MAX_DETAIL_CHARS) + "…";
    }

    private static long elapsedMs(long startedNanos) {
        return (System.nanoTime() - startedNanos) / 1_000_000;
    }
}
