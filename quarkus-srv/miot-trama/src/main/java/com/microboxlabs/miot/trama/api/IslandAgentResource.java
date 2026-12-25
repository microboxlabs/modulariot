package com.microboxlabs.miot.trama.api;

import static com.microboxlabs.miot.trama.api.TramaResponses.onWorker;

import com.fasterxml.jackson.databind.JsonNode;
import com.microboxlabs.miot.core.iam.Caller;
import com.microboxlabs.miot.core.iam.IamIdentityAugmentor;
import com.microboxlabs.miot.trama.dto.IslandApi;
import com.microboxlabs.miot.trama.service.IslandRefused;
import com.microboxlabs.miot.trama.service.IslandService;
import io.quarkus.arc.properties.IfBuildProperty;
import io.quarkus.security.Authenticated;
import io.quarkus.security.identity.SecurityIdentity;
import io.smallrye.mutiny.Uni;
import jakarta.annotation.security.PermitAll;
import jakarta.inject.Inject;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import org.eclipse.microprofile.openapi.annotations.Operation;
import org.eclipse.microprofile.openapi.annotations.tags.Tag;

/**
 * Endpoints the island agent calls. Enrollment takes a one-time token and no identity; the rest take the island's
 * EdDSA JWT.
 */
@Path("/api/v1/trama/islands")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
@Tag(name = "Trama — Island agent", description = "Enrollment and run reports of island agents")
@IfBuildProperty(name = "miot.component.trama.enabled", stringValue = "true")
public class IslandAgentResource {

    private final IslandService islands;
    private final SecurityIdentity identity;

    @Inject
    public IslandAgentResource(IslandService islands, SecurityIdentity identity) {
        this.islands = islands;
        this.identity = identity;
    }

    @POST
    @Path("/enroll")
    @PermitAll
    @Operation(operationId = "enrollTramaIsland",
            summary = "Enroll an island with its one-time token and public keys")
    public Uni<Response> enroll(IslandApi.Enroll body) {
        return onWorker(() -> Response.ok(islands.enroll(body)).build());
    }

    @POST
    @Path("/runs")
    @Authenticated
    @Operation(operationId = "reportTramaIslandRuns", summary = "Store run reports; a run id already stored is skipped")
    public Uni<Response> runs(JsonNode body) {
        Caller caller = IamIdentityAugmentor.serviceAccountOf(identity);
        return onWorker(() -> {
            if (caller == null) {
                throw new IslandRefused(403, "island_required", "Solo una isla informa ejecuciones.");
            }
            islands.reportRuns(caller.serviceAccountId(), body);
            return Response.noContent().build();
        });
    }
}
