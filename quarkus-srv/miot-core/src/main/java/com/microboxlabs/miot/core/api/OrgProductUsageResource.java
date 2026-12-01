package com.microboxlabs.miot.core.api;

import com.microboxlabs.miot.core.iam.CoreAccessCatalog;
import com.microboxlabs.miot.core.iam.IamIdentityAugmentor;
import com.microboxlabs.miot.core.iam.OrgPermission;
import com.microboxlabs.miot.core.usage.ProductUsage;
import io.quarkus.security.Authenticated;
import io.quarkus.security.PermissionsAllowed;
import io.quarkus.security.identity.SecurityIdentity;
import io.smallrye.mutiny.Uni;
import jakarta.inject.Inject;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.HeaderParam;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.util.List;
import java.util.Map;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import org.eclipse.microprofile.openapi.annotations.Operation;
import org.eclipse.microprofile.openapi.annotations.security.SecurityRequirement;
import org.eclipse.microprofile.openapi.annotations.tags.Tag;

/** A member's Trama installation reports its usage counters. Errors carry {@code {"error", "code"}}. */
@Path("/api/v1/orgs/{organizationId}/products/trama/usage")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
@Tag(name = "Product usage", description = "Usage counters reported by products")
@SecurityRequirement(name = "oidc")
@Authenticated
public class OrgProductUsageResource {

    private static final String ORG = "organizationId";

    private final ProductUsage usage;
    private final SecurityIdentity identity;
    private final List<String> clientIdClaims;

    @Inject
    public OrgProductUsageResource(ProductUsage usage, SecurityIdentity identity,
            @ConfigProperty(name = "miot.auth.client-id-claims", defaultValue = "aud,azp")
            List<String> clientIdClaims) {
        this.usage = usage;
        this.identity = identity;
        this.clientIdClaims = clientIdClaims;
    }

    @POST
    @Operation(operationId = "reportTramaUsage", summary = "Store the caller's Trama usage counters for today",
            description = "Only integer counters under known keys are stored; other keys are dropped.")
    @PermissionsAllowed(value = CoreAccessCatalog.ORG_READ, permission = OrgPermission.class, params = ORG)
    public Uni<Response> report(@PathParam(ORG) String organizationId,
            @HeaderParam(IamIdentityAugmentor.DEV_EMAIL_HEADER) String devEmail, String body) {
        return Uni.createFrom().deferred(() -> usage.store(organizationId,
                        IamIdentityAugmentor.callerOf(identity, devEmail, clientIdClaims), body))
                .map(ignored -> Response.noContent().build())
                .onFailure(ProductUsage.Refused.class)
                .recoverWithItem(OrgProductUsageResource::refused);
    }

    static Response refused(Throwable failure) {
        ProductUsage.Refused e = (ProductUsage.Refused) failure;
        return Response.status(e.status()).type(MediaType.APPLICATION_JSON)
                .entity(Map.of("error", String.valueOf(e.getMessage()), "code", e.code())).build();
    }
}
