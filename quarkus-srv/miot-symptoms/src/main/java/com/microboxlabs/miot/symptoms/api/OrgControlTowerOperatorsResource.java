package com.microboxlabs.miot.symptoms.api;

import io.quarkus.security.PermissionsAllowed;
import com.microboxlabs.miot.symptoms.access.ControlTowerAccessCatalog;
import com.microboxlabs.miot.core.iam.OrgPermission;
import com.microboxlabs.miot.core.auth.OrganizationContext;
import com.microboxlabs.miot.core.auth.TenantContext;
import com.microboxlabs.miot.core.permission.OrganizationRoleService;
import com.microboxlabs.miot.symptoms.service.OperatorService;
import io.quarkus.arc.properties.IfBuildProperty;
import io.quarkus.security.Authenticated;
import io.quarkus.security.identity.SecurityIdentity;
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

/** The organization's operators in the control tower now. {@link OperatorPresenceFilter} notes when each uses it. */
@Path("/api/v1/orgs/{organizationId}/control-tower/operators")
@Produces(MediaType.APPLICATION_JSON)
@Tag(name = "Control Tower — Operators", description = "Who is connected and who is treating a case")
@SecurityRequirement(name = "oidc")
@Authenticated
@IfBuildProperty(name = "miot.component.symptoms.enabled", stringValue = "true")
public class OrgControlTowerOperatorsResource extends ControlTowerResourceSupport {

    private final OperatorService operators;

    @Inject
    public OrgControlTowerOperatorsResource(
            TenantContext tenantContext,
            OrganizationContext organizationContext,
            OrganizationRoleService roleService,
            SecurityIdentity identity,
            OperatorService operators) {
        super(tenantContext, organizationContext, roleService, identity);
        this.operators = operators;
    }

    @GET
    @Operation(operationId = "listOperators",
            summary = "Operators who used the control tower in the last 7 days, with their state and the case they "
                    + "are treating")
    @PermissionsAllowed(value = ControlTowerAccessCatalog.VIEW, permission = OrgPermission.class,
            params = "organizationId")
    public Uni<Response> list(@PathParam("organizationId") String organizationId) {
        String tenant = tenantCode(organizationId);
        return work(() -> Response.ok(operators.list(tenant)).build());
    }
}
