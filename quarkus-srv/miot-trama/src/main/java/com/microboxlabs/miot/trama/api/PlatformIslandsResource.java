package com.microboxlabs.miot.trama.api;

import com.microboxlabs.miot.core.auth.PlatformAuthorizer;
import com.microboxlabs.miot.trama.dto.IslandApi;
import com.microboxlabs.miot.trama.service.IslandService;
import io.quarkus.arc.properties.IfBuildProperty;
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

/** Islands of every organization, for platform owners. */
@Path("/api/v1/platform/trama/islands")
@Produces(MediaType.APPLICATION_JSON)
@Tag(name = "Platform — Trama islands", description = "Islands of every organization")
@SecurityRequirement(name = "oidc")
@IfBuildProperty(name = "miot.component.trama.enabled", stringValue = "true")
public class PlatformIslandsResource {

    private final IslandService islands;
    private final PlatformAuthorizer authorizer;

    @Inject
    public PlatformIslandsResource(IslandService islands, PlatformAuthorizer authorizer) {
        this.islands = islands;
        this.authorizer = authorizer;
    }

    @GET
    @Operation(operationId = "listPlatformTramaIslands",
            summary = "Islands of every organization, newest first; filter by placement and status")
    public Uni<Response> list(@QueryParam("placement") String placement, @QueryParam("status") String status) {
        return PlatformOwner.run(authorizer, actor -> Response.ok(new IslandApi.Items<>(
                islands.platformList(blankToNull(placement), blankToNull(status)))).build());
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }
}
