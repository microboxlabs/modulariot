package com.microboxlabs.miot.trama.api;

import static com.microboxlabs.miot.trama.api.TramaResponses.handle;
import static com.microboxlabs.miot.trama.api.TramaResponses.id;

import com.fasterxml.jackson.databind.JsonNode;
import com.microboxlabs.miot.core.api.OrgResourceSupport;
import com.microboxlabs.miot.core.auth.OrganizationContext;
import com.microboxlabs.miot.core.auth.TenantContext;
import com.microboxlabs.miot.core.iam.OrgPermission;
import com.microboxlabs.miot.core.permission.OrganizationRoleService;
import com.microboxlabs.miot.trama.access.TramaAccessCatalog;
import com.microboxlabs.miot.trama.dto.IslandApi;
import com.microboxlabs.miot.trama.service.IslandRefused;
import com.microboxlabs.miot.trama.service.IslandService;
import io.quarkus.arc.properties.IfBuildProperty;
import io.quarkus.security.Authenticated;
import io.quarkus.security.PermissionsAllowed;
import io.quarkus.security.identity.SecurityIdentity;
import io.smallrye.mutiny.Uni;
import jakarta.inject.Inject;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.DELETE;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.PUT;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.util.function.Supplier;
import org.eclipse.microprofile.openapi.annotations.Operation;
import org.eclipse.microprofile.openapi.annotations.security.SecurityRequirement;
import org.eclipse.microprofile.openapi.annotations.tags.Tag;

/**
 * The organization's Trama islands. Reading needs {@value TramaAccessCatalog#ISLANDS_VIEW}; every change needs
 * {@value TramaAccessCatalog#ISLANDS_MANAGE}. Owners and Admins hold both.
 */
@Path("/api/v1/orgs/{organizationId}/trama/islands")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
@Tag(name = "Trama — Islands", description = "Agents that run recipes in the organization's network")
@SecurityRequirement(name = "oidc")
@Authenticated
@IfBuildProperty(name = "miot.component.trama.enabled", stringValue = "true")
public class OrgIslandsResource extends OrgResourceSupport {

    private static final String ORG = "organizationId";
    private static final String ID = "id";

    private final IslandService islands;

    @Inject
    public OrgIslandsResource(TenantContext tenantContext, OrganizationContext organizationContext,
            OrganizationRoleService roleService, SecurityIdentity identity, IslandService islands) {
        super(tenantContext, organizationContext, roleService, identity);
        this.islands = islands;
    }

    @GET
    @Operation(operationId = "listTramaIslands", summary = "The organization's islands, newest first")
    @PermissionsAllowed(value = TramaAccessCatalog.ISLANDS_VIEW, permission = OrgPermission.class, params = ORG)
    public Uni<Response> list(@PathParam(ORG) String organizationId) {
        return run(organizationId, () -> Response.ok(new IslandApi.Items<>(islands.list(organizationId))).build());
    }

    @POST
    @Operation(operationId = "createTramaIsland",
            summary = "Add an island; an island the customer installs gets its enrollment token")
    @PermissionsAllowed(value = TramaAccessCatalog.ISLANDS_MANAGE, permission = OrgPermission.class, params = ORG)
    public Uni<Response> create(@PathParam(ORG) String organizationId, IslandApi.CreateIsland body) {
        String actor = actor();
        return run(organizationId, () -> Response.status(Response.Status.CREATED)
                .entity(islands.create(organizationId, body == null ? null : body.name(),
                        body == null ? null : body.placement(), actor))
                .build());
    }

    @GET
    @Path("/{id}")
    @Operation(operationId = "getTramaIsland", summary = "One island")
    @PermissionsAllowed(value = TramaAccessCatalog.ISLANDS_VIEW, permission = OrgPermission.class, params = ORG)
    public Uni<Response> get(@PathParam(ORG) String organizationId, @PathParam(ID) String id) {
        return run(organizationId, () -> Response.ok(islands.get(organizationId, id(id))).build());
    }

    @DELETE
    @Path("/{id}")
    @Operation(operationId = "deleteTramaIsland",
            summary = "Remove an island: revokes its key, disables its service account, closes its connection")
    @PermissionsAllowed(value = TramaAccessCatalog.ISLANDS_MANAGE, permission = OrgPermission.class, params = ORG)
    public Uni<Response> delete(@PathParam(ORG) String organizationId, @PathParam(ID) String id) {
        String actor = actor();
        return run(organizationId, () -> {
            islands.delete(organizationId, id(id), actor);
            return Response.noContent().build();
        });
    }

    @POST
    @Path("/{id}/enrollment")
    @Operation(operationId = "createTramaIslandEnrollment",
            summary = "A new one-hour enrollment token for an island the customer installs")
    @PermissionsAllowed(value = TramaAccessCatalog.ISLANDS_MANAGE, permission = OrgPermission.class, params = ORG)
    public Uni<Response> enrollment(@PathParam(ORG) String organizationId, @PathParam(ID) String id) {
        String actor = actor();
        return run(organizationId, () -> Response.status(Response.Status.CREATED)
                .entity(islands.enrollment(organizationId, id(id), actor)).build());
    }

    @GET
    @Path("/{id}/plan")
    @Operation(operationId = "getTramaIslandPlan", summary = "The island's current plan version")
    @PermissionsAllowed(value = TramaAccessCatalog.ISLANDS_VIEW, permission = OrgPermission.class, params = ORG)
    public Uni<Response> plan(@PathParam(ORG) String organizationId, @PathParam(ID) String id) {
        return run(organizationId, () -> Response.ok(islands.plan(organizationId, id(id))).build());
    }

    @PUT
    @Path("/{id}/plan")
    @Operation(operationId = "putTramaIslandPlan", summary = "Write a new plan version from {document}")
    @PermissionsAllowed(value = TramaAccessCatalog.ISLANDS_MANAGE, permission = OrgPermission.class, params = ORG)
    public Uni<Response> putPlan(@PathParam(ORG) String organizationId, @PathParam(ID) String id, JsonNode body) {
        String actor = actor();
        return run(organizationId, () -> {
            if (body == null || !body.isObject() || !body.has("document")) {
                throw IslandRefused.badRequest("invalid_plan", "El plan no es válido: falta document.");
            }
            return Response.ok(islands.putPlan(organizationId, id(id), body.get("document"), actor)).build();
        });
    }

    @POST
    @Path("/{id}/run-requests")
    @Operation(operationId = "requestTramaIslandRun",
            summary = "Ask the island to run a recipe of its plan once; writes a new plan version")
    @PermissionsAllowed(value = TramaAccessCatalog.ISLANDS_MANAGE, permission = OrgPermission.class, params = ORG)
    public Uni<Response> requestRun(@PathParam(ORG) String organizationId, @PathParam(ID) String id,
            IslandApi.RunRequest body) {
        String actor = actor();
        return run(organizationId, () -> Response.accepted(islands.requestRun(organizationId, id(id),
                body == null ? null : body.recipe(), actor)).build());
    }

    @PUT
    @Path("/{id}/connections/{name}")
    @Operation(operationId = "putTramaIslandConnection",
            summary = "Store a connection sealed with the island's encryption key")
    @PermissionsAllowed(value = TramaAccessCatalog.ISLANDS_MANAGE, permission = OrgPermission.class, params = ORG)
    public Uni<Response> putConnection(@PathParam(ORG) String organizationId, @PathParam(ID) String id,
            @PathParam("name") String name, IslandApi.SealedConnection body) {
        String actor = actor();
        return run(organizationId, () -> {
            islands.putConnection(organizationId, id(id), name, body, actor);
            return Response.noContent().build();
        });
    }

    @DELETE
    @Path("/{id}/connections/{name}")
    @Operation(operationId = "deleteTramaIslandConnection", summary = "Remove a sealed connection")
    @PermissionsAllowed(value = TramaAccessCatalog.ISLANDS_MANAGE, permission = OrgPermission.class, params = ORG)
    public Uni<Response> deleteConnection(@PathParam(ORG) String organizationId, @PathParam(ID) String id,
            @PathParam("name") String name) {
        String actor = actor();
        return run(organizationId, () -> {
            islands.deleteConnection(organizationId, id(id), name, actor);
            return Response.noContent().build();
        });
    }

    @PUT
    @Path("/{id}/board-server")
    @Operation(operationId = "putTramaIslandBoardServer",
            summary = "Store the board-server credential sealed with the island's encryption key")
    @PermissionsAllowed(value = TramaAccessCatalog.ISLANDS_MANAGE, permission = OrgPermission.class, params = ORG)
    public Uni<Response> putBoardServer(@PathParam(ORG) String organizationId, @PathParam(ID) String id,
            IslandApi.SealedBoardServer body) {
        String actor = actor();
        return run(organizationId, () -> {
            islands.putBoardServer(organizationId, id(id), body, actor);
            return Response.noContent().build();
        });
    }

    @DELETE
    @Path("/{id}/board-server")
    @Operation(operationId = "deleteTramaIslandBoardServer", summary = "Remove the board-server credential")
    @PermissionsAllowed(value = TramaAccessCatalog.ISLANDS_MANAGE, permission = OrgPermission.class, params = ORG)
    public Uni<Response> deleteBoardServer(@PathParam(ORG) String organizationId, @PathParam(ID) String id) {
        String actor = actor();
        return run(organizationId, () -> {
            islands.deleteBoardServer(organizationId, id(id), actor);
            return Response.noContent().build();
        });
    }

    @GET
    @Path("/{id}/runs")
    @Operation(operationId = "listTramaIslandRuns", summary = "The island's runs, newest first")
    @PermissionsAllowed(value = TramaAccessCatalog.ISLANDS_VIEW, permission = OrgPermission.class, params = ORG)
    public Uni<Response> runs(@PathParam(ORG) String organizationId, @PathParam(ID) String id,
            @QueryParam("limit") String limit, @QueryParam("before") String before) {
        return run(organizationId, () -> Response.ok(new IslandApi.Items<>(islands.runs(organizationId, id(id),
                TramaResponses.integer(limit, "limit"), TramaResponses.instant(before, "before")))).build());
    }

    @POST
    @Path("/{id}/restart")
    @Operation(operationId = "restartTramaIsland", summary = "Send the restart command to a connected island")
    @PermissionsAllowed(value = TramaAccessCatalog.ISLANDS_MANAGE, permission = OrgPermission.class, params = ORG)
    public Uni<Response> restart(@PathParam(ORG) String organizationId, @PathParam(ID) String id) {
        String actor = actor();
        return run(organizationId, () -> {
            islands.restart(organizationId, id(id), actor);
            return Response.accepted().build();
        });
    }

    /** The organization in the path must be the one the request entered. */
    private Uni<Response> run(String organizationId, Supplier<Response> action) {
        tenantCode(organizationId);
        return work(() -> handle(action));
    }
}
