package com.microboxlabs.miot.core.api;

import com.microboxlabs.miot.core.billing.CheckoutSessions;
import io.smallrye.mutiny.Uni;
import io.vertx.core.http.HttpServerRequest;
import io.vertx.core.net.SocketAddress;
import jakarta.annotation.security.PermitAll;
import jakarta.inject.Inject;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.Context;
import jakarta.ws.rs.core.HttpHeaders;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import org.eclipse.microprofile.openapi.annotations.Operation;
import org.eclipse.microprofile.openapi.annotations.tags.Tag;

/**
 * The payment page's calls: read and pay a card checkout. Needs no token: the session id is the credential. CORS in
 * {@link CheckoutCors}. The HTTP policy for this path must be permit.
 */
@Path("/api/v1/products/{product}/checkout-sessions/{id}")
@Produces(MediaType.APPLICATION_JSON)
@Tag(name = "Product Billing", description = "Subscriptions, trials and discount codes")
@PermitAll
public class CheckoutSessionsResource {

    private final CheckoutSessions sessions;

    @Inject
    public CheckoutSessionsResource(CheckoutSessions sessions) {
        this.sessions = sessions;
    }

    @GET
    @Operation(operationId = "getCheckoutSession", summary = "What the payment page shows for a card checkout",
            description = "404 session_not_found for an unknown or expired session; 429 too_many_attempts.")
    public Uni<Response> read(@PathParam("product") String product, @PathParam("id") String id,
            @Context HttpServerRequest request) {
        return ProductResponses.ok(() -> sessions.read(product, id, address(request)))
                .map(CheckoutSessionsResource::noStore);
    }

    @POST
    @Path("/pay")
    @Consumes(MediaType.APPLICATION_JSON)
    @Operation(operationId = "payCheckoutSession", summary = "Pay a card checkout with a card token",
            description = "Body {cardToken, payerEmail, paymentMethodId, issuerId, identification}. Answers"
                    + " {status: ACTIVE}. 422 card_rejected (the card was not authorized), charge_rejected (Mercado Pago"
                    + " refused the charge) or amount_below_minimum; 409 session_used, checkout_pending or"
                    + " session_outdated; 404 session_not_found; 429 too_many_attempts; 502 billing_provider_error.")
    public Uni<Response> pay(@PathParam("product") String product, @PathParam("id") String id,
            @Context HttpServerRequest request, CheckoutSessions.PayRequest body) {
        return ProductResponses.ok(() -> sessions.pay(product, id, body, address(request)))
                .map(CheckoutSessionsResource::noStore);
    }

    private static Response noStore(Response response) {
        return Response.fromResponse(response).header(HttpHeaders.CACHE_CONTROL, "no-store").build();
    }

    private static String address(HttpServerRequest request) {
        SocketAddress remote = request == null ? null : request.remoteAddress();
        return remote == null ? "unknown" : remote.hostAddress();
    }
}
