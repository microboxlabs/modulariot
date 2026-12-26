package com.microboxlabs.miot.core.api;

import io.quarkus.vertx.http.runtime.filters.Filters;
import io.quarkus.vertx.http.runtime.security.SecurityHandlerPriorities;
import io.vertx.core.MultiMap;
import io.vertx.core.http.HttpMethod;
import io.vertx.core.http.HttpServerResponse;
import io.vertx.ext.web.RoutingContext;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.event.Observes;
import jakarta.inject.Inject;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.eclipse.microprofile.config.inject.ConfigProperty;

/**
 * CORS for the product's web pages (checkout, account and Trama islands): only {@code miot.billing.checkout.origins},
 * without credentials, on the paths in {@link #ROUTES}. Runs before authentication, so preflights need no token and a
 * 401 carries the headers.
 */
@ApplicationScoped
public class CheckoutCors {

    private static final String ORIGIN = "Origin";
    private static final String VARY = "Vary";
    private static final String ALLOW_ORIGIN = "Access-Control-Allow-Origin";
    private static final String PUBLIC_HEADERS = "Content-Type";
    private static final String ACCOUNT_HEADERS = "Authorization, Content-Type";
    private static final String GET_AND_POST = "GET, POST";

    private record Route(Pattern path, String methods, String headers, boolean allowPlainOptions) {
    }

    private static final List<Route> ROUTES = List.of(
            new Route(Pattern.compile("/api/v1/products/[^/]+/offers"), "GET", PUBLIC_HEADERS, true),
            new Route(Pattern.compile("/api/v1/products/[^/]+/checkout-sessions/[^/]+(/pay)?"), GET_AND_POST,
                    PUBLIC_HEADERS, true),
            new Route(Pattern.compile("/api/v1/me/(scopes|organizations)"), GET_AND_POST, ACCOUNT_HEADERS, false),
            new Route(Pattern.compile("/api/v1/orgs/[^/]+/products/[^/]+/"
                    + "(plan|subscription|subscription/cancel|subscription/change|subscription/change/cancel"
                    + "|checkout-sessions|promo-codes/check|trial)"),
                    GET_AND_POST, ACCOUNT_HEADERS, false),
            new Route(Pattern.compile("/api/v1/orgs/[^/]+/trama/islands(/.*)?"), "GET, POST, PUT, DELETE",
                    ACCOUNT_HEADERS, false));

    private final Set<String> origins;

    @Inject
    public CheckoutCors(@ConfigProperty(name = "miot.billing.checkout.origins") Optional<List<String>> origins) {
        this.origins = origins.orElse(List.of()).stream().map(CheckoutCors::normalize)
                .filter(o -> !o.isEmpty()).collect(Collectors.toUnmodifiableSet());
    }

    void register(@Observes Filters filters) {
        filters.register(this::handle, SecurityHandlerPriorities.AUTHENTICATION + 50);
    }

    void handle(RoutingContext context) {
        Route route = route(context.normalizedPath());
        if (route == null) {
            context.next();
            return;
        }
        String origin = context.request().getHeader(ORIGIN);
        if (context.request().method() == HttpMethod.OPTIONS) {
            boolean isPreflight = origin != null && context.request().getHeader("Access-Control-Request-Method") != null;
            if (route.allowPlainOptions() || isPreflight) {
                preflight(context.response(), route, origin);
            } else {
                context.next();
            }
            return;
        }
        context.addHeadersEndHandler(v -> {
            MultiMap headers = context.response().headers();
            if (headers.getAll(VARY).stream().noneMatch(value -> value.contains(ORIGIN))) {
                headers.add(VARY, ORIGIN);
            }
            if (allowed(origin)) {
                headers.set(ALLOW_ORIGIN, origin);
            }
        });
        context.next();
    }

    /** 204 for an allowed origin, 403 without CORS headers otherwise. */
    private void preflight(HttpServerResponse response, Route route, String origin) {
        response.putHeader(VARY, ORIGIN);
        if (!allowed(origin)) {
            response.setStatusCode(403).end();
            return;
        }
        response.setStatusCode(204).putHeader(ALLOW_ORIGIN, origin)
                .putHeader("Access-Control-Allow-Methods", route.methods())
                .putHeader("Access-Control-Allow-Headers", route.headers())
                .putHeader("Access-Control-Max-Age", "600").end();
    }

    private static Route route(String path) {
        if (path == null) {
            return null;
        }
        String resourcePath = path.endsWith("/") ? path.substring(0, path.length() - 1) : path;
        return ROUTES.stream().filter(r -> r.path().matcher(resourcePath).matches()).findFirst().orElse(null);
    }

    private boolean allowed(String origin) {
        return origin != null && origins.contains(normalize(origin));
    }

    private static String normalize(String origin) {
        String o = origin.trim();
        return o.endsWith("/") ? o.substring(0, o.length() - 1) : o;
    }
}
