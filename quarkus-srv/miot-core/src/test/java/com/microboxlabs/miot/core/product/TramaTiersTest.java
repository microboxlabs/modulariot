package com.microboxlabs.miot.core.product;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.microboxlabs.miot.core.product.ProductPlan.Tier;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.Test;

class TramaTiersTest {

    @Test
    void configurationOverridesOneValueAndKeepsTheRest() {
        Map<String, String> config = Map.of(
                "miot.products.trama.free.boards", "5",
                "miot.products.trama.standard.boards", "unlimited",
                "miot.products.trama.free.teams", "true");
        TramaTiers tiers = new TramaTiers(key -> Optional.ofNullable(config.get(key)));

        assertEquals(5, tiers.of(Tier.FREE).limits().boards());
        assertEquals(3, tiers.of(Tier.FREE).limits().invitedReaders());
        assertTrue(tiers.of(Tier.FREE).features().teams());
        assertNull(tiers.of(Tier.STANDARD).limits().boards());
        assertEquals(TramaTiers.DEFAULTS.get(Tier.MAX), tiers.of(Tier.MAX));
    }

    @Test
    void aBadLimitFailsAtStartup() {
        assertThrows(IllegalArgumentException.class, () -> new TramaTiers(
                key -> key.equals("miot.products.trama.max.members") ? Optional.of("-1") : Optional.empty()));
    }
}
