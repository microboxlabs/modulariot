package com.microboxlabs.miot.core.iam;

import com.microboxlabs.miot.core.iam.model.IamServiceAccount;
import com.microboxlabs.miot.core.iam.model.IamServiceAccountKey;
import io.quarkus.hibernate.reactive.panache.Panache;
import io.smallrye.mutiny.Uni;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import org.jboss.logging.Logger;

/**
 * Signs in a service account from a {@link KeyAssertion}: the key named by {@code kid} must belong to the account in
 * {@code sub}, be unrevoked and verify the signature; the account must be enabled. {@code aud} must be one of
 * {@code miot.iam.key-assertion.audiences}; without that setting every assertion is refused.
 */
@ApplicationScoped
@SuppressWarnings("java:S3252") // Reactive Panache generates findById per entity.
public class KeyAssertions {

    static final Duration LAST_USED_RESOLUTION = Duration.ofMinutes(5);
    private static final Logger LOG = Logger.getLogger(KeyAssertions.class);

    private final List<String> audiences;

    @Inject
    public KeyAssertions(
            @ConfigProperty(name = "miot.iam.key-assertion.audiences") Optional<List<String>> audiences) {
        this.audiences = audiences.orElse(List.of()).stream().map(String::trim).filter(a -> !a.isEmpty())
                .toList();
    }

    /** The holder of a valid assertion, or null. Records the key's last use at most every few minutes. */
    public Uni<ApiKeyService.Holder> authenticate(String token) {
        Instant now = Instant.now();
        KeyAssertion.Claims claims = KeyAssertion.read(token, audiences, now);
        if (claims == null) {
            return Uni.createFrom().nullItem();
        }
        return Panache.withTransaction(() -> IamServiceAccountKey.<IamServiceAccountKey>findById(claims.keyId())
                        .flatMap(key -> key != null && KeyAssertion.accepts(claims, stored(key))
                                && KeyAssertion.signedBy(token, key.publicKey)
                                ? holderOf(key, now)
                                : Uni.createFrom().<ApiKeyService.Holder>nullItem()))
                .onFailure().recoverWithItem(e -> {
                    LOG.warnf(e, "Key assertion with key %s could not be checked", claims.keyId());
                    return null;
                });
    }

    private static KeyAssertion.StoredKey stored(IamServiceAccountKey key) {
        return new KeyAssertion.StoredKey(key.serviceAccountId, key.algorithm, key.publicKey, key.revokedAt);
    }

    private static Uni<ApiKeyService.Holder> holderOf(IamServiceAccountKey key, Instant now) {
        return IamServiceAccount.<IamServiceAccount>findById(key.serviceAccountId).flatMap(account -> {
            if (account == null || account.disabled) {
                return Uni.createFrom().nullItem();
            }
            ApiKeyService.Holder holder = new ApiKeyService.Holder(account.id, account.organizationId, account.name,
                    key.id);
            if (key.lastUsedAt != null && key.lastUsedAt.isAfter(now.minus(LAST_USED_RESOLUTION))) {
                return Uni.createFrom().item(holder);
            }
            // Only this column: flushing the entity would write back the revoked_at read before a revocation.
            return IamServiceAccountKey.update("lastUsedAt = ?1 where id = ?2 and revokedAt is null", now, key.id)
                    .replaceWith(holder);
        });
    }
}
