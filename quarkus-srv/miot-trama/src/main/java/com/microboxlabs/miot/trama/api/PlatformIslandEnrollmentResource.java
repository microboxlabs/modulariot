package com.microboxlabs.miot.trama.api;

import com.microboxlabs.miot.core.auth.PlatformAuthorizer;
import com.microboxlabs.miot.trama.service.IslandService;
import io.quarkus.arc.properties.IfBuildProperty;
import io.smallrye.mutiny.Uni;
import jakarta.inject.Inject;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import org.eclipse.microprofile.openapi.annotations.Operation;
import org.eclipse.microprofile.openapi.annotations.security.SecurityRequirement;
import org.eclipse.microprofile.openapi.annotations.tags.Tag;

/** Enrollment tokens for islands Microboxlabs installs, for platform owners. */
@Path("/api/v1/platform/orgs/{slug}/trama/islands")
@Produces(MediaType.APPLICATION_JSON)
@Tag(name = "Platform — Trama islands", description = "Islands of every organization")
@SecurityRequirement(name = "oidc")
@IfBuildProperty(name = "miot.component.trama.enabled", stringValue = "true")
public class PlatformIslandEnrollmentResource {

    private final IslandService islands;
    private final PlatformAuthorizer authorizer;

    @Inject
    public PlatformIslandEnrollmentResource(IslandService islands, PlatformAuthorizer authorizer) {
        this.islands = islands;
        this.authorizer = authorizer;
    }

    @POST
    @Path("/{id}/enrollment")
    @Operation(operationId = "createManagedTramaIslandEnrollment",
            summary = "A new seven-day enrollment token for an island Microboxlabs installs")
    public Uni<Response> enrollment(@PathParam("slug") String slug, @PathParam("id") String id) {
        return PlatformOwner.run(authorizer, actor -> Response.status(Response.Status.CREATED)
                .entity(islands.managedEnrollment(slug, TramaResponses.id(id), actor)).build());
    }
}
