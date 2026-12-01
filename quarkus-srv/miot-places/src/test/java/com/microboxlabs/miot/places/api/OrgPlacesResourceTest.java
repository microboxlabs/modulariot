package com.microboxlabs.miot.places.api;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.microboxlabs.miot.core.auth.OrganizationContext;
import com.microboxlabs.miot.core.auth.TenantContext;
import com.microboxlabs.miot.core.db.Transactions;
import com.microboxlabs.miot.places.access.PlacesAccessCatalog;
import com.microboxlabs.miot.places.dto.CodeUsageView;
import com.microboxlabs.miot.places.dto.PlaceRequest;
import com.microboxlabs.miot.places.dto.PlaceVersionView;
import com.microboxlabs.miot.places.dto.PlaceView;
import com.microboxlabs.miot.places.service.PlaceService;
import com.microboxlabs.miot.places.service.GeofenceOrganizationScope;
import com.microboxlabs.miot.places.store.InMemoryPlaceStore;
import io.quarkus.security.PermissionsAllowed;
import io.smallrye.mutiny.Uni;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.lang.reflect.Method;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** The tenant and the actor come from the session; saving needs the places edit permission. */
class OrgPlacesResourceTest {

    private static final String ORG = "acme";
    private static final Duration WAIT = Duration.ofSeconds(5);
    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final String CIRCLE = """
            {"type":"Feature","geometry":{"type":"Point","coordinates":[-70,-33]},"properties":{"radius_m":20}}""";

    private final InMemoryPlaceStore store = new InMemoryPlaceStore();
    private boolean hasOwnSource = true;
    private final OrgPlacesResource resource = resource();

    private OrgPlacesResource resource() {
        return resource("acme-client");
    }

    private OrgPlacesResource resource(String tenantCode) {
        OrganizationContext org = new OrganizationContext();
        org.setOrganizationId(ORG);
        org.setUserEmail("ana@example.com");
        TenantContext tenant = new TenantContext();
        tenant.setClientId(tenantCode);
        tenant.setTenantCode(tenantCode);
        GeofenceOrganizationScope scope = new GeofenceOrganizationScope() {
            @Override
            public Uni<Boolean> allows(String organizationId) {
                return Uni.createFrom().item(hasOwnSource);
            }
        };
        return new OrgPlacesResource(tenant, org, null, null, new PlaceService(store, Transactions.none()), scope);
    }

    private static Response call(Uni<Response> uni) {
        return uni.await().atMost(WAIT);
    }

    private static PlaceRequest circle(String name) throws Exception {
        return new PlaceRequest("geofence", null, "ROT", name, null, null, null, null, null, MAPPER.readTree(CIRCLE),
                null, null, null, null, null);
    }

    @Test
    void createsInTheSessionsTenantAsTheSessionsUser() throws Exception {
        Response created = call(resource.create(ORG, circle("Rotonda")));
        assertEquals(201, created.getStatus());
        PlaceView view = (PlaceView) created.getEntity();
        assertEquals("ana@example.com", view.createdBy());
        assertEquals(20, view.geojson().path("properties").path("radius_m").asInt());
        assertEquals("acme-client", store.find("acme-client", java.util.UUID.fromString(view.id())).orElseThrow()
                .tenantCode());

        @SuppressWarnings("unchecked")
        List<PlaceView> listed = (List<PlaceView>) call(resource.list(ORG, "geofence", null, null, null, null))
                .getEntity();
        assertEquals(List.of("Rotonda"), listed.stream().map(PlaceView::name).toList());
        assertEquals("1.0.0", view.currentVersion());
    }

    @Test
    void aSelfServiceTenantCodeListsNothingAndSavesUnderItself() throws Exception {
        String tenant = "org-3f2a9c1e-8b7d-4e6f-a1b2-c3d4e5f60718";
        OrgPlacesResource own = resource(tenant);
        call(resource.create(ORG, circle("Ajena")));

        Response listed = call(own.list(ORG, "geofence", null, null, null, null));
        assertEquals(200, listed.getStatus());
        assertEquals(List.of(), listed.getEntity());

        PlaceView created = (PlaceView) call(own.create(ORG, circle("Propia"))).getEntity();
        assertEquals(tenant, store.find(tenant, java.util.UUID.fromString(created.id())).orElseThrow().tenantCode());
    }

    @Test
    void anEditWithoutAVersionIsABadRequestAndOneWithItIsTheNextVersion() throws Exception {
        PlaceView created = (PlaceView) call(resource.create(ORG, circle("Rotonda"))).getEntity();
        assertEquals(400, call(resource.update(ORG, created.id(), circle("Rotonda Norte"))).getStatus());

        PlaceRequest r = circle("Rotonda Norte");
        PlaceRequest edit = new PlaceRequest(r.kind(), null, r.externalCode(), r.name(), null, null, null, null, null,
                r.geojson(), null, null, null, null,
                new PlaceRequest.VersionRequest("PATCH", "Nombre", List.of()));
        PlaceView edited = (PlaceView) call(resource.update(ORG, created.id(), edit)).getEntity();
        assertEquals("1.0.1", edited.currentVersion());
        assertEquals(List.of(), edited.inners());

        @SuppressWarnings("unchecked")
        List<PlaceVersionView> versions = (List<PlaceVersionView>) call(resource.versions(ORG, created.id()))
                .getEntity();
        assertEquals(List.of("1.0.0", "1.0.1"), versions.stream().map(PlaceVersionView::version).toList());
        assertEquals("Rotonda Norte", versions.get(1).snapshot().path("name").asText());
    }

    @Test
    void saysWhetherACodeIsTaken() throws Exception {
        PlaceView created = (PlaceView) call(resource.create(ORG, circle("Rotonda"))).getEntity();

        CodeUsageView taken = (CodeUsageView) call(resource.codeUsage(ORG, "rot")).getEntity();
        assertTrue(taken.inUse());
        assertEquals(created.id(), taken.placeId());
        assertEquals("Rotonda", taken.name());

        assertFalse(((CodeUsageView) call(resource.codeUsage(ORG, "OTRO")).getEntity()).inUse());
        assertEquals(400, call(resource.codeUsage(ORG, " ")).getStatus());
    }

    @Test
    void mapsBadInputMissingPlacesAndBadIds() throws Exception {
        PlaceRequest noKind = new PlaceRequest(null, null, null, "Sin tipo", null, null, null, null, null,
                MAPPER.readTree(CIRCLE), null, null, null, null, null);
        assertEquals(400, call(resource.create(ORG, noKind)).getStatus());
        assertEquals(404, call(resource.get(ORG, "00000000-0000-0000-0000-000000000001")).getStatus());
        assertEquals(400, call(resource.get(ORG, "not-a-uuid")).getStatus());
        assertEquals(404, call(resource.delete(ORG, "NO-EXISTE")).getStatus());
        assertEquals(400, call(resource.delete(ORG, " ")).getStatus());
        @SuppressWarnings("unchecked")
        Map<String, String> body = (Map<String, String>) call(resource.create(ORG, noKind)).getEntity();
        assertEquals("kind must be one of [geofence, inner_geofence, route]", body.get("error"));
    }

    @Test
    void anotherOrganizationInThePathIsForbidden() throws Exception {
        var circle = circle("Ajena");
        WebApplicationException e = assertThrows(WebApplicationException.class, () -> resource.create("other", circle));
        assertEquals(403, e.getResponse().getStatus());
    }

    @Test
    void aSharedClientSubAccountCannotReadOrChangeItsParentsPlaces() throws Exception {
        PlaceRequest request = circle("Example yard");
        PlaceView parent = (PlaceView) call(resource.create(ORG, request)).getEntity();
        hasOwnSource = false;

        assertEquals(403, call(resource.list(ORG, null, null, null, null, null)).getStatus());
        assertEquals(403, call(resource.codeUsage(ORG, "ROT")).getStatus());
        assertEquals(403, call(resource.get(ORG, parent.id())).getStatus());
        assertEquals(403, call(resource.versions(ORG, parent.id())).getStatus());
        assertEquals(403, call(resource.create(ORG, request)).getStatus());
        assertEquals(403, call(resource.update(ORG, parent.id(), request)).getStatus());
        assertEquals(403, call(resource.delete(ORG, "ROT")).getStatus());

        hasOwnSource = true;
        assertEquals(200, call(resource.get(ORG, parent.id())).getStatus());
        assertEquals(1, store.versions("acme-client", java.util.UUID.fromString(parent.id())).size());
    }

    @Test
    void savingNeedsTheLugaresEditPermissionOnly() throws NoSuchMethodException {
        String[] edit = {PlacesAccessCatalog.WRITE};
        assertArrayEquals(edit, permissions(OrgPlacesResource.class.getMethod("create", String.class,
                PlaceRequest.class)));
        assertArrayEquals(edit, permissions(OrgPlacesResource.class.getMethod("update", String.class, String.class,
                PlaceRequest.class)));
        assertArrayEquals(edit, permissions(OrgPlacesResource.class.getMethod("delete", String.class,
                String.class)));
        assertEquals("places:write", PlacesAccessCatalog.WRITE);
    }

    private static String[] permissions(Method method) {
        return method.getAnnotation(PermissionsAllowed.class).value();
    }
}
