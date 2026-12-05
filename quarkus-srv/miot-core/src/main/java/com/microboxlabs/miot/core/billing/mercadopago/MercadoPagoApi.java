package com.microboxlabs.miot.core.billing.mercadopago;

import io.smallrye.mutiny.Uni;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.HeaderParam;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.PUT;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import org.eclipse.microprofile.rest.client.inject.RegisterRestClient;

/** The Mercado Pago endpoints for subscriptions without a plan. Bodies are JSON text. */
@RegisterRestClient(configKey = "mercadopago")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public interface MercadoPagoApi {

    String AUTH = "Authorization";

    @POST
    @Path("/preapproval")
    Uni<Response> createPreapproval(@HeaderParam(AUTH) String authorization,
            @HeaderParam("X-Idempotency-Key") String idempotencyKey, String body);

    @GET
    @Path("/preapproval/search")
    Uni<Response> searchPreapprovals(@HeaderParam(AUTH) String authorization,
            @QueryParam("payer_email") String payerEmail, @QueryParam("offset") int offset,
            @QueryParam("limit") int limit);

    @GET
    @Path("/preapproval/{id}")
    Uni<Response> preapproval(@HeaderParam(AUTH) String authorization, @PathParam("id") String id);

    @PUT
    @Path("/preapproval/{id}")
    Uni<Response> updatePreapproval(@HeaderParam(AUTH) String authorization, @PathParam("id") String id,
            String body);

    @GET
    @Path("/authorized_payments/{id}")
    Uni<Response> authorizedPayment(@HeaderParam(AUTH) String authorization, @PathParam("id") String id);

    @GET
    @Path("/authorized_payments/search")
    Uni<Response> searchAuthorizedPayments(@HeaderParam(AUTH) String authorization,
            @QueryParam("preapproval_id") String subscriptionId, @QueryParam("offset") int offset,
            @QueryParam("limit") int limit);

    @GET
    @Path("/v1/payments/{id}")
    Uni<Response> payment(@HeaderParam(AUTH) String authorization, @PathParam("id") String id);
}
