package com.microboxlabs.miot.core.api;

import com.microboxlabs.miot.core.billing.BillingNotices;
import io.smallrye.mutiny.Uni;
import jakarta.annotation.security.PermitAll;
import jakarta.inject.Inject;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.Context;
import jakarta.ws.rs.core.HttpHeaders;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.core.UriInfo;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.eclipse.microprofile.openapi.annotations.Operation;
import org.eclipse.microprofile.openapi.annotations.tags.Tag;
import org.jboss.logging.Logger;

/**
 * Public Mercado Pago notices, under {@code /webhooks/*} which needs no token. The signature is checked, the named
 * resource queued and the call answered; the resource is read from the provider later. 401 on a bad signature,
 * 503 when the webhook secret is not configured.
 */
@Path("/webhooks/billing/mercadopago")
@Tag(name = "Billing Webhook", description = "Payment provider notices (public, signature-verified)")
@PermitAll
public class BillingWebhookResource {

    private static final Logger LOG = Logger.getLogger(BillingWebhookResource.class);
    private static final List<String> HEADERS = List.of("x-signature", "x-request-id");

    private final BillingNotices notices;

    @Inject
    public BillingWebhookResource(BillingNotices notices) {
        this.notices = notices;
    }

    @POST
    @Consumes(MediaType.WILDCARD)
    @Produces(MediaType.APPLICATION_JSON)
    @Operation(summary = "Receive a Mercado Pago notice")
    public Uni<Response> receive(@Context HttpHeaders headers, @Context UriInfo uri, String body) {
        Map<String, String> head = new HashMap<>();
        for (String name : HEADERS) {
            String value = headers.getHeaderString(name);
            if (value != null) {
                head.put(name.toLowerCase(Locale.ROOT), value);
            }
        }
        Map<String, String> query = new HashMap<>();
        uri.getQueryParameters().forEach((name, values) -> {
            if (!values.isEmpty()) {
                query.put(name, values.get(0));
            }
        });
        return Uni.createFrom().deferred(() -> notices.receive(head, query, body))
                .map(receipt -> Response.ok(Map.of("status", receipt.name())).build())
                .onFailure(SecurityException.class)
                .recoverWithItem(e -> Response.status(Response.Status.UNAUTHORIZED).build())
                .onFailure(IllegalStateException.class)
                .recoverWithItem(e -> {
                    LOG.warn("Billing notice refused: the webhook secret is not configured");
                    return Response.status(Response.Status.SERVICE_UNAVAILABLE).build();
                });
    }
}
