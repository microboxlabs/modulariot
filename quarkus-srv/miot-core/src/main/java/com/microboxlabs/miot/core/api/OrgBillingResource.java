package com.microboxlabs.miot.core.api;

import com.microboxlabs.miot.core.billing.CheckoutSessions;
import com.microboxlabs.miot.core.billing.PlanChanges;
import com.microboxlabs.miot.core.billing.PromotionCodes;
import com.microboxlabs.miot.core.billing.Subscriptions;
import com.microboxlabs.miot.core.iam.Caller;
import com.microboxlabs.miot.core.iam.CoreAccessCatalog;
import com.microboxlabs.miot.core.iam.IamIdentityAugmentor;
import com.microboxlabs.miot.core.iam.OrgPermission;
import com.microboxlabs.miot.core.product.ProductRefused;
import com.microboxlabs.miot.core.product.ProductTrials;
import io.quarkus.security.Authenticated;
import io.quarkus.security.PermissionsAllowed;
import io.quarkus.security.identity.SecurityIdentity;
import io.smallrye.mutiny.Uni;
import jakarta.inject.Inject;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.HeaderParam;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.util.List;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import org.eclipse.microprofile.openapi.annotations.Operation;
import org.eclipse.microprofile.openapi.annotations.security.SecurityRequirement;
import org.eclipse.microprofile.openapi.annotations.tags.Tag;

/**
 * An organization's subscription to a product. Only holders of {@code billing:manage} (the organization's owners)
 * use these endpoints. Errors carry {@code {"error", "code"}}.
 */
@Path("/api/v1/orgs/{organizationId}/products/{product}")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
@Tag(name = "Product Billing", description = "Subscriptions, trials and discount codes")
@SecurityRequirement(name = "oidc")
@Authenticated
public class OrgBillingResource {

    private static final String ORG = "organizationId";
    private static final String PRODUCT = "product";

    /** {@code offer} is optional: without it the code is checked against any of its offers. */
    public record PromoCheckRequest(String code, String offer) {
    }

    private final Subscriptions subscriptions;
    private final PlanChanges changes;
    private final CheckoutSessions sessions;
    private final ProductTrials trials;
    private final PromotionCodes promos;
    private final SecurityIdentity identity;
    private final List<String> clientIdClaims;

    @Inject
    public OrgBillingResource(Subscriptions subscriptions, PlanChanges changes, CheckoutSessions sessions,
            ProductTrials trials,
            PromotionCodes promos, SecurityIdentity identity,
            @ConfigProperty(name = "miot.auth.client-id-claims", defaultValue = "aud,azp") List<String> clientIdClaims) {
        this.subscriptions = subscriptions;
        this.changes = changes;
        this.sessions = sessions;
        this.trials = trials;
        this.promos = promos;
        this.identity = identity;
        this.clientIdClaims = clientIdClaims;
    }

    @POST
    @Path("/checkout-sessions")
    @Operation(operationId = "createCheckoutSession", summary = "Open a card checkout for the product's payment page",
            description = "Body {offer, period, promoCode}. Answers 201 {id, expiresAt}; the session lives 15 minutes"
                    + " and replaces an open one. With an ACTIVE subscription the session is an upgrade: it charges the"
                    + " new offer less the unused part of the last charge and replaces the subscription when paid. 409"
                    + " subscription_exists (same offer and period, or a checkout pending), subscription_not_active,"
                    + " change_not_upgrade; 422 period_change_unsupported (annual to monthly), promo_code_invalid (a"
                    + " code on an upgrade), amount_below_minimum when the first or list amount is below the"
                    + " currency's minimum charge; 503 billing_unavailable without provider credentials or public key.")
    @PermissionsAllowed(value = CoreAccessCatalog.BILLING_MANAGE, permission = OrgPermission.class, params = ORG)
    public Uni<Response> createCheckoutSession(@PathParam(ORG) String organizationId,
            @PathParam(PRODUCT) String product, @HeaderParam(IamIdentityAugmentor.DEV_EMAIL_HEADER) String devEmail,
            CheckoutSessions.CreateRequest body) {
        return ProductResponses.respond(() -> sessions.create(organizationId, product, body, user(devEmail)),
                Response.Status.CREATED);
    }

    @GET
    @Path("/subscription")
    @Operation(operationId = "getProductSubscription", summary = "The live subscription, else the latest one")
    @PermissionsAllowed(value = CoreAccessCatalog.BILLING_MANAGE, permission = OrgPermission.class, params = ORG)
    public Uni<Response> subscription(@PathParam(ORG) String organizationId, @PathParam(PRODUCT) String product) {
        return ProductResponses.ok(() -> subscriptions.current(organizationId, product));
    }

    @POST
    @Path("/subscription/cancel")
    @Consumes(MediaType.WILDCARD)
    @Operation(operationId = "cancelProductSubscription",
            summary = "Cancel the subscription; access stays until the end of the paid period")
    @PermissionsAllowed(value = CoreAccessCatalog.BILLING_MANAGE, permission = OrgPermission.class, params = ORG)
    public Uni<Response> cancel(@PathParam(ORG) String organizationId, @PathParam(PRODUCT) String product,
            @HeaderParam(IamIdentityAugmentor.DEV_EMAIL_HEADER) String devEmail) {
        return ProductResponses.ok(() -> subscriptions.cancel(organizationId, product, user(devEmail)));
    }

    @POST
    @Path("/subscription/change")
    @Operation(operationId = "scheduleProductPlanChange", summary = "Schedule a downgrade for the next charge",
            description = "Body {offer, period}; period defaults to the subscription's. The provider charges the new"
                    + " offer's price from the next charge, and the plan changes when that charge is approved; an"
                    + " introductory price ends. Scheduling again replaces the change. Answers the subscription. 409"
                    + " change_requires_payment (an upgrade: open a checkout session), subscription_exists (same"
                    + " offer), subscription_not_active; 404 subscription_not_found; 422 period_change_unsupported,"
                    + " offer_not_purchasable, billing_provider_rejected; 502 billing_provider_error.")
    @PermissionsAllowed(value = CoreAccessCatalog.BILLING_MANAGE, permission = OrgPermission.class, params = ORG)
    public Uni<Response> scheduleChange(@PathParam(ORG) String organizationId, @PathParam(PRODUCT) String product,
            @HeaderParam(IamIdentityAugmentor.DEV_EMAIL_HEADER) String devEmail, PlanChanges.ChangeRequest body) {
        return ProductResponses.ok(() -> changes.schedule(organizationId, product, body, user(devEmail)));
    }

    @POST
    @Path("/subscription/change/cancel")
    @Consumes(MediaType.WILDCARD)
    @Operation(operationId = "cancelProductPlanChange", summary = "Remove the scheduled downgrade",
            description = "The provider charges the subscription's list amount again. Answers the subscription;"
                    + " without a scheduled change it changes nothing.")
    @PermissionsAllowed(value = CoreAccessCatalog.BILLING_MANAGE, permission = OrgPermission.class, params = ORG)
    public Uni<Response> cancelChange(@PathParam(ORG) String organizationId, @PathParam(PRODUCT) String product,
            @HeaderParam(IamIdentityAugmentor.DEV_EMAIL_HEADER) String devEmail) {
        return ProductResponses.ok(() -> changes.unschedule(organizationId, product, user(devEmail)));
    }

    @POST
    @Path("/trial")
    @Consumes(MediaType.WILDCARD)
    @Operation(operationId = "startProductTrial", summary = "Start the organization's one free trial",
            description = "Answers the plan in force. 409 trial_disabled, trial_used or trial_not_eligible.")
    @PermissionsAllowed(value = CoreAccessCatalog.BILLING_MANAGE, permission = OrgPermission.class, params = ORG)
    public Uni<Response> trial(@PathParam(ORG) String organizationId, @PathParam(PRODUCT) String product,
            @HeaderParam(IamIdentityAugmentor.DEV_EMAIL_HEADER) String devEmail) {
        return ProductResponses.respond(() -> trials.start(organizationId, product, user(devEmail)),
                Response.Status.CREATED);
    }

    @POST
    @Path("/promo-codes/check")
    @Operation(operationId = "checkPromoCode", summary = "Check a discount code before paying",
            description = "422 promo_code_invalid for any code that cannot be used; 422 amount_below_minimum when the"
                    + " discounted amount is known and below the currency's minimum charge; 429 too_many_attempts.")
    @PermissionsAllowed(value = CoreAccessCatalog.BILLING_MANAGE, permission = OrgPermission.class, params = ORG)
    public Uni<Response> checkPromo(@PathParam(ORG) String organizationId, @PathParam(PRODUCT) String product,
            @HeaderParam(IamIdentityAugmentor.DEV_EMAIL_HEADER) String devEmail, PromoCheckRequest body) {
        String email = IamIdentityAugmentor.callerOf(identity, devEmail, clientIdClaims).email();
        return ProductResponses.ok(() -> promos.check(organizationId, product, body == null ? null : body.code(),
                body == null ? null : body.offer(), email));
    }

    @POST
    @Path("/promo-codes/redeem")
    @Operation(operationId = "redeemPromoCode", summary = "Redeem a courtesy code: the plan for some months, no charge",
            description = "Body {code, offer}; offer is optional when the code grants one offer. Answers 201 with the"
                    + " plan in force. 422 promo_code_invalid for any code that cannot be redeemed here, discount"
                    + " codes included; 409 subscription_exists or plan_exists; 429 too_many_attempts.")
    @PermissionsAllowed(value = CoreAccessCatalog.BILLING_MANAGE, permission = OrgPermission.class, params = ORG)
    public Uni<Response> redeemPromo(@PathParam(ORG) String organizationId, @PathParam(PRODUCT) String product,
            @HeaderParam(IamIdentityAugmentor.DEV_EMAIL_HEADER) String devEmail, PromotionCodes.RedeemRequest body) {
        return ProductResponses.respond(() -> promos.redeem(organizationId, product, body, user(devEmail)),
                Response.Status.CREATED);
    }

    private String user(String devEmail) {
        Caller caller = IamIdentityAugmentor.callerOf(identity, devEmail, clientIdClaims);
        if (!caller.isUser() || caller.email() == null) {
            throw new ProductRefused(403, "user_token_required", "A person's token is required");
        }
        return caller.email();
    }
}
