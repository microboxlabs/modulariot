package com.microboxlabs.miot.edge;

import com.microboxlabs.miot.core.config.StandaloneRoutes;
import com.microboxlabs.miot.edge.zonar.ZonarDriver;
import io.quarkus.vertx.http.runtime.RouteConstants;
import io.vertx.ext.web.Router;
import jakarta.annotation.Priority;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.event.Observes;
import jakarta.inject.Inject;
import java.util.List;
import org.eclipse.microprofile.config.inject.ConfigProperty;

/**
 * The edge paths. With the component on they skip the modulith's JWT mechanism (the edge verifies callers itself)
 * and are served when {@code miot.api.enabled=false}. With it off they answer 404, so API pods do not serve them.
 */
@ApplicationScoped
public class EdgeRoutes implements StandaloneRoutes {

    static final List<String> PATHS = List.of(ZonarDriver.PATH, "/v1/drivers");

    private final boolean enabled;
    private final String root;

    @Inject
    EdgeRoutes(@ConfigProperty(name = "miot.component.edge.enabled", defaultValue = "false") boolean enabled,
            @ConfigProperty(name = "quarkus.http.root-path", defaultValue = "/") String root) {
        this.enabled = enabled;
        this.root = root.endsWith("/") ? root.substring(0, root.length() - 1) : root;
    }

    @Override
    public List<String> paths() {
        return enabled ? PATHS : List.of();
    }

    void routes(@Observes @Priority(1) Router router) {
        if (!enabled) {
            for (String path : PATHS) {
                router.route(root + path).order(RouteConstants.ROUTE_ORDER_BODY_HANDLER - 2)
                        .handler(context -> context.response().setStatusCode(404).end());
                router.route(root + path + "/*").order(RouteConstants.ROUTE_ORDER_BODY_HANDLER - 2)
                        .handler(context -> context.response().setStatusCode(404).end());
            }
        }
    }
}
