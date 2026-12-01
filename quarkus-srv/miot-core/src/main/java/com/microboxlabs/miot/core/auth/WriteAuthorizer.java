package com.microboxlabs.miot.core.auth;

import com.microboxlabs.miot.core.iam.AccessEvaluator;
import com.microboxlabs.miot.core.iam.Caller;
import com.microboxlabs.miot.core.model.Organization;
import io.smallrye.mutiny.Uni;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.ws.rs.ForbiddenException;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.util.Map;

/**
 * Authorizes settings writes on an organization. The permission is checked on the top-level organization, so an
 * Admin of the account can change its sub-accounts and a member of one sub-account cannot change another.
 */
@ApplicationScoped
public class WriteAuthorizer {

    public static final String TAX_ID_REQUIRES_PLATFORM_REVIEW = "tax_id_requires_platform_review";

    private final OrganizationContext organizationContext;
    private final AccessEvaluator evaluator;
    private final PlatformAuthorizer platform;

    @Inject
    public WriteAuthorizer(OrganizationContext organizationContext, AccessEvaluator evaluator,
            PlatformAuthorizer platform) {
        this.organizationContext = organizationContext;
        this.evaluator = evaluator;
        this.platform = platform;
    }

    /**
     * Fails with {@link ForbiddenException} unless the caller holds {@code permission} on the top-level
     * organization of {@code target}. Needs an open session.
     */
    public Uni<Void> require(Organization target, String permission) {
        if (target == null) {
            return Uni.createFrom().failure(new ForbiddenException("Organization not found"));
        }
        String email = organizationContext.getUserEmail();
        if (email == null) {
            return Uni.createFrom().failure(new ForbiddenException(
                    "Cannot resolve caller identity for write authorization"));
        }
        return evaluator.root(target).flatMap(root -> evaluator.evaluate(root, Caller.user(email)))
                .flatMap(access -> access.can(permission)
                        ? Uni.createFrom().voidItem()
                        : Uni.createFrom().failure(new ForbiddenException("Permission required: " + permission)));
    }

    /**
     * A tax id becomes the data filter of the organization, so in a self-service tree only a platform owner may set
     * or change one. Answers 403 with {@value #TAX_ID_REQUIRES_PLATFORM_REVIEW}. Needs an open session.
     */
    public Uni<Void> requireTaxIdWrite(Organization target) {
        return evaluator.root(target).flatMap(root -> Organization.SELF_SERVICE.equals(root.origin)
                ? requirePlatformOwnerForTaxId()
                : Uni.createFrom().voidItem());
    }

    private Uni<Void> requirePlatformOwnerForTaxId() {
        return platform.isPlatformOwner(platform.callerEmail()).flatMap(owner -> Boolean.TRUE.equals(owner)
                ? Uni.createFrom().voidItem()
                : Uni.createFrom().failure(taxIdRefused()));
    }

    private static WebApplicationException taxIdRefused() {
        return new ForbiddenException(Response.status(Response.Status.FORBIDDEN).type(MediaType.APPLICATION_JSON)
                .entity(Map.of("error", "Only a platform owner can set the tax id of a self-service organization",
                        "code", TAX_ID_REQUIRES_PLATFORM_REVIEW))
                .build());
    }
}
