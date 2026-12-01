package com.microboxlabs.miot.edge.auth;

/**
 * A verified caller.
 *
 * @param clientId the token's {@code sub} without the Auth0 {@code @clients} suffix
 * @param keyId the API key id when the caller sent a key, else null
 */
public record EdgeCaller(String clientId, String keyId) {
}
