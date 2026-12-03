package com.microboxlabs.miot.core.billing;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.microboxlabs.miot.core.billing.mercadopago.MercadoPagoProvider;
import java.math.BigDecimal;
import org.junit.jupiter.api.Test;

class MercadoPagoAmountsTest {

    private static final ObjectMapper JSON = new ObjectMapper();

    @Test
    void amountsAreReadAsNumbersOrNumericText() throws Exception {
        assertEquals(0, new BigDecimal("19990").compareTo(MercadoPagoProvider.decimal(JSON.readTree("19990"))));
        assertEquals(0, new BigDecimal("450.00").compareTo(MercadoPagoProvider.decimal(JSON.readTree("\"450.00\""))));
        assertNull(MercadoPagoProvider.decimal(JSON.readTree("\"abc\"")));
        assertNull(MercadoPagoProvider.decimal(JSON.readTree("null")));
    }
}
