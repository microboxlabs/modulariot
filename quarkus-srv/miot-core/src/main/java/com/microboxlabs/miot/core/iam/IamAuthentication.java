package com.microboxlabs.miot.core.iam;

import io.quarkus.security.identity.SecurityIdentity;
import io.smallrye.mutiny.Uni;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;

/**
 * What the HTTP authentication mechanism needs from IAM: API key and key assertion sign-in, and the organization
 * permission checker.
 */
@ApplicationScoped
public class IamAuthentication {

    private final IamIdentityAugmentor iam;
    private final ApiKeyService apiKeys;
    private final KeyAssertions keyAssertions;

    @Inject
    public IamAuthentication(IamIdentityAugmentor iam, ApiKeyService apiKeys, KeyAssertions keyAssertions) {
        this.iam = iam;
        this.apiKeys = apiKeys;
        this.keyAssertions = keyAssertions;
    }

    /** The service account identity of a valid API key, or null. */
    public Uni<SecurityIdentity> apiKey(String token) {
        return apiKeys.authenticate(token).map(this::serviceAccount);
    }

    /** The service account identity of a valid key assertion (an EdDSA JWT), or null. */
    public Uni<SecurityIdentity> keyAssertion(String token) {
        return keyAssertions.authenticate(token).map(this::serviceAccount);
    }

    /** The identity plus the organization permission checker; null stays null. */
    public SecurityIdentity withOrgPermissions(SecurityIdentity identity, String headerEmail) {
        return identity == null ? null : iam.withOrgPermissions(identity, headerEmail);
    }

    private SecurityIdentity serviceAccount(ApiKeyService.Holder holder) {
        return holder == null
                ? null
                : iam.withOrgPermissions(IamIdentityAugmentor.serviceAccountIdentity(holder), null);
    }
}
