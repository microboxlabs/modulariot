package com.microboxlabs.miot.edge.driver;

import com.fasterxml.jackson.annotation.JsonProperty;

/** What {@code GET /v1/drivers} lists for a driver. */
public record DriverDescriptor(
        String name,
        String format,
        String transport,
        String path,
        @JsonProperty("validate_path") String validatePath,
        String openapi,
        String docs,
        String version) {
}
