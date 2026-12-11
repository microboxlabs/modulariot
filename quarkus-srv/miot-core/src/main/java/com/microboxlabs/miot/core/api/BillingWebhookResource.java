package com.microboxlabs.miot.core.api;

import com.microboxlabs.miot.core.billing.BillingNotices;
import com.microboxlabs.miot.core.billing.BillingProvider;
import com.microboxlabs.miot.core.billing.NoticeRejectedException;
import io.smallrye.mutiny.Uni;
import jakarta.annotation.security.PermitAll;
import jakarta.inject.Inject;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.Context;
import jakarta.ws.rs.core.HttpHeaders;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.core.UriInfo;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import org.eclipse.microprofile.openapi.annotations.Operation;
import org.eclipse.microprofile.openapi.annotations.tags.Tag;
import org.jboss.logging.Logger;

/**
 * Public payment provider notices, under {@code /webhooks/*} which needs no token. The signature is checked, the named
 * resource queued and the call answered; the resource is read from the provider later. 404 for an unknown provider,
 * 401 on a bad signature, 503 when the webhook secret is not configured.
 */
@Path("/webhooks/billing/{provider}")
@Tag(name = "Billing Webhook", description = "Payment provider notices (public, signature-verified)")
@PermitAll
public class BillingWebhookResource {

    private static final Logger LOG = Logger.getLogger(BillingWebhookResource.class);

    private final BillingNotices notices;
    private final BillingProvider provider;

    @Inject
    public BillingWebhookResource(BillingNotices notices, BillingProvider provider) {
        this.notices = notices;
        this.provider = provider;
    }

    @POST
    @Consumes(MediaType.WILDCARD)
    @Produces(MediaType.APPLICATION_JSON)
    @Operation(summary = "Receive a payment provider notice")
    public Uni<Response> receive(@PathParam("provider") String name, @Context HttpHeaders headers,
            @Context UriInfo uri, String body) {
        if (!provider.name().equals(name)) {
            return Uni.createFrom().item(Response.status(Response.Status.NOT_FOUND).build());
        }
        Map<String, String> head = new HashMap<>();
        headers.getRequestHeaders().forEach((header, values) -> {
            if (!values.isEmpty()) {
                head.put(header.toLowerCase(Locale.ROOT), values.get(0));
            }
        });
        Map<String, String> query = new HashMap<>();
        uri.getQueryParameters().forEach((param, values) -> {
            if (!values.isEmpty()) {
                query.put(param, values.get(0));
            }
        });
        return Uni.createFrom().deferred(() -> notices.receive(head, query, body))
                .map(receipt -> Response.ok(Map.of("status", receipt.name())).build())
                .onFailure(NoticeRejectedException.class)
                .recoverWithItem(e -> {
                    NoticeRejectedException rejected = (NoticeRejectedException) e;
                    LOG.warnf("Billing notice from %s rejected: %s (request id %s)", name, rejected.getMessage(),
                            rejected.requestId());
                    return Response.status(Response.Status.UNAUTHORIZED).build();
                })
                .onFailure(IllegalStateException.class)
                .recoverWithItem(e -> {
                    LOG.warn("Billing notice refused: the webhook secret is not configured");
                    return Response.status(Response.Status.SERVICE_UNAVAILABLE).build();
                });
    }
}
