package com.microboxlabs.miot.core.api;

import com.microboxlabs.miot.core.iam.IamIdentityAugmentor;
import com.microboxlabs.miot.core.api.dto.OrganizationScopeDto;
import com.microboxlabs.miot.core.auth.PlatformAuthorizer;
import com.microboxlabs.miot.core.auth.PlatformScope;
import com.microboxlabs.miot.core.auth.VerifiedEmail;
import com.microboxlabs.miot.core.iam.AccessEvaluator;
import com.microboxlabs.miot.core.iam.Caller;
import com.microboxlabs.miot.core.iam.DomainMembership;
import com.microboxlabs.miot.core.iam.TokenRoles;
import com.microboxlabs.miot.core.iam.IamDirectory;
import com.microboxlabs.miot.core.iam.model.IamUser;
import com.microboxlabs.miot.core.model.Organization;
import com.microboxlabs.miot.core.model.OrganizationModule;
import com.microboxlabs.miot.core.permission.OrganizationRoleService;
import io.quarkus.hibernate.reactive.panache.Panache;
import io.quarkus.panache.common.Parameters;
import io.quarkus.security.identity.SecurityIdentity;
import io.smallrye.mutiny.Uni;
import jakarta.inject.Inject;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Context;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.HttpHeaders;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.eclipse.microprofile.jwt.JsonWebToken;
import org.eclipse.microprofile.openapi.annotations.Operation;
import org.eclipse.microprofile.openapi.annotations.security.SecurityRequirement;
import org.eclipse.microprofile.openapi.annotations.tags.Tag;
import org.jboss.logging.Logger;

/**
 * "Who am I, and what can I see?" — resolves the caller's Alfresco memberships
 * and modulith-owned organization role into a list of {@link OrganizationScopeDto}s.
 * This is the single bridge between the directory and the tenant scoping the Next.js app uses
 * to filter pgrest queries by {@code cust_account}.
 *
 * <p>The caller is identified by the {@code email} claim on the JWT, or by
 * an {@code X-Dev-User-Email} header in dev. {@link AccessEvaluator} decides
 * each organization the caller may belong to.
 *
 * <p>For parent orgs, {@code effectiveTaxIds} is the union of all active child
 * orgs' tax ids (so a GAMA admin can see every sub-account's data). For child
 * orgs, it's a single-element list (or empty when tax_id is null).
 *
 * <p>Not org-scoped — this endpoint intentionally runs outside
 * {@code /api/v1/orgs/} so it bypasses {@code OrganizationRequestFilter}.
 */
@Path("/api/v1/me")
@Produces(MediaType.APPLICATION_JSON)
@Tag(name = "Me", description = "Current user scopes and organization memberships")
@SecurityRequirement(name = "oidc")
public class MeResource {

    private static final Logger LOG = Logger.getLogger(MeResource.class);

    private final SecurityIdentity securityIdentity;
    private final AccessEvaluator evaluator;
    private final IamDirectory directory;
    private final PlatformAuthorizer platform;

    @Inject
    public MeResource(SecurityIdentity securityIdentity, AccessEvaluator evaluator, IamDirectory directory,
            PlatformAuthorizer platform) {
        this.securityIdentity = securityIdentity;
        this.evaluator = evaluator;
        this.directory = directory;
        this.platform = platform;
    }

    @GET
    @Path("/scopes")
    @Operation(summary = "List the caller's resolved organization scopes",
            description = "Returns one entry per organization the caller is a member of, "
                    + "including the effective tax ids and enabled product modules. "
                    + "Used by the Next.js app to inject cust_account filters into pgrest queries.")
    public Uni<List<OrganizationScopeDto>> scopes(@Context HttpHeaders headers) {
        if (VerifiedEmail.withheld(securityIdentity)) {
            return Uni.createFrom().failure(new WebApplicationException(VerifiedEmail.refusal()));
        }
        String email = resolveEmail(headers);
        if (email == null) {
            return Uni.createFrom().item(List.of());
        }
        return platform.isPlatformOwner(email).flatMap(owner -> Panache.withSession(() -> Boolean.TRUE.equals(owner)
                ? Organization.listAllActive().flatMap(orgs -> platformOwnerScopes(orgs, email))
                : candidates(email).flatMap(orgs -> buildScopesForCaller(orgs, email))));
    }

    /**
     * The active organizations the caller may belong to, by id: those where the person has a membership or a binding,
     * the one owning their email domain, the ones mapping a role id of their token, and the sub-accounts of each.
     * {@link AccessEvaluator} then decides each one, so organizations unrelated to the caller cost no query.
     */
    @SuppressWarnings("java:S3252") // Reactive Panache generates find per entity.
    private Uni<List<Organization>> candidates(String email) {
        String domain = DomainMembership.domainOf(email);
        Set<String> tokenIds = TokenRoles.fromIdentity(securityIdentity);
        Parameters params = Parameters.with("domain", domain == null ? "" : domain)
                .and("ids", tokenIds == null || tokenIds.isEmpty() ? List.of("") : List.copyOf(tokenIds));
        return IamUser.findByEmail(email).flatMap(user -> Organization.find(CANDIDATES, params
                        .and("user", user == null ? NO_USER : user.id)
                        .and("principal", user == null ? "" : user.id.toString()))
                .list());
    }

    private static final UUID NO_USER = new UUID(0, 0);

    private static final String ROOTS = "(select m.organizationId from IamMembership m where m.userId = :user)"
            + " or %1$s in (select b.organizationId from IamRoleBinding b"
            + " where b.principalKind = 'USER' and b.principalId = :principal)"
            + " or %1$s in (select d.organizationId from IamMemberDomain d where d.domain = :domain)"
            + " or %1$s in (select t.organizationId from IamTokenRole t where t.externalId in :ids)";

    private static final String CANDIDATES = "select o from Organization o left join fetch o.parent p"
            + " where o.active = true and (o.id in " + ROOTS.formatted("o.id") + " or p.id in "
            + ROOTS.formatted("p.id") + ") order by o.id";

    /** A platform owner is Owner of every organization: the same queries whatever the number of organizations. */
    private Uni<List<OrganizationScopeDto>> platformOwnerScopes(List<Organization> orgs, String email) {
        return IamUser.findByEmail(email).flatMap(user -> {
            if (user != null && !"ACTIVE".equals(user.status)) {
                return Uni.createFrom().item(List.of());
            }
            return directory.signedIn(email, resolveName())
                    .onFailure().recoverWithItem(e -> {
                        LOG.warnf("Could not record sign-in of %s: %s", email, e.getMessage());
                        return null;
                    })
                    .flatMap(ignored -> OrganizationModule.listAllEnabled())
                    .map(modules -> ownerScopes(orgs, modules));
        });
    }

    static List<OrganizationScopeDto> ownerScopes(List<Organization> orgs, List<OrganizationModule> modules) {
        Map<Long, List<String>> modulesByOrg = modules.stream().collect(Collectors.groupingBy(
                m -> m.id.organizationId, Collectors.mapping(m -> m.id.moduleCode, Collectors.toList())));
        Map<Long, List<String>> childTaxIds = orgs.stream()
                .filter(org -> org.parent != null && org.taxId != null)
                .collect(Collectors.groupingBy(org -> org.parent.id,
                        Collectors.mapping(org -> org.taxId, Collectors.toList())));
        List<OrganizationScopeDto> scopes = new ArrayList<>(orgs.stream().map(org -> new OrganizationScopeDto(
                        org.id,
                        org.slug,
                        org.displayName != null ? org.displayName : org.name,
                        org.taxId,
                        OrganizationRoleService.OWNER_ACCESS_ROLE,
                        org.parent == null,
                        org.parent == null ? childTaxIds.getOrDefault(org.id, List.of()) : ownTaxId(org),
                        modulesByOrg.getOrDefault(org.id, List.of())))
                .toList());
        scopes.add(PLATFORM_SCOPE);
        return scopes;
    }

    /** The platform as a scope; only platform owners get it, after their organizations. */
    static final OrganizationScopeDto PLATFORM_SCOPE = new OrganizationScopeDto(PlatformScope.ORGANIZATION_ID,
            PlatformScope.SLUG, PlatformScope.DISPLAY_NAME, null, PlatformScope.ROLE, false, List.of(), List.of());

    private Uni<List<OrganizationScopeDto>> buildScopesForCaller(List<Organization> orgs, String email) {
        Uni<List<OrganizationScopeDto>> acc = Uni.createFrom().item(new ArrayList<>());
        for (Organization org : orgs) {
            acc = acc.flatMap(list -> buildScopeIfMember(org, email)
                    .map(scope -> {
                        if (scope != null) {
                            list.add(scope);
                        }
                        return list;
                    }));
        }
        // Unmodifiable copy so the outer list isn't mutated post-return.
        return acc.map(List::copyOf);
    }

    /** The org's scope when the caller is a member. */
    private Uni<OrganizationScopeDto> buildScopeIfMember(Organization org, String email) {
        return evaluator.evaluate(org, Caller.user(email))
                .onFailure().recoverWithNull()
                .flatMap(access -> access == null || !access.member()
                        ? Uni.createFrom().<OrganizationScopeDto>nullItem()
                        : signedIn(org, email)
                                .flatMap(ignored -> assembleScope(org, OrganizationRoleService.accessRole(access))));
    }

    /** Sign-ins are recorded on the top-level organization; a failure here never hides the organization. */
    private Uni<Void> signedIn(Organization org, String email) {
        if (org.parent != null) {
            return Uni.createFrom().voidItem();
        }
        return directory.signedIn(email, resolveName())
                .onFailure().recoverWithItem(e -> {
                    LOG.warnf("Could not record sign-in of %s in %s: %s", email, org.slug, e.getMessage());
                    return null;
                });
    }

    private Uni<OrganizationScopeDto> assembleScope(Organization org, String role) {
        // Sequential chain — Hibernate Reactive does not support concurrent queries
        // on the same session, so `Uni.combine().all()` would race and throw
        // "Illegal pop() with non-matching JdbcValuesSourceProcessingState".
        return OrganizationModule.findEnabledByOrganization(org.id)
                .flatMap(modules -> resolveEffectiveTaxIds(org)
                        .map(taxIds -> new OrganizationScopeDto(
                                org.id,
                                org.slug,
                                org.displayName != null ? org.displayName : org.name,
                                org.taxId,
                                role,
                                org.parent == null,
                                taxIds,
                                modules.stream().map(m -> m.id.moduleCode).toList())));
    }

    private Uni<List<String>> resolveEffectiveTaxIds(Organization org) {
        if (org.parent != null) {
            return Uni.createFrom().item(ownTaxId(org));
        }
        return Organization.findByParent(org.id)
                .map(children -> children.stream()
                        .map(child -> child.taxId)
                        .filter(Objects::nonNull)
                        .toList());
    }

    private static List<String> ownTaxId(Organization org) {
        return org.taxId != null ? List.of(org.taxId) : List.of();
    }

    /** The {@code name} claim, when the token carries one. */
    private String resolveName() {
        return securityIdentity != null && securityIdentity.getPrincipal() instanceof JsonWebToken jwt
                ? jwt.getClaim("name")
                : null;
    }

    private String resolveEmail(HttpHeaders headers) {
        String email = VerifiedEmail.of(securityIdentity);
        if (email != null) {
            return email;
        }
        // Dev fallback — matches OrganizationRequestFilter.resolveEmail()
        if (IamIdentityAugmentor.devHeaderAllowed()) {
            return headers.getHeaderString("X-Dev-User-Email");
        }
        return null;
    }

}
