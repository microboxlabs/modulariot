package com.microboxlabs.miot.core.api;

import com.microboxlabs.miot.core.product.ProductRefused;
import io.smallrye.mutiny.Uni;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.util.Map;
import java.util.function.Supplier;

/** Maps {@link ProductRefused} to its status with body {@code {"error": message, "code": code}}. */
final class ProductResponses {

    private ProductResponses() {
    }

    static Uni<Response> respond(Supplier<Uni<?>> call, Response.Status success) {
        return Uni.createFrom().<Object>deferred(() -> call.get().map(Object.class::cast))
                .map(body -> Response.status(success).entity(body).build())
                .onFailure(ProductRefused.class)
                .recoverWithItem(ProductResponses::refused);
    }

    static Uni<Response> ok(Supplier<Uni<?>> call) {
        return respond(call, Response.Status.OK);
    }

    static Response refused(Throwable failure) {
        ProductRefused e = (ProductRefused) failure;
        return Response.status(e.status()).type(MediaType.APPLICATION_JSON)
                .entity(Map.of("error", String.valueOf(e.getMessage()), "code", e.code())).build();
    }
}
