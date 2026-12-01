package com.microboxlabs.miot.core.model;

import io.quarkus.hibernate.reactive.panache.PanacheEntityBase;
import io.smallrye.mutiny.Uni;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.LockModeType;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.util.List;
import java.util.UUID;

/**
 * An organization is the multi-tenant unit for web users.
 * It maps a URL-friendly slug to:
 *   - alfrescoGroupId: the Alfresco group/site used for membership and permission checks
 *   - tenantClientId:  the Auth0 M2M client ID (= Tenant.code) that scopes all data queries
 *   - taxId:           the national tax identifier (e.g. Chilean RUT) used to filter pgrest
 *                      queries by cust_account. Only populated on child (sub-account) orgs;
 *                      parent orgs are site containers and keep taxId = null.
 */
@Entity
@Table(name = "organizations", schema = "miot_core")
public class Organization extends PanacheEntityBase {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    public Long id;

    @Column(nullable = false, unique = true)
    public String slug;

    @Column(nullable = false)
    public String name;

    @Column(name = "display_name")
    public String displayName;

    @Column(name = "alfresco_group_id")
    public String alfrescoGroupId;

    @Column(name = "tenant_client_id", nullable = false)
    public String tenantClientId;

    /**
     * National tax identifier (e.g. Chilean RUT like "77856310-K").
     * Null on parent orgs. Format is validated by the pluggable TaxIdValidator on write;
     * this column only stores the normalized value.
     */
    @Column(name = "tax_id")
    public String taxId;

    /** Parent organization. Null means this org is a top-level (parent) org. Max 2 levels deep. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "parent_id")
    public Organization parent;

    @Column(nullable = false)
    public boolean active = true;

    /**
     * NATIVE once members come from the modulith's memberships; ALFRESCO until {@code NativeMembershipMigration} has
     * imported the organization's Alfresco group. Nothing else reads it.
     */
    @Column(name = "membership_source", nullable = false)
    public String membershipSource = "NATIVE";

    /** {@value #PLATFORM} or {@value #SELF_SERVICE}: who created the top-level organization. */
    @Column(nullable = false)
    public String origin = PLATFORM;

    /** The person who created a self-service organization; null otherwise. */
    @Column(name = "created_by_user_id")
    public UUID createdByUserId;

    public static final String PLATFORM = "PLATFORM";
    public static final String SELF_SERVICE = "SELF_SERVICE";

    // --- Named finders (avoids static access via inherited PanacheEntityBase) ---

    public static Uni<Organization> findBySlug(String slug) {
        return find("slug = ?1 and active = true", slug).firstResult();
    }

    /** Whether any organization, active or not, has this slug. */
    public static Uni<Boolean> slugTaken(String slug) {
        return count("slug", slug).map(n -> n > 0);
    }

    /** The active self-service organization this person created, or null. */
    public static Uni<Organization> findSelfServiceBy(UUID userId) {
        return find("createdByUserId = ?1 and origin = ?2 and active = true", userId, SELF_SERVICE).firstResult();
    }

    public static Uni<List<Organization>> findByParent(Long parentId) {
        return find("parent.id = ?1 and active = true", parentId).list();
    }

    /** The organization with this id, active or not, or null. */
    public static Uni<Organization> byId(Long id) {
        return findById(id);
    }

    /** The organization with this id, locked for update until the transaction ends. */
    public static Uni<Organization> lockById(Long id) {
        return findById(id, LockModeType.PESSIMISTIC_WRITE);
    }

    /** The active top-level organization whose data is stored under {@code tenantClientId}, or null. */
    public static Uni<Organization> findTopLevelByClientId(String tenantClientId) {
        return find("tenantClientId = ?1 and parent is null and active = true", tenantClientId).firstResult();
    }

    /** The organizations with these ids, active or not. */
    public static Uni<List<Organization>> findByIds(List<Long> ids) {
        return list("id in ?1", ids);
    }

    public static Uni<List<Organization>> listAllActive() {
        return find("active = true").list();
    }

    /** Active top-level organizations whose members have not been moved off Alfresco yet. */
    public static Uni<List<Organization>> listAlfrescoMembership() {
        return find("parent is null and active = true and membershipSource = 'ALFRESCO' order by id").list();
    }

    /** Every active organization with its parent loaded, by slug. */
    public static Uni<List<Organization>> listAllActiveWithParent() {
        return find("from Organization o left join fetch o.parent where o.active = true order by o.slug").list();
    }
}
