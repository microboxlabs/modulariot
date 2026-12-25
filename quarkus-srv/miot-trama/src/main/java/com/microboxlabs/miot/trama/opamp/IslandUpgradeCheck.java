package com.microboxlabs.miot.trama.opamp;

import com.microboxlabs.miot.core.iam.Caller;
import com.microboxlabs.miot.core.iam.IamIdentityAugmentor;
import com.microboxlabs.miot.trama.service.IslandService;
import io.quarkus.arc.properties.IfBuildProperty;
import io.quarkus.websockets.next.HttpUpgradeCheck;
import io.quarkus.websockets.next.UserData;
import io.smallrye.mutiny.Uni;
import io.smallrye.mutiny.infrastructure.Infrastructure;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;

/** Upgrades only a request signed by an enrolled island's service account; puts the island id in the user data. */
@ApplicationScoped
@IfBuildProperty(name = "miot.component.trama.enabled", stringValue = "true")
public class IslandUpgradeCheck implements HttpUpgradeCheck {

    public static final UserData.TypedKey<String> ISLAND = UserData.TypedKey.forString("trama.island");
    private static final int UNAUTHORIZED = 401;

    private final IslandService islands;

    @Inject
    public IslandUpgradeCheck(IslandService islands) {
        this.islands = islands;
    }

    @Override
    public boolean appliesTo(String endpointId) {
        return OpampEndpoint.ID.equals(endpointId);
    }

    @Override
    public Uni<CheckResult> perform(HttpUpgradeContext context) {
        return context.securityIdentity().onItem().transformToUni(identity -> {
            Caller account = IamIdentityAugmentor.serviceAccountOf(identity);
            if (account == null) {
                return CheckResult.rejectUpgrade(UNAUTHORIZED);
            }
            return Uni.createFrom().item(() -> islands.enrolledIsland(account.serviceAccountId()))
                    .runSubscriptionOn(Infrastructure.getDefaultWorkerPool())
                    .map(island -> {
                        if (island.isEmpty()) {
                            return CheckResult.rejectUpgradeSync(UNAUTHORIZED);
                        }
                        context.userData().put(ISLAND, island.get().id().toString());
                        return CheckResult.permitUpgradeSync();
                    });
        });
    }
}
