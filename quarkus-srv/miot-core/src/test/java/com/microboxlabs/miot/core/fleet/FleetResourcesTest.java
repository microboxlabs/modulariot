package com.microboxlabs.miot.core.fleet;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

class FleetResourcesTest {

    @Test
    void aNationalNumberMatchesItsInternationalForm() {
        assertTrue(FleetResources.samePhone("9 2253 8237", "+56922538237"));
        assertTrue(FleetResources.samePhone("56922538237", "922538237"));
        assertTrue(FleetResources.samePhone("0056922538237", "+56 9 2253 8237"));
        assertFalse(FleetResources.samePhone("982587276", "922538237"));
    }

    @Test
    void twoInternationalNumbersMatchOnlyWithTheSameCountryCode() {
        assertFalse(FleetResources.samePhone("+351 912345678", "+51 912345678"));
        assertFalse(FleetResources.samePhone("00351912345678", "+51912345678"));
        assertTrue(FleetResources.samePhone("+51 912 345 678", "0051912345678"));
    }

    @Test
    void blankAndShortValues() {
        assertTrue(FleetResources.samePhone(null, " "));
        assertFalse(FleetResources.samePhone("912345678", null));
        assertFalse(FleetResources.samePhone("1234567", "91234567"));
        assertFalse(FleetResources.samePhone("22538237", "922538237"));
    }

    @Test
    void aPlaceholderIsNotAPhone() {
        assertTrue(FleetResources.plausiblePhone("+56 9 2253 8237"));
        assertTrue(FleetResources.plausiblePhone("22538237"));
        assertFalse(FleetResources.plausiblePhone(null));
        assertFalse(FleetResources.plausiblePhone("-"));
        assertFalse(FleetResources.plausiblePhone("sin dato"));
        assertFalse(FleetResources.plausiblePhone("0"));
        assertFalse(FleetResources.plausiblePhone("1234567890123456"));
        assertFalse(FleetResources.plausiblePhone("912345678 " + "x".repeat(60)));
    }

    @Test
    void namesMatchIgnoringCaseAndSpacing() {
        assertTrue(FleetResources.sameName(" Juan  PEREZ ", "juan perez"));
        assertFalse(FleetResources.sameName("Juan Perez", "Juan Pérez"));
        assertFalse(FleetResources.sameName("Juan Perez", null));
    }

    @Test
    void aPlaceholderIsNotAName() {
        assertTrue(FleetResources.plausibleName("Ana Rojas"));
        assertFalse(FleetResources.plausibleName("-"));
        assertFalse(FleetResources.plausibleName("  "));
        assertFalse(FleetResources.plausibleName("12345"));
        assertFalse(FleetResources.plausibleName("N/A"));
        assertFalse(FleetResources.plausibleName("Sin Dato"));
        assertFalse(FleetResources.plausibleName("no informado"));
        assertFalse(FleetResources.plausibleName("Sin Información"));
        assertTrue(FleetResources.plausibleName("Ñuñez Peña"));
        assertFalse(FleetResources.plausibleName("a".repeat(256)));
    }

    @Test
    void aPlaceholderIsNotATaxId() {
        assertTrue(FleetResources.plausibleTaxId("76.123.456-7"));
        assertTrue(FleetResources.plausibleTaxId("20-99999999-1"));
        assertFalse(FleetResources.plausibleTaxId("0"));
        assertFalse(FleetResources.plausibleTaxId("SINDATO"));
        assertFalse(FleetResources.plausibleTaxId(null));
    }
}
