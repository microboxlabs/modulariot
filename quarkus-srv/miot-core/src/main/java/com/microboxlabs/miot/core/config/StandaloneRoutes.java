package com.microboxlabs.miot.core.config;

import java.util.List;

/**
 * Paths of a component that verifies its own callers and runs without the API. {@code DualJwtAuthMechanism} leaves
 * these paths anonymous, and {@link ApiSurface} serves them when {@code miot.api.enabled=false}.
 */
public interface StandaloneRoutes {

    /** Path prefixes such as {@code /v1/zonar}, relative to the HTTP root path. Empty when the component is off. */
    List<String> paths();

    /** Whether {@code path} is {@code route} or below it. */
    static boolean matches(String path, String route) {
        return path != null && (path.equals(route) || path.startsWith(route + "/"));
    }
}
