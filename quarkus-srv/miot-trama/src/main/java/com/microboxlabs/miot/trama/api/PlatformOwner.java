package com.microboxlabs.miot.trama.api;

import com.microboxlabs.miot.core.auth.PlatformAuthorizer;
import io.smallrye.mutiny.Uni;
import jakarta.ws.rs.ForbiddenException;
import jakarta.ws.rs.core.Response;
import java.util.function.Function;

/** Runs a platform-staff call once the caller is confirmed as a platform owner; 403 otherwise. */
final class PlatformOwner {

    private PlatformOwner() {
    }

    static Uni<Response> run(PlatformAuthorizer authorizer, Function<String, Response> work) {
        Uni<String> owner;
        try {
            owner = authorizer.requirePlatformOwner();
        } catch (ForbiddenException e) {
            return Uni.createFrom().item(forbidden());
        }
        return owner.onItem().transformToUni(actor -> TramaResponses.onWorker(() -> work.apply(actor)))
                .onFailure(ForbiddenException.class).recoverWithItem(e -> forbidden());
    }

    private static Response forbidden() {
        return TramaResponses.error(403, "platform_owner_required", "Solo el personal de la plataforma.");
    }
}
