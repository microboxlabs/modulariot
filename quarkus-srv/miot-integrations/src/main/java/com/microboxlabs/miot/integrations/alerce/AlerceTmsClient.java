package com.microboxlabs.miot.integrations.alerce;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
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
import java.util.Base64;
import java.util.HexFormat;
import java.util.LinkedHashMap;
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
    private static final String JSON_TYPE = "application/json";
    private static final Set<String> SECRET_KEYS = Set.of("token", AUTH_TOKEN, SERVICE_KEY, "password", "seed");
    private static final String REDACTED = "<redacted>";
    private static final int MAX_DETAIL_CHARS = 500;

    /** One HTTP POST. A seam for tests; the default checks the URL is public before sending. */
    interface Transport {
        Reply post(URI url, Map<String, String> headers, String body) throws IOException, InterruptedException;
    }

    record Reply(int status, String body) {
    }

    record LoginTokens(String authToken, String serviceKey) {
        @Override
        public String toString() {
            return "LoginTokens[<redacted>]";
        }
    }

    public record ServiceStatus(boolean arrived, boolean delivered, boolean liquidated) {
    }

    public enum ArrivalResult { ACCEPTED, ALREADY_REGISTERED }

    private final Transport transport;
    private final CredentialAuthRegistry authRegistry;
    private final ObjectMapper mapper = new ObjectMapper();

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
    public ServiceStatus status(ResolvedConnection postgrest, String statusPath, String serviceCode) {
        Map<String, String> headers = new LinkedHashMap<>();
        Map<String, String> recorded = new LinkedHashMap<>();
        Map<String, String> queryParams = Map.of();
        if (postgrest.hasAuth()) {
            try {
                ResolvedAuth auth = authRegistry.resolve(postgrest.authContext());
                auth.headers().forEach((name, value) -> {
                    headers.put(name, value);
                    recorded.put(name, REDACTED);
                });
                queryParams = auth.queryParams() == null ? Map.of() : auth.queryParams();
            } catch (AuthResolutionException e) {
                throw new AlerceCallException("Could not authenticate the fn_status_alerce connection: "
                        + e.getMessage(), e);
            }
        }
        URI base = join(postgrest.baseUrl(), statusPath);
        Map<String, String> recordedParams = new LinkedHashMap<>(queryParams);
        recordedParams.replaceAll((name, value) -> REDACTED);
        Map<String, Object> body = Map.of("parametro", serviceCode);
        Reply reply = post(withQuery(base, queryParams), withQuery(base, recordedParams).toString(), headers,
                recorded, json(body), json(body), false);
        requireSuccessStatus("fn_status_alerce", reply);
        JsonNode node = parse("fn_status_alerce", reply.body());
        if (node.isArray()) {
            node = node.size() == 0 ? mapper.createObjectNode() : node.get(0);
        }
        if (!node.isObject()) {
            throw new AlerceCallException("fn_status_alerce returned no object: " + safeDetail(reply.body()));
        }
        return new ServiceStatus(flag(node, "arrival_alerce"), flag(node, "delivered_alerce"),
                flag(node, "liquidated_alerce"));
    }

    LoginTokens login(AlerceTmsSettings settings) {
        Map<String, Object> body = Map.of("organizacion", settings.tmsOrganization());
        Reply reply = post(join(settings.baseUrl(), settings.loginPath()),
                basicAuth(settings.tmsUsername(), settings.tmsPassword()), recordedBasicAuth(),
                json(body), json(body), true);
        requireSuccessStatus("Alerce login", reply);
        JsonNode node = parse("Alerce login", reply.body());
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
            throw new AlerceCallException("Alerce login returned no auth_token/service_key: "
                    + detail(redactJson(reply.body(), true)));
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
        Reply reply = post(join(settings.baseUrl(), settings.arrivalPath()),
                basicAuth(settings.tmsUsername(), settings.tmsPassword()), recordedBasicAuth(),
                json(sent), json(redact(sent)), false);
        requireSuccessStatus("Alerce arrival", reply);
        JsonNode node = parse("Alerce arrival", reply.body());
        if ("OK".equals(text(node, "code"))) {
            return ArrivalResult.ACCEPTED;
        }
        String answer = text(node.path("involvedObject"), "respuesta");
        if (answer != null && ARRIVAL_ALREADY_DONE.equalsIgnoreCase(answer.trim())) {
            return ArrivalResult.ALREADY_REGISTERED;
        }
        throw new AlerceCallException("Alerce rejected the arrival: " + safeDetail(reply.body()));
    }

    /** Posts one {@code enviaOrden} for one expedition. Accepted only on 2xx with {@code resultados.correcto=true}. */
    public void sendOrder(AlerceTmsSettings settings, String truckLicensePlate, String serviceCode,
                          OffsetDateTime deliveredAt, String expeditionCode, String expeditionNumber) {
        Map<String, Object> body = orderBody(settings, truckLicensePlate, serviceCode, deliveredAt,
                expeditionCode, expeditionNumber);
        Reply reply = post(join(settings.baseUrl(), settings.orderPath()),
                basicAuth(settings.orderUsername(), settings.orderPassword()), recordedBasicAuth(),
                json(body), json(redact(body)), false);
        requireSuccessStatus("Alerce enviaOrden", reply);
        JsonNode node = parse("Alerce enviaOrden", reply.body());
        JsonNode correct = node.path("resultados").path("correcto");
        if (!correct.isBoolean()) {
            throw new AlerceCallException("Alerce enviaOrden returned no acknowledgement: " + safeDetail(reply.body()));
        }
        if (!correct.booleanValue()) {
            throw new AlerceCallException("Alerce rejected enviaOrden for expedition " + expeditionCode + ": "
                    + safeDetail(reply.body()));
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
        body.put("token", orderToken(settings.orderDelegation(), settings.orderOrganization(), truckLicensePlate,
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

    private Reply post(URI url, Map<String, String> headers, Map<String, String> recordedHeaders, String body,
                       String recordedBody, boolean secretResponse) {
        return post(url, url.toString(), headers, recordedHeaders, body, recordedBody, secretResponse);
    }

    private Reply post(URI url, String recordedUrl, Map<String, String> headers,
                       Map<String, String> recordedHeaders, String body, String recordedBody,
                       boolean secretResponse) {
        Map<String, String> sent = new LinkedHashMap<>(headers);
        sent.put("Content-Type", JSON_TYPE);
        sent.put("Accept", JSON_TYPE);
        Map<String, String> recorded = new LinkedHashMap<>(recordedHeaders);
        recorded.put("Content-Type", JSON_TYPE);
        recorded.put("Accept", JSON_TYPE);
        long started = System.nanoTime();
        try {
            Reply reply = transport.post(url, sent, body);
            JobHttpTrace.record("POST", recordedUrl, reply.status(), elapsedMs(started), recordedBody,
                    redactJson(reply.body(), secretResponse), null, recorded);
            return reply;
        } catch (IOException e) {
            JobHttpTrace.record("POST", recordedUrl, null, elapsedMs(started), recordedBody, null,
                    e.toString(), recorded);
            throw new AlerceCallException("Call to " + recordedUrl + " failed: " + e, e);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            JobHttpTrace.record("POST", recordedUrl, null, elapsedMs(started), recordedBody, null,
                    e.toString(), recorded);
            throw new AlerceCallException("Call to " + recordedUrl + " was interrupted", e);
        } catch (IllegalArgumentException e) {
            JobHttpTrace.record("POST", recordedUrl, null, elapsedMs(started), recordedBody, null,
                    e.getMessage(), recorded);
            throw new AlerceCallException(e.getMessage(), e);
        }
    }

    private void requireSuccessStatus(String call, Reply reply) {
        if (reply.status() < 200 || reply.status() >= 300) {
            throw new AlerceCallException(call + " returned HTTP " + reply.status() + ": " + safeDetail(reply.body()));
        }
    }

    private JsonNode parse(String call, String body) {
        try {
            JsonNode node = body == null ? null : mapper.readTree(body);
            if (node == null || node.isMissingNode()) {
                throw new AlerceCallException(call + " returned an empty body");
            }
            return node;
        } catch (JsonProcessingException e) {
            throw new AlerceCallException(call + " returned a body that is not JSON: " + safeDetail(body), e);
        }
    }

    private static boolean flag(JsonNode node, String field) {
        JsonNode value = node.path(field);
        if (value.isBoolean()) {
            return value.booleanValue();
        }
        return value.isNumber() ? value.asInt() == 1 : "1".equals(value.asText().trim());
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

    private static Map<String, String> recordedBasicAuth() {
        return Map.of("Authorization", REDACTED);
    }

    private static Map<String, Object> redact(Map<String, Object> body) {
        Map<String, Object> copy = new LinkedHashMap<>(body);
        copy.replaceAll((key, value) -> SECRET_KEYS.contains(key) ? REDACTED : value);
        return copy;
    }

    /**
     * Masks secret fields anywhere in a JSON body. A body that is not JSON is kept as is, unless it is the answer
     * to a login, which is replaced by its length.
     */
    String redactJson(String body, boolean secretResponse) {
        if (body == null || body.isBlank()) {
            return body;
        }
        try {
            JsonNode node = mapper.readTree(body);
            redactNode(node);
            return mapper.writeValueAsString(node);
        } catch (JsonProcessingException e) {
            return secretResponse ? "[non-JSON body, " + body.length() + " chars]" : body;
        }
    }

    private static void redactNode(JsonNode node) {
        if (node instanceof ObjectNode object) {
            var names = new java.util.ArrayList<String>();
            object.fieldNames().forEachRemaining(names::add);
            for (String name : names) {
                if (SECRET_KEYS.contains(name)) {
                    object.put(name, REDACTED);
                } else {
                    redactNode(object.get(name));
                }
            }
        } else if (node != null && node.isArray()) {
            node.forEach(AlerceTmsClient::redactNode);
        }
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
        return URI.create(root + suffix);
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

    private String safeDetail(String body) {
        return detail(redactJson(body, false));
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
