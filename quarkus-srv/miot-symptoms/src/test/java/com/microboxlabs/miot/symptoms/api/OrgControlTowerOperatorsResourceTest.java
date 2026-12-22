package com.microboxlabs.miot.symptoms.api;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.microboxlabs.miot.core.auth.OrganizationContext;
import com.microboxlabs.miot.core.auth.TenantContext;
import com.microboxlabs.miot.symptoms.cases.InMemoryEngineCases;
import com.microboxlabs.miot.symptoms.domain.OperatorActivity;
import com.microboxlabs.miot.symptoms.service.OperatorService;
import com.microboxlabs.miot.symptoms.service.OperatorService.Operator;
import com.microboxlabs.miot.symptoms.store.OperatorStore;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.List;
import org.junit.jupiter.api.Test;

/** The operators come from the session's organization, which must be the one in the path. */
class OrgControlTowerOperatorsResourceTest {

    private static OrgControlTowerOperatorsResource resource() {
        OrganizationContext org = new OrganizationContext();
        org.setOrganizationId("org-a");
        TenantContext tenant = new TenantContext();
        tenant.setTenantCode("tenant-a");
        OperatorService operators = new OperatorService(new OperatorStore() {
            @Override
            public void seen(String tenantCode, String email, String name, OffsetDateTime at) {
                throw new UnsupportedOperationException();
            }

            @Override
            public List<OperatorActivity> list(String tenantCode, OffsetDateTime seenSince,
                    OffsetDateTime treatingSince) {
                return List.of(new OperatorActivity("op@" + tenantCode, null, OffsetDateTime.now(), null, null,
                        false, null, null));
            }
        }, new InMemoryEngineCases());
        return new OrgControlTowerOperatorsResource(tenant, org, null, null, operators);
    }

    @Test
    void listsTheOperatorsOfTheSessionsOrganization() {
        Response response = resource().list("org-a").await().atMost(Duration.ofSeconds(5));
        assertEquals(200, response.getStatus());
        assertEquals("op@tenant-a", ((Operator) ((List<?>) response.getEntity()).get(0)).email());
    }

    @Test
    void anotherOrganizationInThePathIsRefused() {
        OrgControlTowerOperatorsResource resource = resource();
        WebApplicationException e = assertThrows(WebApplicationException.class, () -> resource.list("org-b"));
        assertEquals(403, e.getResponse().getStatus());
    }
}
