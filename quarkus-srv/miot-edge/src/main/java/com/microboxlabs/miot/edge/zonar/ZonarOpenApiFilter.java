package com.microboxlabs.miot.edge.zonar;

import io.quarkus.smallrye.openapi.OpenApiFilter;
import java.util.LinkedList;
import java.util.Arrays;
import java.util.Deque;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.microprofile.openapi.OASFactory;
import org.eclipse.microprofile.openapi.OASFilter;
import org.eclipse.microprofile.openapi.models.Components;
import org.eclipse.microprofile.openapi.models.OpenAPI;
import org.eclipse.microprofile.openapi.models.Operation;
import org.eclipse.microprofile.openapi.models.PathItem;
import org.eclipse.microprofile.openapi.models.Paths;
import org.eclipse.microprofile.openapi.models.media.Content;
import org.eclipse.microprofile.openapi.models.media.Schema;
import org.eclipse.microprofile.openapi.models.security.SecurityScheme;

/**
 * The {@code zonar} OpenAPI document ({@code /q/openapi-zonar}): its own title, server and bearer security scheme,
 * and only the schemas its operations reference.
 */
@OpenApiFilter(documentNames = ZonarOpenApiFilter.DOCUMENT)
public class ZonarOpenApiFilter implements OASFilter {

    public static final String DOCUMENT = "zonar";
    static final String SERVER = "https://ingest.streamhub.cl";
    static final String SCHEME = "bearer";
    private static final String PREFIX = "#/components/schemas/";

    @Override
    public void filterOpenAPI(OpenAPI openAPI) {
        openAPI.info(OASFactory.createInfo()
                .title("ModularIoT Ingest: Zonar")
                .version(openAPI.getInfo() != null ? openAPI.getInfo().getVersion() : "1")
                .description("Zonar/GPSTrackIt webhook readings published as ModularIoT GPS frames."));
        openAPI.servers(List.of(OASFactory.createServer().url(SERVER)));
        openAPI.tags(openAPI.getTags() == null ? null
                : openAPI.getTags().stream().filter(t -> "Zonar".equals(t.getName())).toList());
        if (openAPI.getComponents() == null) {
            openAPI.components(OASFactory.createComponents());
        }
        Components components = openAPI.getComponents();
        if (components.getSecuritySchemes() != null) {
            List.copyOf(components.getSecuritySchemes().keySet()).forEach(components::removeSecurityScheme);
        }
        components.addSecurityScheme(SCHEME, OASFactory.createSecurityScheme()
                .type(SecurityScheme.Type.HTTP)
                .scheme("bearer")
                .description("Auth0 M2M token with the asset:track:write scope, or a MIOT API key (miot_sk_...)"));
        openAPI.security(List.of(OASFactory.createSecurityRequirement().addScheme(SCHEME)));
        if (openAPI.getPaths() != null && openAPI.getPaths().getPathItems() != null) {
            openAPI.getPaths().getPathItems().values().forEach(item -> item.getOperations().values()
                    .forEach(op -> op.setSecurity(null)));
        }
        Map<String, Schema> schemas = components.getSchemas();
        if (schemas != null) {
            Set<String> used = referenced(openAPI.getPaths(), schemas);
            List.copyOf(schemas.keySet()).stream()
                    .filter(name -> !used.contains(name))
                    .forEach(components::removeSchema);
        }
    }

    /** Schema names referenced from the operations, followed through the schemas they reference. */
    static Set<String> referenced(Paths paths, Map<String, Schema> schemas) {
        Deque<Schema> pending = new LinkedList<>();
        if (paths != null && paths.getPathItems() != null) {
            for (PathItem item : paths.getPathItems().values()) {
                if (item.getOperations() == null) {
                    continue;
                }
                for (Operation op : item.getOperations().values()) {
                    if (op.getRequestBody() != null) {
                        add(pending, op.getRequestBody().getContent());
                    }
                    if (op.getResponses() != null && op.getResponses().getAPIResponses() != null) {
                        op.getResponses().getAPIResponses().values().forEach(r -> add(pending, r.getContent()));
                    }
                    if (op.getParameters() != null) {
                        op.getParameters().forEach(p -> {
                            pending.add(p.getSchema());
                            add(pending, p.getContent());
                        });
                    }
                }
            }
        }
        Set<String> used = new HashSet<>();
        while (!pending.isEmpty()) {
            Schema schema = pending.pop();
            if (schema == null) {
                continue;
            }
            String ref = schema.getRef();
            if (ref != null && ref.startsWith(PREFIX)) {
                String name = ref.substring(PREFIX.length());
                if (used.add(name)) {
                    pending.add(schemas.get(name));
                }
            }
            if (schema.getProperties() != null) {
                pending.addAll(schema.getProperties().values());
            }
            pending.add(schema.getItems());
            pending.add(schema.getAdditionalPropertiesSchema());
            pending.add(schema.getNot());
            for (List<Schema> list : Arrays.asList(schema.getAllOf(), schema.getAnyOf(), schema.getOneOf())) {
                if (list != null) {
                    pending.addAll(list);
                }
            }
        }
        return used;
    }

    private static void add(Deque<Schema> pending, Content content) {
        if (content != null && content.getMediaTypes() != null) {
            content.getMediaTypes().values().forEach(m -> pending.add(m.getSchema()));
        }
    }
}
