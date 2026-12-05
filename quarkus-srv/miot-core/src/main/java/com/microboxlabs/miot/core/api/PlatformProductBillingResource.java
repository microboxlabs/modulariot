package com.microboxlabs.miot.core.api;

import com.microboxlabs.miot.core.auth.PlatformAuthorizer;
import com.microboxlabs.miot.core.billing.Coupons;
import com.microboxlabs.miot.core.billing.PromoCodes;
import com.microboxlabs.miot.core.billing.Subscribers;
import com.microboxlabs.miot.core.billing.Subscriptions;
import com.microboxlabs.miot.core.product.Currencies;
import com.microboxlabs.miot.core.product.ProductOffers;
import com.microboxlabs.miot.core.product.Products;
import com.microboxlabs.miot.core.usage.ProductUsage;
import io.smallrye.mutiny.Uni;
import jakarta.inject.Inject;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.PUT;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import org.eclipse.microprofile.openapi.annotations.Operation;
import org.eclipse.microprofile.openapi.annotations.security.SecurityRequirement;
import org.eclipse.microprofile.openapi.annotations.tags.Tag;

/**
 * Platform owners manage products, offers and prices, coupons and promotion codes, and read and cancel customers'
 * subscriptions. Every write is audited. Errors carry {@code {"error", "code"}}.
 */
@Path("/api/v1/platform/products")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
@Tag(name = "Platform Product Billing")
@SecurityRequirement(name = "oidc")
public class PlatformProductBillingResource {

    private static final String PRODUCT = "product";
    private static final String CODE = "code";
    private static final String ID = "id";
    private static final String PAGE = "page";
    private static final String SIZE = "size";
    private static final String COUPON = "coupon";

    /** {@code reason} is required. */
    public record CancelRequest(String reason) {
    }

    private final PlatformAuthorizer authorizer;
    private final Products products;
    private final ProductOffers offers;
    private final Coupons coupons;
    private final PromoCodes promos;
    private final Subscribers subscribers;
    private final Subscriptions subscriptions;
    private final ProductUsage usage;

    @Inject
    public PlatformProductBillingResource(PlatformAuthorizer authorizer, Products products, ProductOffers offers,
            Coupons coupons, PromoCodes promos, Subscribers subscribers, Subscriptions subscriptions,
            ProductUsage usage) {
        this.authorizer = authorizer;
        this.products = products;
        this.offers = offers;
        this.coupons = coupons;
        this.promos = promos;
        this.subscribers = subscribers;
        this.subscriptions = subscriptions;
        this.usage = usage;
    }

    @GET
    @Operation(summary = "Every product, ARCHIVED ones too")
    public Uni<Response> listProducts() {
        return authorizer.requirePlatformOwner().flatMap(actor -> ProductResponses.ok(products::list));
    }

    @GET
    @Path("/catalog/currencies")
    @Operation(summary = "The ISO 4217 currencies prices and coupons may use, by code")
    public Uni<Response> listCurrencies() {
        return authorizer.requirePlatformOwner()
                .flatMap(actor -> ProductResponses.ok(() -> Uni.createFrom().item(Currencies.list())));
    }

    @POST
    @Operation(summary = "Create a product",
            description = "Body {code, name, description, limitDefinitions, featureDefinitions}. 409 product_exists.")
    public Uni<Response> createProduct(Products.CreateRequest body) {
        return authorizer.requirePlatformOwner().flatMap(actor -> ProductResponses.respond(
                () -> products.create(body, actor), Response.Status.CREATED));
    }

    @PUT
    @Path("/{product}")
    @Operation(summary = "Rename, describe or archive a product, or change its limit and feature keys",
            description = "Body {name, description, status, limitDefinitions, featureDefinitions, expectedUpdatedAt}."
                    + " A removed key is dropped from every offer; an added limit is unlimited and an added feature"
                    + " false. A stale expectedUpdatedAt returns 409 product_changed.")
    public Uni<Response> updateProduct(@PathParam(PRODUCT) String product, Products.UpdateRequest body) {
        return authorizer.requirePlatformOwner()
                .flatMap(actor -> ProductResponses.ok(() -> products.update(product, body, actor)));
    }

    @GET
    @Path("/{product}/offers")
    @Operation(summary = "Every offer of the product, hidden and archived ones too, with its active prices")
    public Uni<Response> listOffers(@PathParam(PRODUCT) String product) {
        return authorizer.requirePlatformOwner()
                .flatMap(actor -> ProductResponses.ok(() -> offers.listForPlatform(product)));
    }

    @POST
    @Path("/{product}/offers")
    @Operation(summary = "Create an offer",
            description = "Body {code, name, description, currency, monthlyPrice, annualPrice, limits, features,"
                    + " sortOrder, visible, purchasable}. description is optional, at most 280 characters."
                    + " 409 offer_exists.")
    public Uni<Response> createOffer(@PathParam(PRODUCT) String product, ProductOffers.CreateOfferRequest body) {
        return authorizer.requirePlatformOwner().flatMap(actor -> ProductResponses.respond(
                () -> offers.create(product, body, actor), Response.Status.CREATED));
    }

    @POST
    @Path("/{product}/offers/{code}/archive")
    @Consumes(MediaType.WILDCARD)
    @Operation(summary = "Archive an offer: hidden, not sold and not chosen again; organizations that have it keep it")
    public Uni<Response> archiveOffer(@PathParam(PRODUCT) String product, @PathParam(CODE) String code) {
        return authorizer.requirePlatformOwner()
                .flatMap(actor -> ProductResponses.ok(() -> offers.archive(product, code, true, actor)));
    }

    @POST
    @Path("/{product}/offers/{code}/unarchive")
    @Consumes(MediaType.WILDCARD)
    @Operation(summary = "Restore an archived offer; it stays hidden and not purchasable until edited")
    public Uni<Response> unarchiveOffer(@PathParam(PRODUCT) String product, @PathParam(CODE) String code) {
        return authorizer.requirePlatformOwner()
                .flatMap(actor -> ProductResponses.ok(() -> offers.archive(product, code, false, actor)));
    }

    @PUT
    @Path("/{product}/offers/{code}")
    @Operation(summary = "Create or replace an offer",
            description = "Body {name, description, monthlyPrice, annualPrice, limits, features, sortOrder, visible,"
                    + " purchasable}. An omitted or null description stays; an empty one clears it. When both price fields are null or omitted, prices stay. A non-null price replaces both"
                    + " periods in the offer's currency and clears a null or omitted period.")
    public Uni<Response> putOffer(@PathParam(PRODUCT) String product, @PathParam(CODE) String code,
            ProductOffers.OfferRequest body) {
        return authorizer.requirePlatformOwner()
                .flatMap(actor -> ProductResponses.ok(() -> offers.put(product, code, body, actor)));
    }

    @GET
    @Path("/{product}/offers/{code}/prices")
    @Operation(summary = "Every price of an offer, inactive ones too, active first")
    public Uni<Response> listPrices(@PathParam(PRODUCT) String product, @PathParam(CODE) String code) {
        return authorizer.requirePlatformOwner()
                .flatMap(actor -> ProductResponses.ok(() -> offers.prices(product, code)));
    }

    @PUT
    @Path("/{product}/offers/{code}/prices")
    @Operation(summary = "Replace an offer's active prices",
            description = "Body {prices: [{currency, period, amount, providers}]}. Answers the active prices.")
    public Uni<Response> putPrices(@PathParam(PRODUCT) String product, @PathParam(CODE) String code,
            ProductOffers.PricesRequest body) {
        return authorizer.requirePlatformOwner()
                .flatMap(actor -> ProductResponses.ok(() -> offers.putPrices(product, code, body, actor)));
    }

    @GET
    @Path("/{product}/coupons")
    @Operation(summary = "The product's coupons, newest first")
    public Uni<Response> listCoupons(@PathParam(PRODUCT) String product) {
        return authorizer.requirePlatformOwner().flatMap(actor -> ProductResponses.ok(() -> coupons.list(product)));
    }

    @POST
    @Path("/{product}/coupons")
    @Operation(summary = "Create a coupon",
            description = "Body {name, type, value, currency, months, offers, validFrom, validUntil, maxRedemptions}."
                    + " 422 amount_below_minimum for an INTRO_PRICE value below the currency's minimum charge.")
    public Uni<Response> createCoupon(@PathParam(PRODUCT) String product, Coupons.CouponRequest body) {
        return authorizer.requirePlatformOwner().flatMap(actor -> ProductResponses.respond(
                () -> coupons.create(product, body, actor), Response.Status.CREATED));
    }

    @PUT
    @Path("/{product}/coupons/{id}")
    @Operation(summary = "Update a coupon's name, offers, window and cap",
            description = "Body {name, offers, validFrom, validUntil, maxRedemptions}.")
    public Uni<Response> updateCoupon(@PathParam(PRODUCT) String product, @PathParam(ID) Long id,
            Coupons.CouponUpdate body) {
        return authorizer.requirePlatformOwner()
                .flatMap(actor -> ProductResponses.ok(() -> coupons.update(product, id, body, actor)));
    }

    @POST
    @Path("/{product}/coupons/{id}/deactivate")
    @Consumes(MediaType.WILDCARD)
    @Operation(summary = "Stop every code of a coupon from being redeemed again")
    public Uni<Response> deactivateCoupon(@PathParam(PRODUCT) String product, @PathParam(ID) Long id) {
        return authorizer.requirePlatformOwner()
                .flatMap(actor -> ProductResponses.ok(() -> coupons.deactivate(product, id, actor)));
    }

    @GET
    @Path("/{product}/promotion-codes")
    @Operation(summary = "The product's promotion codes, newest first, paged",
            description = "Filters: coupon (id), active, text (part of the code).")
    public Uni<Response> listCodes(@PathParam(PRODUCT) String product, @QueryParam(COUPON) Long coupon,
            @QueryParam("active") Boolean active, @QueryParam("text") String text, @QueryParam(PAGE) Integer page,
            @QueryParam(SIZE) Integer size) {
        return authorizer.requirePlatformOwner().flatMap(actor -> ProductResponses.ok(
                () -> coupons.codes(product, coupon, active, text, page, size)));
    }

    @POST
    @Path("/{product}/promotion-codes")
    @Operation(summary = "Create a promotion code; generated when code is null",
            description = "Body {coupon, code, maxRedemptions, organization, email, expiresAt}. 409 promo_code_exists.")
    public Uni<Response> createCode(@PathParam(PRODUCT) String product, Coupons.CodeRequest body) {
        return authorizer.requirePlatformOwner().flatMap(actor -> ProductResponses.respond(
                () -> coupons.createCode(product, body, actor), Response.Status.CREATED));
    }

    @POST
    @Path("/{product}/promotion-codes/batch")
    @Operation(summary = "Generate single-use promotion codes of a coupon",
            description = "Body {coupon, count, prefix, expiresAt}; count is 1 to 500.")
    public Uni<Response> generateCodes(@PathParam(PRODUCT) String product, Coupons.BatchRequest body) {
        return authorizer.requirePlatformOwner().flatMap(actor -> ProductResponses.respond(
                () -> coupons.generate(product, body, actor), Response.Status.CREATED));
    }

    @POST
    @Path("/{product}/promotion-codes/{code}/deactivate")
    @Consumes(MediaType.WILDCARD)
    @Operation(summary = "Stop a promotion code from being redeemed again")
    public Uni<Response> deactivateCode(@PathParam(PRODUCT) String product, @PathParam(CODE) String code) {
        return authorizer.requirePlatformOwner()
                .flatMap(actor -> ProductResponses.ok(() -> coupons.deactivateCode(product, code, actor)));
    }

    @GET
    @Path("/{product}/redemptions")
    @Operation(summary = "Which organization redeemed which code, newest first, paged",
            description = "Filters: coupon (id), text (part of the code), organization (slug).")
    public Uni<Response> listRedemptions(@PathParam(PRODUCT) String product, @QueryParam(COUPON) Long coupon,
            @QueryParam("text") String text, @QueryParam("organization") String organization,
            @QueryParam(PAGE) Integer page, @QueryParam(SIZE) Integer size) {
        return authorizer.requirePlatformOwner().flatMap(actor -> ProductResponses.ok(
                () -> coupons.redemptions(product, coupon, text, organization, page, size)));
    }

    @POST
    @Path("/{product}/promo-codes")
    @Operation(summary = "Create a discount code: an INTRO_PRICE coupon with one code of the same text",
            description = "Body {code, offers, introPrice, introMonths, maxRedemptions, validFrom, validUntil}."
                    + " 422 amount_below_minimum for an introPrice below the currency's minimum charge.")
    public Uni<Response> createPromo(@PathParam(PRODUCT) String product, PromoCodes.CreateRequest body) {
        return authorizer.requirePlatformOwner().flatMap(actor -> ProductResponses.respond(
                () -> promos.create(product, body, actor), Response.Status.CREATED));
    }

    @GET
    @Path("/{product}/promo-codes")
    @Operation(summary = "The codes of the product's INTRO_PRICE coupons, newest first")
    public Uni<Response> listPromos(@PathParam(PRODUCT) String product) {
        return authorizer.requirePlatformOwner().flatMap(actor -> ProductResponses.ok(() -> promos.list(product)));
    }

    @POST
    @Path("/{product}/promo-codes/{code}/deactivate")
    @Consumes(MediaType.WILDCARD)
    @Operation(summary = "Stop a discount code from being used again")
    public Uni<Response> deactivatePromo(@PathParam(PRODUCT) String product, @PathParam(CODE) String code) {
        return authorizer.requirePlatformOwner()
                .flatMap(actor -> ProductResponses.ok(() -> promos.deactivate(product, code, actor)));
    }

    @GET
    @Path("/{product}/subscribers")
    @Operation(summary = "Organizations with a plan, subscription or trial of the product, paged",
            description = "Filters: status (plan status, or PENDING), offer, source (plan source), text (slug or name).")
    public Uni<Response> listSubscribers(@PathParam(PRODUCT) String product, @QueryParam("status") String status,
            @QueryParam("offer") String offer, @QueryParam("source") String source, @QueryParam("text") String text,
            @QueryParam(PAGE) Integer page, @QueryParam(SIZE) Integer size) {
        return authorizer.requirePlatformOwner().flatMap(actor -> ProductResponses.ok(
                () -> subscribers.list(product, status, offer, source, text, page, size)));
    }

    @GET
    @Path("/{product}/summary")
    @Operation(summary = "Totals: organizations by offer and plan source, active subscriptions, monthly recurring"
            + " amount per currency, redemptions per coupon")
    public Uni<Response> summary(@PathParam(PRODUCT) String product) {
        return authorizer.requirePlatformOwner()
                .flatMap(actor -> ProductResponses.ok(() -> subscribers.summary(product)));
    }

    @GET
    @Path("/{product}/orgs/{slug}/usage")
    @Operation(summary = "One organization's latest usage report of each user and installation between from and to",
            description = "from and to are UTC dates, both included. Defaults: the last 30 days. 366 days at most.")
    public Uni<Response> organizationUsage(@PathParam(PRODUCT) String product, @PathParam("slug") String slug,
            @QueryParam("from") String from, @QueryParam("to") String to) {
        return authorizer.requirePlatformOwner()
                .flatMap(actor -> usage.readOrganization(product, slug, from, to))
                .map(view -> Response.ok(view).build())
                .onFailure(ProductUsage.Refused.class)
                .recoverWithItem(OrgProductUsageResource::refused);
    }

    @POST
    @Path("/{product}/subscriptions/{id}/cancel")
    @Operation(summary = "Cancel a customer's subscription at the provider, with a reason",
            description = "Body {reason}. Access stays until the end of the paid period. 404 subscription_not_found.")
    public Uni<Response> cancelSubscription(@PathParam(PRODUCT) String product, @PathParam(ID) String id,
            CancelRequest body) {
        return authorizer.requirePlatformOwner().flatMap(actor -> ProductResponses.ok(
                () -> subscriptions.cancelAsPlatform(product, id, body == null ? null : body.reason(), actor)));
    }
}
