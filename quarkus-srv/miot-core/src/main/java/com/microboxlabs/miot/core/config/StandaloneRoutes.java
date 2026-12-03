package com.microboxlabs.miot.core.config;

import java.util.ArrayList;
import java.util.List;

/**
 * Paths of a component that verifies its own callers and runs without the API. {@code DualJwtAuthMechanism} leaves
 * these paths anonymous, and {@link ApiSurface} serves them when {@code miot.api.enabled=false}.
 */
public interface StandaloneRoutes {

    /** Path prefixes such as {@code /v1/zonar}, relative to the HTTP root path. Empty when the component is off. */
    List<String> paths();

    /** The paths of {@code routes} under the HTTP root path {@code root}, as requests carry them. */
    static List<String> under(String root, Iterable<? extends StandaloneRoutes> routes) {
        List<String> paths = new ArrayList<>();
        routes.forEach(r -> r.paths().forEach(p -> paths.add(ApiSurface.managementPath(root, p.substring(1)))));
        return List.copyOf(paths);
    }

    /** Whether {@code path} is {@code route} or below it. */
    static boolean matches(String path, String route) {
        return path != null && (path.equals(route) || path.startsWith(route + "/"));
    }
}
