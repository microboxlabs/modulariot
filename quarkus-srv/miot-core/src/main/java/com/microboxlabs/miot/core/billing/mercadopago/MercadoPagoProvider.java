package com.microboxlabs.miot.core.billing.mercadopago;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.mercadopago.exceptions.MPInvalidWebhookSignatureException;
import com.mercadopago.webhook.WebhookSignatureValidator;
import com.microboxlabs.miot.core.billing.BillingProvider;
import io.smallrye.mutiny.Uni;
import io.vertx.core.Context;
import io.vertx.core.Vertx;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.function.Function;
import java.util.function.Supplier;
import java.util.regex.Pattern;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import org.eclipse.microprofile.rest.client.inject.RestClient;

/** Mercado Pago subscriptions without a plan ({@code /preapproval}), charged monthly or yearly. */
@ApplicationScoped
public class MercadoPagoProvider implements BillingProvider {

    public static final String NAME = "mercadopago";

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final Pattern ID = Pattern.compile("[A-Za-z0-9_-]{1,64}");
    private static final Pattern EMAIL = Pattern.compile("\\S+@\\S+");
    private static final int MAX_REASON = 200;

    private final MercadoPagoApi api;
    private final String accessToken;
    private final String webhookSecret;
    private final String backUrl;

    @Inject
    public MercadoPagoProvider(@RestClient MercadoPagoApi api,
            @ConfigProperty(name = "miot.billing.mercadopago.access-token") Optional<String> accessToken,
            @ConfigProperty(name = "miot.billing.mercadopago.webhook-secret") Optional<String> webhookSecret,
            @ConfigProperty(name = "miot.billing.back-url") Optional<String> backUrl) {
        this.api = api;
        this.accessToken = accessToken.map(String::trim).orElse("");
        this.webhookSecret = webhookSecret.map(String::trim).orElse("");
        this.backUrl = backUrl.map(String::trim).orElse("");
    }

    @Override
    public String name() {
        return NAME;
    }

    @Override
    public boolean configured() {
        return !accessToken.isEmpty() && !webhookSecret.isEmpty() && !backUrl.isEmpty();
    }

    @Override
    public Uni<CreatedSubscription> create(NewSubscription request) {
        ObjectNode body = JSON.createObjectNode();
        body.put("reason", request.reason());
        body.put("external_reference", request.reference());
        body.put("payer_email", request.payerEmail());
        body.put("back_url", backUrl);
        body.put("status", "pending");
        ObjectNode recurring = body.putObject("auto_recurring");
        recurring.put("frequency", request.frequencyMonths());
        recurring.put("frequency_type", "months");
        recurring.put("transaction_amount", request.amount());
        recurring.put("currency_id", request.currency());
        return call(() -> api.createPreapproval(bearer(), request.idempotencyKey(), body.toString()), json -> {
            String id = text(json, "id");
            String url = text(json, "init_point");
            if (id == null || url == null) {
                throw new ProviderException(false, "Mercado Pago answered without id or init_point");
            }
            return new CreatedSubscription(id, url);
        });
    }

    @Override
    public Uni<RemoteSubscription> subscription(String externalId) {
        return call(() -> api.preapproval(bearer(), id(externalId)), json -> {
            JsonNode recurring = json.path("auto_recurring");
            String status = text(json, "status");
            return new RemoteSubscription(text(json, "id"), state(status), status, text(json, "external_reference"),
                    decimal(recurring.path("transaction_amount")), text(recurring, "currency_id"));
        });
    }

    @Override
    public Uni<RemoteCharge> charge(String externalId) {
        return call(() -> api.authorizedPayment(bearer(), id(externalId)), json -> {
            String status = text(json, "status");
            String paymentStatus = text(json.path("payment"), "status");
            String date = Optional.ofNullable(text(json, "debit_date")).orElse(text(json, "date_created"));
            return new RemoteCharge(text(json, "id"), text(json, "preapproval_id"), chargeState(status, paymentStatus),
                    status + "/" + paymentStatus, text(json.path("payment"), "id"),
                    decimal(json.path("transaction_amount")), text(json, "currency_id"), instant(date));
        });
    }

    @Override
    public Uni<RemotePayment> payment(String paymentId) {
        return call(() -> api.payment(bearer(), id(paymentId)), json -> {
            String subscription = text(json.path("point_of_interaction").path("transaction_data"), "subscription_id");
            if (subscription == null) {
                subscription = text(json.path("metadata"), "preapproval_id");
            }
            return new RemotePayment(text(json, "id"), subscription);
        });
    }

    @Override
    public Uni<Void> changeAmount(String externalId, long amount, String currency) {
        ObjectNode body = JSON.createObjectNode();
        ObjectNode recurring = body.putObject("auto_recurring");
        recurring.put("transaction_amount", amount);
        recurring.put("currency_id", currency);
        return call(() -> api.updatePreapproval(bearer(), id(externalId), body.toString()), json -> null);
    }

    @Override
    public Uni<Void> cancel(String externalId) {
        ObjectNode body = JSON.createObjectNode().put("status", "canceled");
        return call(() -> api.updatePreapproval(bearer(), id(externalId), body.toString()), json -> null);
    }

    @Override
    public Notice verify(Map<String, String> headers, Map<String, String> query, String body) {
        if (webhookSecret.isEmpty()) {
            throw new IllegalStateException("Mercado Pago webhook secret is not configured");
        }
        JsonNode json = parseOrEmpty(body);
        String dataId = Optional.ofNullable(query.get("data.id")).orElse(text(json.path("data"), "id"));
        if (dataId == null || !ID.matcher(dataId).matches()) {
            throw new SecurityException("The notice names no valid resource");
        }
        checkSignature(headers.get("x-signature"), headers.get("x-request-id"), dataId);
        String type = Optional.ofNullable(query.get("type")).or(() -> Optional.ofNullable(query.get("topic")))
                .orElse(text(json, "type"));
        NoticeKind kind = switch (type == null ? "" : type) {
            case "subscription_preapproval" -> NoticeKind.SUBSCRIPTION;
            case "subscription_authorized_payment" -> NoticeKind.CHARGE;
            case "payment" -> NoticeKind.PAYMENT;
            default -> null;
        };
        return kind == null ? null : new Notice(kind, dataId);
    }

    /** The SDK builds the manifest with {@code data.id} as given; the documentation lowercases it. Both are tried. */
    private void checkSignature(String signature, String requestId, String dataId) {
        try {
            WebhookSignatureValidator.validate(signature, requestId, dataId, webhookSecret, null, null, null);
        } catch (MPInvalidWebhookSignatureException e) {
            String lower = dataId.toLowerCase(Locale.ROOT);
            if (lower.equals(dataId)) {
                throw new SecurityException("Invalid signature");
            }
            try {
                WebhookSignatureValidator.validate(signature, requestId, lower, webhookSecret, null, null, null);
            } catch (MPInvalidWebhookSignatureException again) {
                throw new SecurityException("Invalid signature");
            }
        }
    }

    private String bearer() {
        return "Bearer " + accessToken;
    }

    private static String id(String value) {
        if (value == null || !ID.matcher(value).matches()) {
            throw new ProviderException(false, "Not a Mercado Pago id");
        }
        return value;
    }

    /** The result comes back on the caller's Vert.x context: an error response may arrive on a worker thread. */
    private static <T> Uni<T> call(Supplier<Uni<Response>> request, Function<JsonNode, T> read) {
        return Uni.createFrom().deferred(() -> {
            Context caller = Vertx.currentContext();
            Uni<T> result = exchange(request, read);
            return caller == null ? result : result.emitOn(task -> caller.runOnContext(v -> task.run()));
        });
    }

    private static <T> Uni<T> exchange(Supplier<Uni<Response>> request, Function<JsonNode, T> read) {
        return Uni.createFrom().<Response>deferred(request::get)
                .onFailure(WebApplicationException.class)
                .recoverWithItem(e -> ((WebApplicationException) e).getResponse())
                .onFailure(e -> !(e instanceof ProviderException))
                .transform(e -> new ProviderException(false, "Mercado Pago is unreachable"))
                .map(response -> {
                    int status = response.getStatus();
                    String text = response.hasEntity() ? response.readEntity(String.class) : "";
                    if (status >= 500) {
                        throw new ProviderException(false, "Mercado Pago answered " + status);
                    }
                    if (status >= 400) {
                        throw new ProviderException(true, reason(text, status));
                    }
                    return read.apply(parseOrEmpty(text));
                });
    }

    private static String reason(String body, int status) {
        JsonNode json = parseOrEmpty(body);
        String message = Optional.ofNullable(text(json, "message")).orElse(text(json, "error"));
        if (message == null) {
            return "Mercado Pago refused the request (" + status + ")";
        }
        String clean = EMAIL.matcher(message.replaceAll("\\p{Cntrl}", " ")).replaceAll("<email>").trim();
        return clean.length() > MAX_REASON ? clean.substring(0, MAX_REASON) : clean;
    }

    private static SubscriptionState state(String status) {
        return switch (status == null ? "" : status) {
            case "pending" -> SubscriptionState.PENDING;
            case "authorized" -> SubscriptionState.AUTHORIZED;
            case "paused" -> SubscriptionState.PAUSED;
            case "canceled", "cancelled" -> SubscriptionState.CANCELED;
            default -> SubscriptionState.UNKNOWN;
        };
    }

    private static ChargeState chargeState(String status, String paymentStatus) {
        if ("approved".equals(paymentStatus)) {
            return ChargeState.APPROVED;
        }
        if ("rejected".equals(paymentStatus) || "cancelled".equals(paymentStatus)
                || "recycling".equals(status) || "canceled".equals(status) || "cancelled".equals(status)) {
            return ChargeState.REJECTED;
        }
        return ChargeState.PENDING;
    }

    private static JsonNode parseOrEmpty(String body) {
        if (body == null || body.isBlank()) {
            return JSON.createObjectNode();
        }
        try {
            JsonNode node = JSON.readTree(body);
            return node == null || !node.isObject() ? JSON.createObjectNode() : node;
        } catch (JsonProcessingException e) {
            return JSON.createObjectNode();
        }
    }

    private static String text(JsonNode node, String field) {
        JsonNode value = node.path(field);
        return value.isValueNode() && !value.isNull() ? value.asText() : null;
    }

    private static BigDecimal decimal(JsonNode node) {
        return node.isNumber() ? node.decimalValue() : null;
    }

    private static Instant instant(String value) {
        if (value == null) {
            return null;
        }
        try {
            return OffsetDateTime.parse(value).toInstant();
        } catch (DateTimeParseException e) {
            return null;
        }
    }
}
