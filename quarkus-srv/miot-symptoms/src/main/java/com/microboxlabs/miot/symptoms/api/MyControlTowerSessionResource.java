package com.microboxlabs.miot.symptoms.api;

import com.microboxlabs.miot.core.auth.OrganizationAccess;
import com.microboxlabs.miot.symptoms.service.OperatorService;
import io.quarkus.arc.properties.IfBuildProperty;
import io.quarkus.security.Authenticated;
import io.quarkus.security.identity.SecurityIdentity;
import io.smallrye.common.annotation.Blocking;
import jakarta.inject.Inject;
import jakarta.ws.rs.DELETE;
import jakarta.ws.rs.Path;
import org.eclipse.microprofile.openapi.annotations.Operation;
import org.eclipse.microprofile.openapi.annotations.security.SecurityRequirement;
import org.eclipse.microprofile.openapi.annotations.tags.Tag;

/** The caller's session as an operator, in every organization. */
@Path("/api/v1/me/control-tower/session")
@Tag(name = "Control Tower — Operators", description = "Who is connected and who is treating a case")
@SecurityRequirement(name = "oidc")
@Authenticated
@IfBuildProperty(name = "miot.component.symptoms.enabled", stringValue = "true")
public class MyControlTowerSessionResource {

    private final SecurityIdentity identity;
    private final OperatorService operators;

    @Inject
    public MyControlTowerSessionResource(SecurityIdentity identity, OperatorService operators) {
        this.identity = identity;
        this.operators = operators;
    }

    @DELETE
    @Blocking
    @Operation(operationId = "endMyControlTowerSession", summary = "Mark the caller as signed out")
    public void end() {
        String email = OrganizationAccess.email(identity);
        if (email != null) {
            operators.signedOut(email);
        }
    }
}
