package com.microboxlabs.miot.edge.driver;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;

/** Swagger UI page for one driver's OpenAPI document, served at {@code /v1/<driver>/docs}. */
public final class DocsPage {

    private static final String TEMPLATE = load();

    private DocsPage() {
    }

    public static String render(String title, String openapiUrl) {
        return TEMPLATE.replace("{{title}}", title).replace("{{openapi}}", openapiUrl);
    }

    private static String load() {
        try (InputStream in = DocsPage.class.getResourceAsStream("/edge/docs.html")) {
            if (in == null) {
                throw new IllegalStateException("edge/docs.html is missing");
            }
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
