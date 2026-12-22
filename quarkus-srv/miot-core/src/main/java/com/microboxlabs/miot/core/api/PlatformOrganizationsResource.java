package com.microboxlabs.miot.core.api;

import com.microboxlabs.miot.core.iam.model.IamProjectionChange;
import com.microboxlabs.miot.core.iam.NativeMembershipMigration;
import com.microboxlabs.miot.core.iam.SelfServiceOrganizations;
import com.microboxlabs.miot.core.api.dto.CreateRootOrganizationRequest;
import com.microboxlabs.miot.core.api.dto.OrganizationDto;
import com.microboxlabs.miot.core.api.dto.OrganizationRoleDto;
import com.microboxlabs.miot.core.api.dto.SetOrganizationRoleRequest;
import com.microboxlabs.miot.core.auth.PlatformAuthorizer;
import com.microboxlabs.miot.core.auth0.Auth0Management;
import com.microboxlabs.miot.core.model.Organization;
import com.microboxlabs.miot.core.model.OrganizationSlugs;
import com.microboxlabs.miot.core.permission.OrganizationRoleService;
import com.microboxlabs.miot.core.product.ProductPlans;
import com.microboxlabs.miot.core.tax.ActiveTaxIdValidator;
import com.microboxlabs.miot.core.tax.TaxIdValidator;
import com.microboxlabs.miot.core.tax.TaxIdValidator.InvalidTaxIdException;
import io.quarkus.hibernate.reactive.panache.Panache;
import io.smallrye.mutiny.Uni;
import jakarta.inject.Inject;
import jakarta.ws.rs.BadRequestException;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.PUT;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import org.eclipse.microprofile.openapi.annotations.Operation;
import org.eclipse.microprofile.openapi.annotations.security.SecurityRequirement;
import org.eclipse.microprofile.openapi.annotations.tags.Tag;
import org.jboss.logging.Logger;

/**
 * Platform owners create top-level organizations and assign their roles. This is how an organization gets its
 * first owner: nobody belongs to it until a role is assigned.
 */
@Path("/api/v1/platform/orgs")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
@Tag(name = "Platform Organizations")
@SecurityRequirement(name = "oidc")
public class PlatformOrganizationsResource {

    private static final Logger LOG = Logger.getLogger(PlatformOrganizationsResource.class);

    /** One organization in the platform-wide list. {@code parentSlug} is null for a top-level organization. */
    public record PlatformOrganizationView(String slug, String name, String displayName, String tenantClientId,
            String taxId, String parentSlug) {
    }

    public record ProjectionView(Long id, String kind, String subject, String status, int attempts, String lastError,
            Instant createdAt, Instant updatedAt) {
    }

    private final PlatformAuthorizer authorizer;
    private final OrganizationRoleService roles;
    private final TaxIdValidator taxIdValidator;
    private final Auth0Management auth0;
    private final NativeMembershipMigration migration;
    private final ProductPlans plans;

    @Inject
    public PlatformOrganizationsResource(PlatformAuthorizer authorizer, OrganizationRoleService roles,
            @ActiveTaxIdValidator TaxIdValidator taxIdValidator, Auth0Management auth0,
            NativeMembershipMigration migration, ProductPlans plans) {
        this.authorizer = authorizer;
        this.roles = roles;
        this.taxIdValidator = taxIdValidator;
        this.auth0 = auth0;
        this.migration = migration;
        this.plans = plans;
    }

    /**
     * Without {@code tenantClientId}, creates the organization's Auth0 M2M application and uses its client id. The
     * application is deleted again if the organization cannot be saved. 409 when the slug, or the client id, is
     * already used by a top-level organization; 502 when Auth0 refuses.
     */
    @POST
    @Operation(summary = "Create a top-level organization")
    public Uni<Response> create(CreateRootOrganizationRequest body) {
        return authorizer.requirePlatformOwner()
                .map(ignored -> newOrganization(body))
                .flatMap(organization -> Panache.withSession(() -> requireUnused(organization))
                        .flatMap(ignored -> organization.tenantClientId != null
                                ? save(organization)
                                : provisionAndSave(organization)))
                .map(created -> Response.status(Response.Status.CREATED)
                        .entity(OrganizationDto.from(created))
                        .build());
    }

    private Uni<Organization> provisionAndSave(Organization organization) {
        if (!auth0.configured() || auth0.audience().isEmpty()) {
            return Uni.createFrom().failure(new BadRequestException(
                    "tenantClientId is required: Auth0 management or the GPS audience is not configured"));
        }
        return auth0.createM2mClient(organization.slug, organization.name)
                .onFailure().transform(e -> auth0Refused(organization.slug, e))
                .flatMap(client -> {
                    organization.tenantClientId = client.clientId();
                    return save(organization).onFailure().call(e -> auth0.deleteClient(client.clientId())
                            .onFailure().recoverWithNull());
                });
    }

    private static WebApplicationException auth0Refused(String slug, Throwable e) {
        // Only Auth0's own answer is shown: a connection error can name internal hosts.
        String message = e instanceof Auth0Management.RefusedException refused
                ? "Auth0 refused the request (" + refused.reason() + ")"
                : "The Auth0 application could not be created";
        LOG.warnf(e, "Auth0 application for organization %s could not be created", slug);
        return new WebApplicationException(message, e, Response.status(Response.Status.BAD_GATEWAY)
                .type(MediaType.APPLICATION_JSON)
                .entity(Map.of("error", message))
                .build());
    }

    @SuppressWarnings("java:S1612") // PanacheEntityBase::persist is ambiguous with Reactive Panache overloads.
    private static Uni<Organization> save(Organization organization) {
        return Panache.withTransaction(() -> requireUnused(organization)
                .flatMap(ignored -> organization.<Organization>persistAndFlush()));
    }

    private static Uni<Void> requireUnused(Organization organization) {
        return Organization.slugTaken(organization.slug).flatMap(taken -> {
            if (Boolean.TRUE.equals(taken)) {
                return conflict("Slug already in use: " + organization.slug);
            }
            if (organization.tenantClientId == null) {
                return Uni.createFrom().voidItem();
            }
            return Organization.findTopLevelByClientId(organization.tenantClientId).flatMap(owner -> owner == null
                    ? Uni.createFrom().voidItem()
                    : conflict("Client id already used by organization: " + owner.slug));
        });
    }

    private static Uni<Void> conflict(String message) {
        return Uni.createFrom().failure(new WebApplicationException(message, Response.Status.CONFLICT));
    }

    @GET
    @Operation(summary = "List every active organization")
    public Uni<List<PlatformOrganizationView>> list() {
        return authorizer.requirePlatformOwner()
                .flatMap(ignored -> Panache.withSession(Organization::listAllActiveWithParent))
                .map(organizations -> organizations.stream().map(this::view).toList());
    }

    private PlatformOrganizationView view(Organization org) {
        return new PlatformOrganizationView(org.slug, org.name, org.displayName, org.tenantClientId, org.taxId,
                org.parent == null ? null : org.parent.slug);
    }

    @GET
    @Path("/{slug}/roles/{roleCode}")
    @Operation(summary = "Get an organization role's assignees")
    public Uni<OrganizationRoleDto> getRole(@PathParam("slug") String slug, @PathParam("roleCode") String roleCode) {
        return authorizer.requirePlatformOwner().flatMap(ignored -> roles.getAsPlatform(slug, roleCode));
    }

    @PUT
    @Path("/{slug}/roles/{roleCode}")
    @Operation(summary = "Replace an organization role's assignees")
    public Uni<OrganizationRoleDto> replaceRole(@PathParam("slug") String slug,
            @PathParam("roleCode") String roleCode, SetOrganizationRoleRequest request) {
        return authorizer.requirePlatformOwner()
                .flatMap(actor -> roles.replaceAsPlatform(slug, roleCode, request, actor));
    }

    @GET
    @Path("/{slug}/products/{product}/plan")
    @Operation(summary = "An organization's plan of a product in force; a sub-account answers its parent's",
            description = "404 unknown organization or product. Never adds the caller to the organization.")
    public Uni<Response> getProductPlan(@PathParam("slug") String slug, @PathParam("product") String product) {
        return authorizer.requirePlatformOwner()
                .flatMap(actor -> ProductResponses.ok(() -> plans.current(slug, product)));
    }

    @PUT
    @Path("/{slug}/products/{product}/plan")
    @Operation(summary = "Set a top-level organization's plan of a product",
            description = "Body {offer, source, validUntil}. 400 bad values, 404 unknown organization, product or"
                    + " offer, 409 a sub-account.")
    public Uni<Response> setProductPlan(@PathParam("slug") String slug, @PathParam("product") String product,
            ProductPlans.SetPlanRequest body) {
        return authorizer.requirePlatformOwner()
                .flatMap(actor -> ProductResponses.ok(() -> plans.set(slug, product, body, actor)));
    }

    @POST
    @Path("/native-migration")
    @Consumes(MediaType.WILDCARD)
    @Operation(summary = "Move every organization still on Alfresco membership onto memberships now; it also runs"
            + " on its own every 30 minutes")
    public Uni<List<NativeMembershipMigration.Migrated>> migrateToNative() {
        return authorizer.requirePlatformOwner().flatMap(actor -> migration.migrateAll());
    }

    @GET
    @Path("/{slug}/alfresco-projection")
    @Operation(summary = "The latest changes sent, or waiting to be sent, to the organization's Alfresco group")
    public Uni<Response> projection(@PathParam("slug") String slug) {
        return authorizer.requirePlatformOwner().flatMap(actor -> IamResponses.ok(() -> Panache.withSession(
                () -> Organization.findBySlug(slug).flatMap(org -> {
                    if (org == null) {
                        throw new NoSuchElementException("Organization not found: " + slug);
                    }
                    return IamProjectionChange.forOrganization(org.id, 100).map(rows -> rows.stream()
                            .map(c -> new ProjectionView(c.id, c.kind, c.subject, c.status, c.attempts, c.lastError,
                                    c.createdAt, c.updatedAt)).toList());
                }))));
    }

    private Organization newOrganization(CreateRootOrganizationRequest body) {
        if (body == null) {
            throw new BadRequestException("Request body is required");
        }
        String slug;
        try {
            slug = OrganizationSlugs.valid(body.slug());
        } catch (OrganizationSlugs.Refused e) {
            throw new BadRequestException(e.getMessage());
        }
        if (isBlank(body.name())) {
            throw new BadRequestException("name is required");
        }
        // Tenant codes starting with "_" are reserved for the platform (e.g. its email sender).
        if (!isBlank(body.tenantClientId()) && auth0.isManagementClient(body.tenantClientId().trim())) {
            throw new BadRequestException("tenantClientId may not be the platform's Auth0 management application");
        }
        if (!isBlank(body.tenantClientId()) && body.tenantClientId().trim().startsWith("_")) {
            throw new BadRequestException("tenantClientId may not start with _");
        }
        if (!isBlank(body.tenantClientId()) && SelfServiceOrganizations.generated(body.tenantClientId().trim())) {
            throw new BadRequestException("tenantClientId may not start with " + SelfServiceOrganizations.TENANT_PREFIX);
        }
        Organization organization = new Organization();
        organization.slug = slug;
        organization.name = body.name().trim();
        organization.displayName = isBlank(body.displayName()) ? organization.name : body.displayName().trim();
        organization.tenantClientId = isBlank(body.tenantClientId()) ? null : body.tenantClientId().trim();
        organization.alfrescoGroupId = isBlank(body.alfrescoGroupId()) ? null : body.alfrescoGroupId().trim();
        // NativeMembershipMigration imports an existing group's people, then marks the organization NATIVE.
        organization.membershipSource = organization.alfrescoGroupId == null ? "NATIVE" : "ALFRESCO";
        organization.taxId = isBlank(body.taxId()) ? null : normalizeTaxId(body.taxId());
        organization.active = true;
        return organization;
    }

    private String normalizeTaxId(String taxId) {
        try {
            return taxIdValidator.normalize(taxId);
        } catch (InvalidTaxIdException e) {
            throw new BadRequestException("Invalid tax id: " + e.getMessage());
        }
    }

    private static boolean isBlank(String value) {
        return value == null || value.isBlank();
    }
}
