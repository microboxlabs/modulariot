package com.microboxlabs.miot.trama.service;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.List;
import org.junit.jupiter.api.Test;

class RemoteConfigTest {

    private static final String KEY = "0123456789abcdef";
    private static final String OLD_KEY = "fedcba9876543210";

    @Test
    void anIslandWithoutPlanOrConnectionsGetsTheEmptyBodies() throws Exception {
        RemoteConfig config = RemoteConfig.of(null, List.of(), null, null);

        assertEquals("{\"format\":1,\"number\":0,\"recipes\":[],\"requests\":[],\"limits\":{},\"serveTables\":false}",
                text(config.plan()));
        assertEquals("{\"format\":1,\"connections\":[],\"boardServer\":null}", text(config.connections()));
        assertArrayEquals(sha256(config.plan(), config.connections()), config.hash());
        assertEquals(64, config.hashHex().length());
    }

    @Test
    void sendsOnlyValuesSealedForTheCurrentKeySortedByName() throws Exception {
        String plan = PlanDocument.fromStored(PlanDocument.EMPTY).render(4);
        List<RemoteConfig.Sealed> sealed = List.of(
                new RemoteConfig.Sealed("erp", "POSTGRESQL", "c2VhbGVkLWVycA==", KEY),
                new RemoteConfig.Sealed("crm", "SALESFORCE", "c2VhbGVkLWNybQ==", KEY),
                new RemoteConfig.Sealed("viejo", "POSTGRESQL", "c2VhbGVkLXZpZWpv", OLD_KEY));
        RemoteConfig config = RemoteConfig.of(plan, sealed,
                new RemoteConfig.BoardServer("AAAAAAAAAAAAAAAAAAAAAA", "c2VhbGVkLWJvYXJk", KEY), KEY);

        assertEquals(plan, text(config.plan()));
        assertEquals("{\"format\":1,\"connections\":["
                + "{\"name\":\"crm\",\"type\":\"SALESFORCE\",\"sealed\":\"c2VhbGVkLWNybQ==\"},"
                + "{\"name\":\"erp\",\"type\":\"POSTGRESQL\",\"sealed\":\"c2VhbGVkLWVycA==\"}],"
                + "\"boardServer\":{\"runnerId\":\"AAAAAAAAAAAAAAAAAAAAAA\",\"sealed\":\"c2VhbGVkLWJvYXJk\"}}",
                text(config.connections()));
        assertArrayEquals(sha256(config.plan(), config.connections()), config.hash());
        assertArrayEquals(config.hash(), RemoteConfig.of(plan, sealed.reversed(),
                new RemoteConfig.BoardServer("AAAAAAAAAAAAAAAAAAAAAA", "c2VhbGVkLWJvYXJk", KEY), KEY).hash(),
                "the same values give the same bytes");

        RemoteConfig afterNewKey = RemoteConfig.of(plan, sealed,
                new RemoteConfig.BoardServer("AAAAAAAAAAAAAAAAAAAAAA", "c2VhbGVkLWJvYXJk", KEY), OLD_KEY);
        assertTrue(text(afterNewKey.connections()).contains("viejo"));
        assertTrue(text(afterNewKey.connections()).endsWith("\"boardServer\":null}"));
        assertNotEquals(config.hashHex(), afterNewKey.hashHex());
    }

    private static String text(byte[] bytes) {
        return new String(bytes, StandardCharsets.UTF_8);
    }

    private static byte[] sha256(byte[] plan, byte[] connections) throws Exception {
        ByteArrayOutputStream all = new ByteArrayOutputStream();
        all.write(plan);
        all.write(0);
        all.write(connections);
        return MessageDigest.getInstance("SHA-256").digest(all.toByteArray());
    }
}
