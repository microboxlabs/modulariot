package com.microboxlabs.miot.core.api;

import com.microboxlabs.miot.core.product.ProductOffers;
import io.smallrye.mutiny.Uni;
import jakarta.annotation.security.PermitAll;
import jakarta.inject.Inject;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.HeaderParam;
import jakarta.ws.rs.OPTIONS;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import org.eclipse.microprofile.openapi.annotations.Operation;
import org.eclipse.microprofile.openapi.annotations.tags.Tag;

/**
 * The public price list of a product. Needs no token; the HTTP policy for this path must be permit. CORS as for
 * checkout sessions ({@link CheckoutCors}).
 */
@Path("/api/v1/products/{product}/offers")
@Produces(MediaType.APPLICATION_JSON)
@Tag(name = "Product Offers", description = "What each product sells")
@PermitAll
public class ProductOffersResource {

    static final String CACHE_CONTROL = "public, max-age=300";

    private final ProductOffers offers;
    private final CheckoutCors cors;

    @Inject
    public ProductOffersResource(ProductOffers offers, CheckoutCors cors) {
        this.offers = offers;
        this.cors = cors;
    }

    @GET
    @Operation(operationId = "listProductOffers", summary = "The visible offers of a product, in display order")
    public Uni<Response> list(@PathParam("product") String product,
            @HeaderParam(CheckoutCors.ORIGIN) String origin) {
        return ProductResponses.ok(() -> offers.visible(product))
                .map(response -> response.getStatus() == 200
                        ? Response.fromResponse(response).header("Cache-Control", CACHE_CONTROL).build()
                        : response)
                .map(response -> cors.apply(response, origin));
    }

    @OPTIONS
    public Response preflight(@HeaderParam(CheckoutCors.ORIGIN) String origin) {
        return cors.preflight(origin, "GET");
    }
}
