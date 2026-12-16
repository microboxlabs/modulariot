package com.microboxlabs.miot.integrations.auth;

import com.microboxlabs.miot.integrations.domain.CredentialType;
import java.util.Map;
import java.util.Set;

/**
 * Adds credential-derived fields to a JSON request body, for partners that authenticate in the
 * body as well as in headers. Register one {@code @ApplicationScoped} bean per credential type.
 */
public interface CredentialBodySigner {

    boolean supports(CredentialType credentialType);

    /**
     * @param operationPath the operation's path, for signatures that name the called service
     * @throws AuthResolutionException when the credential or the body lacks a field the signature needs
     */
    SignedBody sign(CredentialAuthContext context, String operationPath, Map<String, Object> body);

    /** The body to send and the top-level fields that the HTTP trace masks. */
    record SignedBody(Object body, Set<String> secretFields) {

        public static SignedBody unsigned(Object body) {
            return new SignedBody(body, Set.of());
        }
    }
}
