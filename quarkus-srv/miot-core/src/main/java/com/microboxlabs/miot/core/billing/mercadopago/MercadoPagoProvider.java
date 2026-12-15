package com.microboxlabs.miot.core.billing.mercadopago;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.mercadopago.exceptions.MPInvalidWebhookSignatureException;
import com.mercadopago.exceptions.SignatureFailureReason;
import com.mercadopago.webhook.WebhookSignatureValidator;
import com.microboxlabs.miot.core.billing.BillingProvider;
import com.microboxlabs.miot.core.billing.BillingProviderException;
import com.microboxlabs.miot.core.billing.BillingProviderException.Outcome;
import com.microboxlabs.miot.core.billing.NoticeRejectedException;
import io.smallrye.mutiny.Uni;
import io.vertx.core.Context;
import io.vertx.core.Vertx;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.math.BigDecimal;
import java.net.ConnectException;
import java.net.UnknownHostException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.function.BiFunction;
import java.util.function.Function;
import java.util.function.IntFunction;
import java.util.function.Predicate;
import java.util.function.Supplier;
import java.util.regex.Pattern;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import org.eclipse.microprofile.rest.client.inject.RestClient;
import org.jboss.logging.Logger;

/** Mercado Pago subscriptions without a plan ({@code /preapproval}), authorized on a card. */
@ApplicationScoped
public class MercadoPagoProvider implements BillingProvider {

    private static final Logger LOG = Logger.getLogger(MercadoPagoProvider.class);

    public static final String PROVIDER = "mercadopago";

    private static final String STATUS = "status";
    private static final String RECURRING = "auto_recurring";
    private static final String AMOUNT = "transaction_amount";
    private static final String CURRENCY = "currency_id";
    private static final String PAYMENT = "payment";
    private static final String CANCELED = "canceled";
    private static final String CANCELLED = "cancelled";
    private static final String AUTHORIZED = "authorized";
    private static final String REFERENCE = "external_reference";
    private static final String PREAPPROVAL_ID = "preapproval_id";

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final Pattern ID = Pattern.compile("[A-Za-z0-9_-]{1,64}");
    private static final Pattern EMAIL = Pattern.compile("\\S+@\\S+");
    private static final int MAX_REASON = 200;
    private static final int SEARCH_PAGE_SIZE = 20;
    /** {@code /authorized_payments/search} accepts at most 15. */
    private static final int CHARGE_PAGE_SIZE = 15;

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
        return PROVIDER;
    }

    @Override
    public boolean configured() {
        return !accessToken.isEmpty() && !webhookSecret.isEmpty() && !backUrl.isEmpty();
    }

    @Override
    public Uni<CreatedSubscription> create(NewSubscription request) {
        ObjectNode body = JSON.createObjectNode();
        body.put("reason", request.reason());
        body.put(REFERENCE, request.reference());
        body.put("payer_email", request.payerEmail());
        body.put("back_url", backUrl);
        body.put(STATUS, AUTHORIZED);
        body.put("card_token_id", request.cardToken());
        ObjectNode recurring = body.putObject(RECURRING);
        recurring.put("frequency", request.frequencyMonths());
        recurring.put("frequency_type", "months");
        recurring.put(AMOUNT, request.amount());
        recurring.put(CURRENCY, request.currency());
        return call(() -> api.createPreapproval(bearer(), request.idempotencyKey(), body.toString())
                .onFailure(MercadoPagoProvider::failedToConnect)
                .transform(e -> new BillingProviderException(Outcome.NO_AUTHORIZATION, "Could not connect to Mercado Pago")),
                json -> {
                    String id = text(json, "id");
                    String status = text(json, STATUS);
                    if (id == null) {
                        throw new BillingProviderException(false, "Mercado Pago answered without id");
                    }
                    if (!AUTHORIZED.equals(status)) {
                        LOG.errorf("Mercado Pago created preapproval %s with status %s instead of authorized", id, status);
                        throw new BillingProviderException("pending".equals(status) ? Outcome.CARD_DECLINED
                                : Outcome.UNKNOWN, "The card was not authorized");
                    }
                    return new CreatedSubscription(id, status);
                }, MercadoPagoProvider::creationFailure);
    }

    private static BillingProviderException creationFailure(int status, String body) {
        JsonNode json = parseOrEmpty(body);
        LOG.errorf("Mercado Pago refused the preapproval: %d %s (code %s)", status, reason(body, status), text(json, "code"));
        Outcome outcome = switch (status) {
            case 400, 422 -> Outcome.REJECTED;
            case 401, 403 -> Outcome.NO_AUTHORIZATION;
            default -> Outcome.UNKNOWN;
        };
        return new BillingProviderException(outcome, "Mercado Pago refused the preapproval");
    }

    private static boolean failedToConnect(Throwable failure) {
        for (Throwable cause = failure; cause != null; cause = cause.getCause()) {
            if (cause instanceof ConnectException || cause instanceof UnknownHostException) {
                return true;
            }
        }
        return false;
    }

    @Override
    public Uni<RemoteSubscription> subscription(String externalId) {
        return call(() -> api.preapproval(bearer(), id(externalId)), MercadoPagoProvider::remote);
    }

    private static RemoteSubscription remote(JsonNode json) {
        JsonNode recurring = json.path(RECURRING);
        String status = text(json, STATUS);
        return new RemoteSubscription(text(json, "id"), state(status), status, text(json, REFERENCE),
                decimal(recurring.path(AMOUNT)), text(recurring, CURRENCY));
    }

    @Override
    public Uni<RemoteSubscription> findByReference(String reference, String payerEmail) {
        return findInPages(0, offset -> api.searchPreapprovals(bearer(), payerEmail, offset, SEARCH_PAGE_SIZE),
                item -> reference.equals(text(item, REFERENCE)) && AUTHORIZED.equals(text(item, STATUS)))
                .map(item -> item == null ? null : remote(item));
    }

    @Override
    public Uni<Boolean> canReleaseRedemption(String externalId) {
        return findInPages(0, offset -> api.searchAuthorizedPayments(bearer(), id(externalId), offset, CHARGE_PAGE_SIZE),
                item -> !externalId.equals(text(item, PREAPPROVAL_ID)) || !rejectedInvoice(item))
                .map(Objects::isNull);
    }

    private static boolean rejectedInvoice(JsonNode item) {
        String paymentStatus = text(item.path(PAYMENT), STATUS);
        String status = text(item, STATUS);
        boolean terminal = "processed".equals(status) || CANCELED.equals(status) || CANCELLED.equals(status);
        return terminal
                && ("rejected".equals(paymentStatus) || CANCELED.equals(paymentStatus) || CANCELLED.equals(paymentStatus));
    }

    private static Uni<JsonNode> findInPages(int offset, IntFunction<Uni<Response>> request,
            Predicate<JsonNode> matches) {
        return call(() -> request.apply(offset), Function.identity()).flatMap(json -> {
            JsonNode results = results(json, offset);
            for (JsonNode item : results) {
                if (matches.test(item)) {
                    return Uni.createFrom().item(item);
                }
            }
            Integer next = nextOffset(json, offset);
            return next == null ? Uni.createFrom().nullItem() : findInPages(next, request, matches);
        });
    }

    private static Uni<List<JsonNode>> allPages(int offset, IntFunction<Uni<Response>> request,
            List<JsonNode> found) {
        return call(() -> request.apply(offset), Function.identity()).flatMap(json -> {
            results(json, offset).forEach(found::add);
            Integer next = nextOffset(json, offset);
            return next == null ? Uni.createFrom().item(found) : allPages(next, request, found);
        });
    }

    private static JsonNode results(JsonNode page, int offset) {
        JsonNode results = page.path("results");
        JsonNode paging = page.path("paging");
        if (!results.isArray() || paging.path("total").asInt(-1) < 0
                || paging.path("offset").asInt(offset) != offset) {
            throw new BillingProviderException(false, "Invalid Mercado Pago search page");
        }
        return results;
    }

    /** The offset of the next page, or null after the last. */
    private static Integer nextOffset(JsonNode page, int offset) {
        int size = page.path("results").size();
        if (offset + size >= page.path("paging").path("total").asInt()) {
            return null;
        }
        if (size == 0) {
            throw new BillingProviderException(false, "Incomplete Mercado Pago search");
        }
        return offset + size;
    }

    @Override
    public Uni<RemoteCharge> charge(String externalId) {
        return call(() -> api.authorizedPayment(bearer(), id(externalId)), MercadoPagoProvider::remoteCharge);
    }

    @Override
    public Uni<List<RemoteCharge>> charges(String subscriptionExternalId) {
        String id = id(subscriptionExternalId);
        return allPages(0, offset -> api.searchAuthorizedPayments(bearer(), id, offset, CHARGE_PAGE_SIZE),
                new ArrayList<>()).map(items -> items.stream()
                        .filter(item -> id.equals(text(item, PREAPPROVAL_ID)))
                        .map(MercadoPagoProvider::remoteCharge)
                        .toList());
    }

    private static RemoteCharge remoteCharge(JsonNode json) {
        String status = text(json, STATUS);
        String paymentStatus = text(json.path(PAYMENT), STATUS);
        String date = Optional.ofNullable(text(json, "debit_date")).orElse(text(json, "date_created"));
        return new RemoteCharge(text(json, "id"), text(json, PREAPPROVAL_ID), chargeState(status, paymentStatus),
                status + "/" + paymentStatus, text(json.path(PAYMENT), "id"),
                decimal(json.path(AMOUNT)), text(json, CURRENCY), instant(date));
    }

    @Override
    public Uni<RemotePayment> payment(String paymentId) {
        return call(() -> api.payment(bearer(), id(paymentId)), json -> {
            String subscription = text(json.path("point_of_interaction").path("transaction_data"), "subscription_id");
            if (subscription == null) {
                subscription = text(json.path("metadata"), PREAPPROVAL_ID);
            }
            return new RemotePayment(text(json, "id"), subscription);
        });
    }

    @Override
    public Uni<Void> changeAmount(String externalId, long amount, String currency) {
        ObjectNode body = JSON.createObjectNode();
        ObjectNode recurring = body.putObject(RECURRING);
        recurring.put(AMOUNT, amount);
        recurring.put(CURRENCY, currency);
        return call(() -> api.updatePreapproval(bearer(), id(externalId), body.toString()), json -> null);
    }

    @Override
    public Uni<Void> cancel(String externalId) {
        ObjectNode body = JSON.createObjectNode().put(STATUS, CANCELLED);
        return call(() -> api.updatePreapproval(bearer(), id(externalId), body.toString()), json -> null);
    }

    @Override
    public Notice verify(Map<String, String> headers, Map<String, String> query, String body) {
        if (!configured()) {
            throw new IllegalStateException("Mercado Pago is not configured");
        }
        String requestId = headers.get("x-request-id");
        JsonNode json = parseOrEmpty(body);
        String dataId = Optional.ofNullable(query.get("data.id")).orElse(text(json.path("data"), "id"));
        if (dataId == null || !ID.matcher(dataId).matches()) {
            throw rejected("MISSING_RESOURCE_ID", requestId);
        }
        checkSignature(headers.get("x-signature"), requestId, dataId);
        String type = Optional.ofNullable(query.get("type")).or(() -> Optional.ofNullable(query.get("topic")))
                .orElse(text(json, "type"));
        NoticeKind kind = switch (type == null ? "" : type) {
            case "subscription_preapproval" -> NoticeKind.SUBSCRIPTION;
            case "subscription_authorized_payment" -> NoticeKind.CHARGE;
            case PAYMENT -> NoticeKind.PAYMENT;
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
            if (lower.equals(dataId) || e.getReason() != SignatureFailureReason.SIGNATURE_MISMATCH) {
                throw rejected(e.getReason().name(), requestId);
            }
            try {
                WebhookSignatureValidator.validate(signature, requestId, lower, webhookSecret, null, null, null);
            } catch (MPInvalidWebhookSignatureException again) {
                throw rejected(again.getReason().name(), requestId);
            }
        }
    }

    private static NoticeRejectedException rejected(String reason, String requestId) {
        boolean loggable = requestId != null && ID.matcher(requestId).matches();
        return new NoticeRejectedException(reason, loggable ? requestId : null);
    }

    private String bearer() {
        return "Bearer " + accessToken;
    }

    private static String id(String value) {
        if (value == null || !ID.matcher(value).matches()) {
            throw new BillingProviderException(false, "Not a Mercado Pago id");
        }
        return value;
    }

    /** The result comes back on the caller's Vert.x context: an error response may arrive on a worker thread. */
    private static <T> Uni<T> call(Supplier<Uni<Response>> request, Function<JsonNode, T> read) {
        return call(request, read, (status, body) -> new BillingProviderException(true, reason(body, status)));
    }

    private static <T> Uni<T> call(Supplier<Uni<Response>> request, Function<JsonNode, T> read,
            BiFunction<Integer, String, BillingProviderException> refusal) {
        return Uni.createFrom().deferred(() -> {
            Context caller = Vertx.currentContext();
            Uni<T> result = exchange(request, read, refusal);
            return caller == null ? result : result.emitOn(task -> caller.runOnContext(v -> task.run()));
        });
    }

    private static <T> Uni<T> exchange(Supplier<Uni<Response>> request, Function<JsonNode, T> read,
            BiFunction<Integer, String, BillingProviderException> refusal) {
        return Uni.createFrom().<Response>deferred(request::get)
                .onFailure(WebApplicationException.class)
                .recoverWithItem(e -> WebApplicationException.class.cast(e).getResponse())
                .onFailure(e -> !(e instanceof BillingProviderException))
                .transform(e -> new BillingProviderException(false, "Mercado Pago is unreachable"))
                .map(response -> {
                    int status = response.getStatus();
                    String text = response.hasEntity() ? response.readEntity(String.class) : "";
                    if (status >= 500) {
                        throw new BillingProviderException(false, "Mercado Pago answered " + status);
                    }
                    if (status >= 400) {
                        throw refusal.apply(status, text);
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
            case AUTHORIZED -> SubscriptionState.AUTHORIZED;
            case "paused" -> SubscriptionState.PAUSED;
            case CANCELED, CANCELLED -> SubscriptionState.CANCELED;
            default -> SubscriptionState.UNKNOWN;
        };
    }

    private static ChargeState chargeState(String status, String paymentStatus) {
        if ("approved".equals(paymentStatus)) {
            return ChargeState.APPROVED;
        }
        if ("rejected".equals(paymentStatus) || CANCELLED.equals(paymentStatus)
                || "recycling".equals(status) || CANCELED.equals(status) || CANCELLED.equals(status)) {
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

    /** A number, or a number written as a JSON string; null otherwise. */
    public static BigDecimal decimal(JsonNode node) {
        if (node.isNumber()) {
            return node.decimalValue();
        }
        if (node.isTextual()) {
            try {
                return new BigDecimal(node.asText().trim());
            } catch (NumberFormatException e) {
                return null;
            }
        }
        return null;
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
