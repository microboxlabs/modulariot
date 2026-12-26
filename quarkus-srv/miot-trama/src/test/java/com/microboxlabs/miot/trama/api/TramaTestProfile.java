package com.microboxlabs.miot.trama.api;

import io.quarkus.test.junit.QuarkusTestProfile;
import java.util.HashMap;
import java.util.Map;

/** The modulith's auth and datasource settings for the Trama endpoints, with the core and trama migrations. */
public class TramaTestProfile implements QuarkusTestProfile {

    public static final String AUDIENCE = "https://api.example.test";
    public static final String STAFF = "staff@example.test";
    public static final String ORIGIN = "https://trama.example.test";

    @Override
    public Map<String, String> getConfigOverrides() {
        Map<String, String> c = new HashMap<>();
        c.put("miot.component.trama.enabled", "true");

        c.put("miot.auth.rs256-issuer", TestAuth.ISSUER);
        c.put("miot.auth.rs256-audience", TestAuth.WEB_AUDIENCE);
        c.put("miot.auth.jwks-url", "http://localhost:${quarkus.http.test-port:8081}/_test/oidc/jwks");
        c.put("miot.auth.hs256-issuer", TestAuth.ISSUER);
        c.put("miot.auth.hs256-secret", "test-hs256-secret-please-rotate-32-bytes-min!");
        c.put("miot.auth.hs256-audience", "https://api.miot.test/m2m");
        c.put("miot.iam.key-assertion.audiences", AUDIENCE);
        c.put("miot.platform.owner-emails", STAFF);
        c.put("miot.billing.checkout.origins", ORIGIN);

        c.put("miot.alfresco.auth", "stub");
        c.put("quarkus.arc.exclude-types",
                "com.microboxlabs.miot.core.alfresco.RealAlfrescoDirectoryClient,"
                        + "com.microboxlabs.miot.core.alfresco.RealAlfrescoGroupAdminClient,"
                        + "com.microboxlabs.miot.core.alfresco.RealAlfrescoMembershipClient");

        c.put("quarkus.http.auth.permission.api.paths", "/api/*");
        c.put("quarkus.http.auth.permission.api.policy", "authenticated");
        c.put("quarkus.http.auth.permission.public.paths", "/_test/*,/q/*");
        c.put("quarkus.http.auth.permission.public.policy", "permit");
        c.put("quarkus.http.auth.permission.trama-enroll.paths", "/api/v1/trama/islands/enroll");
        c.put("quarkus.http.auth.permission.trama-enroll.policy", "permit");
        c.put("quarkus.websockets-next.server.max-frame-size", "1048576");
        c.put("quarkus.websockets-next.server.max-message-size", "1048576");
        // The test client then sends each message in one frame, as the island does.
        c.put("quarkus.websockets-next.client.max-frame-size", "1048576");
        c.put("quarkus.websockets-next.client.max-message-size", "1048576");

        c.put("quarkus.datasource.db-kind", "postgresql");
        c.put("quarkus.flyway.migrate-at-start", "true");
        c.put("quarkus.flyway.locations", "db/migration/core,db/migration/trama");
        c.put("quarkus.flyway.schemas", "miot_core");
        c.put("quarkus.flyway.create-schemas", "true");
        c.put("quarkus.hibernate-orm.schema-management.strategy", "none");
        c.put("quarkus.hibernate-orm.physical-naming-strategy",
                "org.hibernate.boot.model.naming.CamelCaseToUnderscoresNamingStrategy");
        return c;
    }
}
