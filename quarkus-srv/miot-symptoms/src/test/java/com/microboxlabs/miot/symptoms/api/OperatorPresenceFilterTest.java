package com.microboxlabs.miot.symptoms.api;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.microboxlabs.miot.core.auth.OrganizationContext;
import com.microboxlabs.miot.core.auth.TenantContext;
import com.microboxlabs.miot.core.iam.OrgPermission;
import com.microboxlabs.miot.symptoms.domain.OperatorActivity;
import com.microboxlabs.miot.symptoms.service.OperatorService;
import com.microboxlabs.miot.symptoms.store.OperatorStore;
import io.quarkus.security.runtime.QuarkusPrincipal;
import io.quarkus.security.runtime.QuarkusSecurityIdentity;
import io.smallrye.mutiny.Uni;
import jakarta.enterprise.inject.Instance;
import java.lang.reflect.Proxy;
import java.security.Principal;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;
import org.eclipse.microprofile.jwt.JsonWebToken;
import org.junit.jupiter.api.Test;

class OperatorPresenceFilterTest {

    private static final Instant NOW = Instant.parse("2026-12-22T12:00:00Z");
    private static final String ANA_IN_A = "tenant-a ana@x.cl Ana 2026-12-22T22:00Z";
    private static final String ANA_IN_B = "tenant-b ana@x.cl Ana 2026-12-22T22:00Z";

    private final BlockingQueue<String> saved = new LinkedBlockingQueue<>();
    private final OrganizationContext organization = new OrganizationContext();
    private final TenantContext tenant = new TenantContext();
    private boolean storeDown;
    private Principal principal = token(Map.of("name", "Ana", "exp", NOW.plus(Duration.ofHours(10)).getEpochSecond()));

    OperatorPresenceFilterTest() {
        enter("org-a", "tenant-a");
        organization.setUserEmail("ana@x.cl");
    }

    private static JsonWebToken token(Map<String, Object> claims) {
        return new JsonWebToken() {
            @Override
            public String getName() {
                return "ana";
            }

            @Override
            public Set<String> getClaimNames() {
                return claims.keySet();
            }

            @Override
            @SuppressWarnings("unchecked")
            public <T> T getClaim(String name) {
                return (T) claims.get(name);
            }
        };
    }

    private void enter(String slug, String tenantCode) {
        organization.setOrganizationId(slug);
        tenant.setTenantCode(tenantCode);
    }

    private OperatorPresenceFilter filter(Supplier<Uni<Boolean>> canTreat) {
        QuarkusSecurityIdentity identity = QuarkusSecurityIdentity.builder()
                .setPrincipal(principal)
                .addPermissionChecker(p -> p.equals(OrgPermission.of("controltower:case.treat",
                        organization.getOrganizationId())) ? canTreat.get() : Uni.createFrom().item(false))
                .build();
        return new OperatorPresenceFilter(organization, tenant, identity, operators());
    }

    @SuppressWarnings("unchecked")
    private Instance<OperatorService> operators() {
        OperatorService service = new OperatorService(new OperatorStore() {
            @Override
            public void seen(String tenantCode, String email, String name, OffsetDateTime at,
                    OffsetDateTime sessionEndsAt) {
                saved.add(tenantCode + " " + email + " " + name + " " + sessionEndsAt);
                if (storeDown) {
                    throw new IllegalStateException("down");
                }
            }

            @Override
            public void signedOut(String email, OffsetDateTime at) {
                throw new UnsupportedOperationException();
            }

            @Override
            public List<OperatorActivity> list(String tenantCode, OffsetDateTime treatingSince) {
                return List.of();
            }
        }, null, null);
        return (Instance<OperatorService>) Proxy.newProxyInstance(getClass().getClassLoader(),
                new Class<?>[] {Instance.class}, (proxy, method, args) -> switch (method.getName()) {
                    case "isResolvable" -> true;
                    case "get" -> service;
                    default -> throw new UnsupportedOperationException(method.getName());
                });
    }

    private static void note(OperatorPresenceFilter filter, Instant at) {
        filter.note(at).await().atMost(Duration.ofSeconds(5));
    }

    private String nextSaved() throws InterruptedException {
        return saved.poll(5, TimeUnit.SECONDS);
    }

    private void nothingElseSaved() throws InterruptedException {
        assertEquals(null, saved.poll(200, TimeUnit.MILLISECONDS));
    }

    private static Uni<Boolean> yes() {
        return Uni.createFrom().item(true);
    }

    @Test
    void anOperatorIsNotedOnceAMinutePerOrganization() throws InterruptedException {
        OperatorPresenceFilter filter = filter(OperatorPresenceFilterTest::yes);
        note(filter, NOW);
        note(filter, NOW.plusSeconds(59));
        assertEquals(ANA_IN_A, nextSaved());

        enter("org-b", "tenant-b");
        note(filter, NOW.plusSeconds(59));
        assertEquals(ANA_IN_B, nextSaved());

        note(filter, NOW.plusSeconds(119));
        assertEquals(ANA_IN_B, nextSaved());
        nothingElseSaved();
    }

    @Test
    void onlyAUserWhoCanTreatCasesIsAnOperator() throws InterruptedException {
        note(filter(() -> Uni.createFrom().item(false)), NOW);
        organization.setUserEmail(null);
        note(filter(OperatorPresenceFilterTest::yes), NOW);
        nothingElseSaved();
    }

    @Test
    void withoutAnOrganizationOrATokenThereIsNothingToNote() throws InterruptedException {
        enter(null, "tenant-a");
        note(filter(OperatorPresenceFilterTest::yes), NOW);
        enter("org-a", "tenant-a");
        principal = new QuarkusPrincipal("ana");
        note(filter(OperatorPresenceFilterTest::yes), NOW);
        nothingElseSaved();
    }

    @Test
    void aFailedCheckLetsTheRequestGoOnAndIsTriedAgain() throws InterruptedException {
        boolean[] down = {true};
        OperatorPresenceFilter filter = filter(() -> down[0]
                ? Uni.createFrom().failure(new IllegalStateException("down")) : yes());
        note(filter, NOW);
        nothingElseSaved();
        down[0] = false;
        note(filter, NOW.plusSeconds(1));
        assertEquals(ANA_IN_A, nextSaved());
    }

    @Test
    void aFailedWriteIsTriedAgain() throws InterruptedException {
        OperatorPresenceFilter filter = filter(OperatorPresenceFilterTest::yes);
        storeDown = true;
        note(filter, NOW);
        assertEquals(ANA_IN_A, nextSaved());
        String again = null;
        for (int i = 1; again == null && i < 20; i++) {
            note(filter, NOW.plusSeconds(1));
            again = saved.poll(100, TimeUnit.MILLISECONDS);
        }
        assertTrue(again != null);
    }
}
