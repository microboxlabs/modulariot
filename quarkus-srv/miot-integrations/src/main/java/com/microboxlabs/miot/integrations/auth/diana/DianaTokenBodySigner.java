package com.microboxlabs.miot.integrations.auth.diana;

import com.microboxlabs.miot.integrations.auth.AuthResolutionException;
import com.microboxlabs.miot.integrations.auth.CredentialAuthContext;
import com.microboxlabs.miot.integrations.auth.CredentialBodySigner;
import com.microboxlabs.miot.integrations.domain.CredentialType;
import jakarta.enterprise.context.ApplicationScoped;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Signs a Diana Pocket request: sets {@code organizacion} from the credential and adds {@code token}, computed
 * from the body's {@code delegacion} and {@code repartidor} and the last segment of the operation path.
 */
@ApplicationScoped
public class DianaTokenBodySigner implements CredentialBodySigner {

    public static final String ORGANIZATION = "organizacion";
    public static final String DELEGATION = "delegacion";
    public static final String DRIVER = "repartidor";
    public static final String TOKEN = "token";

    @Override
    public boolean supports(CredentialType credentialType) {
        return credentialType == CredentialType.ALERCE_DIANA_TOKEN;
    }

    @Override
    public SignedBody sign(CredentialAuthContext context, String operationPath, Map<String, Object> body) {
        DianaTokenCredential credential;
        try {
            credential = DianaTokenCredential.from(context.publicConfig(), context.secret());
        } catch (IllegalArgumentException e) {
            throw new AuthResolutionException(e.getMessage());
        }
        String delegation = required(body, DELEGATION);
        String driver = required(body, DRIVER);
        String service = service(operationPath);
        Map<String, Object> signed = new LinkedHashMap<>(body);
        // The token covers the values sent, so the body carries them exactly as signed.
        signed.put(DELEGATION, delegation);
        signed.put(DRIVER, driver);
        signed.put(ORGANIZATION, credential.organization());
        String token = credential.token(delegation, service, driver);
        signed.put(TOKEN, token);
        return new SignedBody(signed, Set.of(TOKEN), List.of(token, credential.seed(), credential.password()));
    }

    private static String required(Map<String, Object> body, String field) {
        Object value = body.get(field);
        String text = value == null ? "" : value.toString().trim();
        if (text.isEmpty()) {
            throw new AuthResolutionException("The Diana token needs the body field " + field);
        }
        return text;
    }

    static String service(String operationPath) {
        String path = operationPath == null ? "" : operationPath.trim();
        int query = path.indexOf('?');
        if (query >= 0) {
            path = path.substring(0, query);
        }
        while (path.endsWith("/")) {
            path = path.substring(0, path.length() - 1);
        }
        String service = path.substring(path.lastIndexOf('/') + 1);
        if (service.isEmpty()) {
            throw new AuthResolutionException("The Diana token needs an operation path that names the service");
        }
        return service;
    }
}
