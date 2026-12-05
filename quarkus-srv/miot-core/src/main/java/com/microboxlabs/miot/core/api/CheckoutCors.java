package com.microboxlabs.miot.core.api;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.ws.rs.core.Response;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;
import org.eclipse.microprofile.config.inject.ConfigProperty;

/** CORS for the product's payment page: only {@code miot.billing.checkout.origins}, without credentials. */
@ApplicationScoped
public class CheckoutCors {

    static final String ORIGIN = "Origin";
    private static final String VARY = "Vary";
    private static final String ALLOW_ORIGIN = "Access-Control-Allow-Origin";

    private final Set<String> origins;

    @Inject
    public CheckoutCors(@ConfigProperty(name = "miot.billing.checkout.origins") Optional<List<String>> origins) {
        this.origins = origins.orElse(List.of()).stream().map(CheckoutCors::normalize)
                .filter(o -> !o.isEmpty()).collect(Collectors.toUnmodifiableSet());
    }

    /** The response with the CORS headers {@code origin} may see. */
    Response apply(Response response, String origin) {
        Response.ResponseBuilder builder = Response.fromResponse(response).header(VARY, ORIGIN);
        if (allowed(origin)) {
            builder.header(ALLOW_ORIGIN, origin);
        }
        return builder.build();
    }

    /** 204 for an allowed origin, 403 without CORS headers otherwise. */
    Response preflight(String origin, String methods) {
        if (!allowed(origin)) {
            return Response.status(Response.Status.FORBIDDEN).header(VARY, ORIGIN).build();
        }
        return Response.noContent().header(ALLOW_ORIGIN, origin)
                .header("Access-Control-Allow-Methods", methods)
                .header("Access-Control-Allow-Headers", "Content-Type")
                .header("Access-Control-Max-Age", "600")
                .header(VARY, ORIGIN).build();
    }

    private boolean allowed(String origin) {
        return origin != null && origins.contains(normalize(origin));
    }

    private static String normalize(String origin) {
        String o = origin.trim();
        return o.endsWith("/") ? o.substring(0, o.length() - 1) : o;
    }
}
