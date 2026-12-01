package com.microboxlabs.miot.core.api;

import com.microboxlabs.miot.core.iam.SelfServiceOrganizations;
import com.microboxlabs.miot.core.model.OrganizationSlugs;
import io.quarkus.security.Authenticated;
import io.quarkus.security.identity.SecurityIdentity;
import io.smallrye.mutiny.Uni;
import jakarta.inject.Inject;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.util.Map;
import org.eclipse.microprofile.openapi.annotations.Operation;
import org.eclipse.microprofile.openapi.annotations.security.SecurityRequirement;
import org.eclipse.microprofile.openapi.annotations.tags.Tag;

/** A signed-in person creates their own organization. Errors carry {@code {"error", "code"}}. */
@Path("/api/v1/me/organizations")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
@Tag(name = "Me", description = "Current user scopes and organization memberships")
@SecurityRequirement(name = "oidc")
@Authenticated
public class MyOrganizationsResource {

    public record CreateRequest(String slug, String name) {
    }

    private final SelfServiceOrganizations organizations;
    private final SecurityIdentity identity;

    @Inject
    public MyOrganizationsResource(SelfServiceOrganizations organizations, SecurityIdentity identity) {
        this.organizations = organizations;
        this.identity = identity;
    }

    @POST
    @Operation(operationId = "createMyOrganization", summary = "Create an organization owned by the caller",
            description = "Needs a user token with a verified email. One per person.")
    public Uni<Response> create(CreateRequest body) {
        return Uni.createFrom().deferred(() -> organizations.create(SelfServiceOrganizations.person(identity),
                        body == null ? null : body.slug(), body == null ? null : body.name()))
                .map(created -> Response.status(Response.Status.CREATED).entity(created).build())
                .onFailure(MyOrganizationsResource::refusal)
                .recoverWithItem(MyOrganizationsResource::response);
    }

    private static boolean refusal(Throwable e) {
        return e instanceof SelfServiceOrganizations.Refused || e instanceof OrganizationSlugs.Refused;
    }

    private static Response response(Throwable e) {
        int status;
        String code;
        if (e instanceof SelfServiceOrganizations.Refused r) {
            status = r.status();
            code = r.code();
        } else {
            code = ((OrganizationSlugs.Refused) e).code();
            status = OrganizationSlugs.TAKEN.equals(code) ? 409 : 400;
        }
        return Response.status(status).type(MediaType.APPLICATION_JSON)
                .entity(Map.of("error", String.valueOf(e.getMessage()), "code", code)).build();
    }
}
