package com.microboxlabs.miot.core.billing;

import com.github.tomakehurst.wiremock.WireMockServer;
import com.github.tomakehurst.wiremock.core.WireMockConfiguration;
import com.microboxlabs.miot.core.auth.PlatformTestProfile;
import io.quarkus.test.common.QuarkusTestResourceLifecycleManager;
import java.util.List;
import java.util.Map;

/** {@link PlatformTestProfile} with Mercado Pago pointed at WireMock, trials on and the workers run by hand. */
public class BillingTestProfile extends PlatformTestProfile {

    public static final String WEBHOOK_SECRET = "test-webhook-secret";
    public static final String PUBLIC_KEY = "TEST-public-key";
    public static final String ORIGIN = "https://shop.example.test";
    public static final int READ_TIMEOUT_MS = 1500;

    @Override
    public Map<String, String> getConfigOverrides() {
        Map<String, String> overrides = super.getConfigOverrides();
        overrides.put("miot.billing.mercadopago.access-token", "TEST-token");
        overrides.put("miot.billing.mercadopago.webhook-secret", WEBHOOK_SECRET);
        overrides.put("miot.billing.back-url", "https://app.example.test/billing");
        overrides.put("miot.billing.mercadopago.public-key", PUBLIC_KEY);
        overrides.put("miot.billing.checkout.origins", ORIGIN + ",https://other.example.test");
        overrides.put("miot.billing.checkout.address-rate-limit", "100000");
        overrides.put("miot.billing.trial.enabled", "true");
        overrides.put("quarkus.rest-client.mercadopago.read-timeout", String.valueOf(READ_TIMEOUT_MS));
        overrides.put("miot.billing.notices.every", "off");
        overrides.put("miot.billing.pending-expiry.every", "off");
        overrides.put("miot.billing.intro-end.every", "off");
        overrides.put("miot.billing.reconcile.every", "off");
        overrides.put("miot.billing.promo.rate-limit", "1000");
        overrides.put("quarkus.http.auth.permission.webhooks.paths", "/webhooks/*");
        overrides.put("quarkus.http.auth.permission.webhooks.policy", "permit");
        return overrides;
    }

    @Override
    public List<TestResourceEntry> testResources() {
        return List.of(new TestResourceEntry(MercadoPagoMock.class));
    }

    /** A WireMock server standing in for {@code api.mercadopago.com}. */
    public static class MercadoPagoMock implements QuarkusTestResourceLifecycleManager {

        private static volatile WireMockServer server;

        public static WireMockServer server() {
            return server;
        }

        @Override
        public Map<String, String> start() {
            server = new WireMockServer(WireMockConfiguration.options().dynamicPort()
                    .templatingEnabled(true).globalTemplating(false));
            server.start();
            return Map.of("quarkus.rest-client.mercadopago.url", "http://localhost:" + server.port());
        }

        @Override
        public void stop() {
            if (server != null) {
                server.stop();
                server = null;
            }
        }
    }
}
