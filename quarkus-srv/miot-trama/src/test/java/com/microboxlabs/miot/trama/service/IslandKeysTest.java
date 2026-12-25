package com.microboxlabs.miot.trama.service;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Base64;
import java.util.HexFormat;
import org.junit.jupiter.api.Test;

class IslandKeysTest {

    @Test
    void aTokenIsMtiAnd32RandomBytesAndOnlyItsHashIsKept() throws Exception {
        SecureRandom random = new SecureRandom();
        String token = IslandKeys.newToken(random);

        assertTrue(token.startsWith("mti_"));
        assertEquals(32, Base64.getUrlDecoder().decode(token.substring(4)).length);
        assertTrue(IslandKeys.wellFormedToken(token));
        assertNotEquals(token, IslandKeys.newToken(random));
        assertEquals(HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                .digest(token.getBytes(StandardCharsets.UTF_8))), IslandKeys.tokenHash(token));

        assertFalse(IslandKeys.wellFormedToken(null));
        assertFalse(IslandKeys.wellFormedToken("mti_short"));
        assertFalse(IslandKeys.wellFormedToken("mtx_" + token.substring(4)));
        assertFalse(IslandKeys.wellFormedToken(token + "A"));
    }

    @Test
    void aKeyIs32BytesInBase64urlWithoutPadding() {
        byte[] raw = new byte[32];
        Arrays.fill(raw, (byte) 0xfb);
        String encoded = Base64.getUrlEncoder().withoutPadding().encodeToString(raw);

        assertArrayEquals(raw, IslandKeys.decodeKey(encoded).orElseThrow());
        assertEquals(encoded, IslandKeys.encodeKey(raw));
        assertTrue(IslandKeys.decodeKey(Base64.getUrlEncoder().encodeToString(raw)).isEmpty(), "padding");
        assertTrue(IslandKeys.decodeKey(Base64.getEncoder().withoutPadding().encodeToString(raw)).isEmpty(),
                "standard alphabet");
        assertTrue(IslandKeys.decodeKey(Base64.getUrlEncoder().withoutPadding().encodeToString(new byte[31])).isEmpty());
        assertTrue(IslandKeys.decodeKey(Base64.getUrlEncoder().withoutPadding().encodeToString(new byte[33])).isEmpty());
        assertTrue(IslandKeys.decodeKey(null).isEmpty());
    }

    @Test
    void theEncryptionKeyIdIsTheFirst8BytesOfTheKeysSha256() throws Exception {
        byte[] raw = new byte[32];
        raw[0] = 1;
        byte[] digest = MessageDigest.getInstance("SHA-256").digest(raw);

        String id = IslandKeys.encryptionKeyId(raw);

        assertEquals(HexFormat.of().formatHex(Arrays.copyOf(digest, 8)), id);
        assertTrue(id.matches("[0-9a-f]{16}"));
    }
}
