package com.microboxlabs.miot.edge.driver;

/** JSON paths in the provider payload, as the provider sent them, of the values a frame check can reject. */
public record SourcePaths(String latitude, String longitude, String timestamp, String requestId) {
}
