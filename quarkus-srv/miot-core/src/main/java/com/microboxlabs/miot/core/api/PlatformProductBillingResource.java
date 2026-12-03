package com.microboxlabs.miot.core.api;

import com.microboxlabs.miot.core.auth.PlatformAuthorizer;
import com.microboxlabs.miot.core.billing.PromoCodes;
import com.microboxlabs.miot.core.product.ProductOffers;
import io.smallrye.mutiny.Uni;
import jakarta.inject.Inject;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.PUT;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import org.eclipse.microprofile.openapi.annotations.Operation;
import org.eclipse.microprofile.openapi.annotations.security.SecurityRequirement;
import org.eclipse.microprofile.openapi.annotations.tags.Tag;

/** Platform owners edit a product's offers and its discount codes. Errors carry {@code {"error", "code"}}. */
@Path("/api/v1/platform/products/{product}")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
@Tag(name = "Platform Product Billing")
@SecurityRequirement(name = "oidc")
public class PlatformProductBillingResource {

    private static final String PRODUCT = "product";
    private static final String CODE = "code";

    private final PlatformAuthorizer authorizer;
    private final ProductOffers offers;
    private final PromoCodes promos;

    @Inject
    public PlatformProductBillingResource(PlatformAuthorizer authorizer, ProductOffers offers, PromoCodes promos) {
        this.authorizer = authorizer;
        this.offers = offers;
        this.promos = promos;
    }

    @PUT
    @Path("/offers/{code}")
    @Operation(summary = "Create or replace an offer",
            description = "Body {name, monthlyPrice, annualPrice, limits, features, sortOrder, visible, purchasable}.")
    public Uni<Response> putOffer(@PathParam(PRODUCT) String product, @PathParam(CODE) String code,
            ProductOffers.OfferRequest body) {
        return authorizer.requirePlatformOwner()
                .flatMap(actor -> ProductResponses.ok(() -> offers.put(product, code, body, actor)));
    }

    @POST
    @Path("/promo-codes")
    @Operation(summary = "Create a discount code",
            description = "Body {code, offers, introPrice, introMonths, maxRedemptions, validFrom, validUntil}.")
    public Uni<Response> createPromo(@PathParam(PRODUCT) String product, PromoCodes.CreateRequest body) {
        return authorizer.requirePlatformOwner().flatMap(actor -> ProductResponses.respond(
                () -> promos.create(product, body, actor), Response.Status.CREATED));
    }

    @GET
    @Path("/promo-codes")
    @Operation(summary = "The product's discount codes, newest first")
    public Uni<Response> listPromos(@PathParam(PRODUCT) String product) {
        return authorizer.requirePlatformOwner().flatMap(actor -> ProductResponses.ok(() -> promos.list(product)));
    }

    @POST
    @Path("/promo-codes/{code}/deactivate")
    @Consumes(MediaType.WILDCARD)
    @Operation(summary = "Stop a discount code from being used again")
    public Uni<Response> deactivatePromo(@PathParam(PRODUCT) String product, @PathParam(CODE) String code) {
        return authorizer.requirePlatformOwner()
                .flatMap(actor -> ProductResponses.ok(() -> promos.deactivate(product, code, actor)));
    }
}
