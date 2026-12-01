package com.microboxlabs.miot.core.api;

import com.microboxlabs.miot.core.iam.CoreAccessCatalog;
import com.microboxlabs.miot.core.iam.OrgPermission;
import com.microboxlabs.miot.core.product.ProductPlans;
import io.quarkus.security.Authenticated;
import io.quarkus.security.PermissionsAllowed;
import io.smallrye.mutiny.Uni;
import jakarta.inject.Inject;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import org.eclipse.microprofile.openapi.annotations.Operation;
import org.eclipse.microprofile.openapi.annotations.security.SecurityRequirement;
import org.eclipse.microprofile.openapi.annotations.tags.Tag;

/** The organization's tier of a product and what it allows. Only platform owners change it. */
@Path("/api/v1/orgs/{organizationId}/products/{product}/plan")
@Produces(MediaType.APPLICATION_JSON)
@Tag(name = "Product Plans", description = "Per-organization product tiers")
@SecurityRequirement(name = "oidc")
@Authenticated
public class OrgProductPlanResource {

    private static final String ORG = "organizationId";

    private final ProductPlans plans;

    @Inject
    public OrgProductPlanResource(ProductPlans plans) {
        this.plans = plans;
    }

    @GET
    @Operation(operationId = "getProductPlan",
            summary = "The organization's plan of a product, its limits and features; FREE when none is in force")
    @PermissionsAllowed(value = CoreAccessCatalog.ORG_READ, permission = OrgPermission.class, params = ORG)
    public Uni<Response> get(@PathParam(ORG) String organizationId, @PathParam("product") String product) {
        return IamResponses.ok(() -> plans.current(organizationId, product));
    }
}
