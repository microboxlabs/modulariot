package com.microboxlabs.miot.core.api;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.microboxlabs.miot.core.model.OrganizationSlugs;
import org.junit.jupiter.api.Test;

/** No organization can take a slug of the platform scope: they start with "_". */
class ReservedSlugTest {

    @Test
    void aSlugStartingWithAnUnderscoreIsRefused() {
        assertFalse("_platform".matches(OrganizationSlugs.PATTERN));
        assertFalse("_acme".matches(OrganizationSlugs.PATTERN));
        assertTrue("acme-north".matches(OrganizationSlugs.PATTERN));
    }
}
