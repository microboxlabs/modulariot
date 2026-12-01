package com.microboxlabs.miot.core.iam;

import com.microboxlabs.miot.core.api.dto.OrganizationScopeDto;
import com.microboxlabs.miot.core.auth.VerifiedEmail;
import com.microboxlabs.miot.core.iam.model.IamAuditEvent;
import com.microboxlabs.miot.core.iam.model.IamMembership;
import com.microboxlabs.miot.core.iam.model.IamUser;
import com.microboxlabs.miot.core.model.Organization;
import com.microboxlabs.miot.core.model.OrganizationSlugs;
import com.microboxlabs.miot.core.permission.OrganizationRoleService;
import io.quarkus.hibernate.reactive.panache.Panache;
import io.quarkus.security.identity.SecurityIdentity;
import io.smallrye.mutiny.Uni;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.time.Clock;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import io.vertx.pgclient.PgException;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import org.eclipse.microprofile.jwt.JsonWebToken;
import org.hibernate.exception.ConstraintViolationException;

/**
 * A signed-in person with a verified email creates one top-level organization and becomes its Owner. The tenant code
 * is {@code org-<uuid>}: no Auth0 application is created.
 */
@ApplicationScoped
public class SelfServiceOrganizations {

    public static final String TENANT_PREFIX = "org-";
    public static final String USER_TOKEN_REQUIRED = "user_token_required";
    public static final String EMAIL_UNVERIFIED = VerifiedEmail.UNVERIFIED;
    public static final String USER_DISABLED = "user_disabled";
    public static final String ALREADY_CREATED = "self_service_organization_exists";
    public static final String NAME_INVALID = "name_invalid";
    public static final String RATE_LIMITED = "rate_limited";
    static final int NAME_MAX = 255;
    private static final String UNIQUE_VIOLATION = "23505";
    private static final String CREATOR_INDEX = "ux_organizations_self_service_creator";
    private static final String SLUG_INDEX = "organizations_slug_key";
    private static final String USER_EMAIL_INDEX = "ux_iam_user_email";

    /** Why the request was refused: an HTTP status and a stable code. */
    public static final class Refused extends RuntimeException {
        private final int status;
        private final String code;

        public Refused(int status, String code, String message) {
            super(message);
            this.status = status;
            this.code = code;
        }

        public int status() {
            return status;
        }

        public String code() {
            return code;
        }
    }

    /** Who signed in. */
    public record Person(String email) {
    }

    private final FixedWindowLimiter limiter;

    @Inject
    public SelfServiceOrganizations(
            @ConfigProperty(name = "miot.iam.self-service-orgs.rate-limit", defaultValue = "5") int limit,
            @ConfigProperty(name = "miot.iam.self-service-orgs.rate-window", defaultValue = "PT10M") Duration window) {
        this.limiter = new FixedWindowLimiter(limit, window, Clock.systemUTC());
    }

    /** Whether the tenant code was generated here: no Auth0 application, so no GPS data, exists for it. */
    public static boolean generated(String tenantCode) {
        return tenantCode != null && tenantCode.startsWith(TENANT_PREFIX);
    }

    /**
     * The person behind a user token with a verified email. API keys, M2M tokens and unverified emails are refused
     * with 403.
     */
    public static Person person(SecurityIdentity identity) {
        if (identity == null || identity.isAnonymous() || identity.hasRole(IamIdentityAugmentor.SERVICE_ACCOUNT_ROLE)
                || !(identity.getPrincipal() instanceof JsonWebToken jwt)
                || "client-credentials".equals(String.valueOf(jwt.<Object>getClaim("gty")))) {
            throw new Refused(403, USER_TOKEN_REQUIRED, "A person's sign-in token is required");
        }
        String email = jwt.getClaim("email");
        if (email == null || email.isBlank()) {
            throw new Refused(403, USER_TOKEN_REQUIRED, "A person's sign-in token is required");
        }
        if (!VerifiedEmail.verified(identity)) {
            throw new Refused(403, EMAIL_UNVERIFIED, "The email is not verified");
        }
        return new Person(IamUser.normalize(email));
    }

    /** Creates the organization, the person's user if needed, their OWNER membership and an audit event. */
    public Uni<OrganizationScopeDto> create(Person person, String slug, String name) {
        if (!limiter.tryAcquire(person.email())) {
            return Uni.createFrom().failure(new Refused(429, RATE_LIMITED, "Too many requests; try again later"));
        }
        String validSlug;
        String validName;
        try {
            validSlug = OrganizationSlugs.validForSelfService(slug);
            validName = validName(name);
        } catch (RuntimeException e) {
            return Uni.createFrom().failure(e);
        }
        return user(person.email())
                .flatMap(user -> Panache.withTransaction(() -> create(user, validSlug, validName)))
                .onFailure(SelfServiceOrganizations::uniqueViolation).transform(SelfServiceOrganizations::conflict);
    }

    /** The person's user, created in its own transaction; a concurrent first request may have created it. */
    private static Uni<IamUser> user(String email) {
        return Panache.withTransaction(() -> IamUser.findOrCreate(email))
                .onFailure(e -> String.valueOf(constraint(e)).contains(USER_EMAIL_INDEX))
                .recoverWithUni(() -> Panache.withSession(() -> IamUser.findByEmail(email)));
    }

    @SuppressWarnings("java:S1612") // PanacheEntityBase::persist is ambiguous with Reactive Panache overloads.
    private static Uni<OrganizationScopeDto> create(IamUser user, String slug, String name) {
        if (!"ACTIVE".equals(user.status)) {
            return Uni.createFrom().failure(new Refused(403, USER_DISABLED, "The user is disabled"));
        }
        return Organization.findSelfServiceBy(user.id).flatMap(existing -> existing != null
                ? Uni.createFrom().failure(alreadyCreated())
                : OrganizationSlugs.requireUnused(slug))
                .flatMap(ignored -> newOrganization(slug, name, user.id).<Organization>persist())
                .flatMap(org -> IamMembership.of(org.id, user.id, BaseRole.OWNER.name(), "NATIVE", user.email)
                        .persist()
                        .flatMap(m -> IamAuditEvent.of(org.id, user.email, "organization.created", org.slug,
                                Map.of("origin", Organization.SELF_SERVICE, "tenantClientId", org.tenantClientId))
                                .persist())
                        .flatMap(e -> Panache.flush())
                        .replaceWith(org))
                .map(org -> new OrganizationScopeDto(org.id, org.slug, org.displayName, null,
                        OrganizationRoleService.OWNER_ACCESS_ROLE, true, List.of(), List.of()));
    }

    static Organization newOrganization(String slug, String name, UUID creator) {
        Organization org = new Organization();
        org.slug = slug;
        org.name = name;
        org.displayName = name;
        org.tenantClientId = TENANT_PREFIX + UUID.randomUUID();
        org.membershipSource = "NATIVE";
        org.origin = Organization.SELF_SERVICE;
        org.createdByUserId = creator;
        org.active = true;
        return org;
    }

    static String validName(String name) {
        String trimmed = name == null ? "" : name.trim();
        if (trimmed.isEmpty() || trimmed.length() > NAME_MAX) {
            throw new Refused(400, NAME_INVALID, "name is required, " + NAME_MAX + " characters at most");
        }
        return trimmed;
    }

    private static Refused alreadyCreated() {
        return new Refused(409, ALREADY_CREATED, "This person already created an organization");
    }

    /** A concurrent request took the slug or created this person's organization between the check and the insert. */
    private static boolean uniqueViolation(Throwable e) {
        String name = constraint(e);
        return name != null && (name.contains(CREATOR_INDEX) || name.contains(SLUG_INDEX));
    }

    private static Throwable conflict(Throwable e) {
        return constraint(e).contains(CREATOR_INDEX)
                ? alreadyCreated()
                : new OrganizationSlugs.Refused(OrganizationSlugs.TAKEN, "Slug already in use");
    }

    private static String constraint(Throwable e) {
        for (Throwable t = e; t != null; t = t.getCause()) {
            if (t instanceof PgException pg && UNIQUE_VIOLATION.equals(pg.getSqlState())) {
                return String.valueOf(pg.getConstraint());
            }
            if (t instanceof ConstraintViolationException c
                    && c.getKind() == ConstraintViolationException.ConstraintKind.UNIQUE) {
                return String.valueOf(c.getConstraintName());
            }
        }
        return null;
    }
}
