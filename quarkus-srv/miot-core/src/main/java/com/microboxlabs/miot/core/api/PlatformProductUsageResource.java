package com.microboxlabs.miot.core.api;

import com.microboxlabs.miot.core.auth.PlatformAuthorizer;
import com.microboxlabs.miot.core.usage.ProductUsage;
import io.smallrye.mutiny.Uni;
import jakarta.inject.Inject;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import org.eclipse.microprofile.openapi.annotations.Operation;
import org.eclipse.microprofile.openapi.annotations.security.SecurityRequirement;
import org.eclipse.microprofile.openapi.annotations.tags.Tag;

/** Platform owners read the Trama usage counters of every organization. */
@Path("/api/v1/platform/products/trama/usage")
@Produces(MediaType.APPLICATION_JSON)
@Tag(name = "Product usage")
@SecurityRequirement(name = "oidc")
public class PlatformProductUsageResource {

    private final PlatformAuthorizer authorizer;
    private final ProductUsage usage;

    @Inject
    public PlatformProductUsageResource(PlatformAuthorizer authorizer, ProductUsage usage) {
        this.authorizer = authorizer;
        this.usage = usage;
    }

    @GET
    @Operation(operationId = "readTramaUsage",
            summary = "Per organization, the latest report of each user and installation between from and to",
            description = "from and to are UTC dates, both included. Defaults: the last 30 days. 366 days at most.")
    public Uni<Response> read(@QueryParam("from") String from, @QueryParam("to") String to) {
        return authorizer.requirePlatformOwner()
                .flatMap(ignored -> usage.read(from, to))
                .map(view -> Response.ok(view).build())
                .onFailure(ProductUsage.Refused.class)
                .recoverWithItem(e -> OrgProductUsageResource.refused((ProductUsage.Refused) e));
    }
}
