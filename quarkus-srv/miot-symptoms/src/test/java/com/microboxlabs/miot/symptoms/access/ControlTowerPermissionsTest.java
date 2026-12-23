package com.microboxlabs.miot.symptoms.access;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.microboxlabs.miot.core.iam.AccessRegistry;
import com.microboxlabs.miot.core.iam.AccessRules;
import com.microboxlabs.miot.core.iam.BaseRole;
import com.microboxlabs.miot.core.iam.Caller;
import com.microboxlabs.miot.core.iam.CoreAccessCatalog;
import com.microboxlabs.miot.core.iam.CoordinatorAccessCatalog;
import com.microboxlabs.miot.core.iam.OrgPermission;
import com.microboxlabs.miot.symptoms.api.OrgControlTowerAuditResource;
import com.microboxlabs.miot.symptoms.api.OrgControlTowerContactsResource;
import com.microboxlabs.miot.symptoms.api.OrgControlTowerDeviceEventsResource;
import com.microboxlabs.miot.symptoms.api.OrgControlTowerMapResource;
import com.microboxlabs.miot.symptoms.api.OrgControlTowerOperatorsResource;
import com.microboxlabs.miot.symptoms.api.OrgControlTowerSettingsResource;
import com.microboxlabs.miot.symptoms.api.OrgControlTowerTelephonyResource;
import com.microboxlabs.miot.symptoms.api.OrgControlTowerTreatmentsResource;
import com.microboxlabs.miot.symptoms.api.OrgDataSourcesResource;
import com.microboxlabs.miot.symptoms.api.OrgSymptomDefinitionsResource;
import com.microboxlabs.miot.symptoms.api.OrgSymptomFamiliesResource;
import io.quarkus.security.PermissionsAllowed;
import jakarta.ws.rs.DELETE;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.PATCH;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.PUT;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import org.junit.jupiter.api.Test;

class ControlTowerPermissionsTest {

    private static final List<Class<?>> RESOURCES = List.of(OrgControlTowerAuditResource.class,
            OrgControlTowerContactsResource.class, OrgControlTowerDeviceEventsResource.class, OrgControlTowerMapResource.class, OrgControlTowerOperatorsResource.class,
            OrgControlTowerSettingsResource.class,
            OrgControlTowerTelephonyResource.class, OrgControlTowerTreatmentsResource.class, OrgDataSourcesResource.class,
            OrgSymptomDefinitionsResource.class, OrgSymptomFamiliesResource.class);

    private static final String VIEW = ControlTowerAccessCatalog.VIEW;
    private static final String TREAT = ControlTowerAccessCatalog.CASE_TREAT;
    private static final String CONTACT_WRITE = ControlTowerAccessCatalog.CONTACT_WRITE;
    private static final String CONTACT_DELETE = ControlTowerAccessCatalog.CONTACT_DELETE;
    private static final String EDIT = ControlTowerAccessCatalog.SYMPTOM_EDIT;
    private static final String PUBLISH = ControlTowerAccessCatalog.SYMPTOM_PUBLISH;
    private static final String SETTINGS = ControlTowerAccessCatalog.SETTINGS_UPDATE;
    private static final String EVENT_SEND = ControlTowerAccessCatalog.EVENT_SEND;

    /** Every endpoint and the permission it needs. A new endpoint without an entry here fails the test. */
    private static final Map<String, String> EXPECTED = new TreeMap<>(Map.ofEntries(
            Map.entry("OrgControlTowerAuditResource.list", VIEW),
            Map.entry("OrgControlTowerContactsResource.list", VIEW),
            Map.entry("OrgControlTowerContactsResource.page", VIEW),
            Map.entry("OrgControlTowerContactsResource.trip", VIEW),
            Map.entry("OrgControlTowerContactsResource.tripPlaces", VIEW),
            Map.entry("OrgControlTowerContactsResource.facets", VIEW),
            Map.entry("OrgControlTowerContactsResource.get", VIEW),
            Map.entry("OrgControlTowerContactsResource.create", CONTACT_WRITE),
            Map.entry("OrgControlTowerContactsResource.importContacts", CONTACT_WRITE),
            Map.entry("OrgControlTowerContactsResource.update", CONTACT_WRITE),
            Map.entry("OrgControlTowerContactsResource.delete", CONTACT_DELETE),
            Map.entry("OrgControlTowerDeviceEventsResource.send", EVENT_SEND),
            Map.entry("OrgControlTowerMapResource.positions", VIEW + " | " + CoordinatorAccessCatalog.GEOGRAPHIC_VIEW),
            Map.entry("OrgControlTowerMapResource.summary", VIEW + " | " + CoordinatorAccessCatalog.GEOGRAPHIC_VIEW),
            Map.entry("OrgControlTowerMapResource.conditions", VIEW),
            Map.entry("OrgControlTowerMapResource.caseCounts", VIEW),
            Map.entry("OrgControlTowerMapResource.symptoms", VIEW),
            Map.entry("OrgControlTowerMapResource.symptom", VIEW),
            Map.entry("OrgControlTowerMapResource.symptomContext", VIEW),
            Map.entry("OrgControlTowerMapResource.symptomTimeline", VIEW),
            Map.entry("OrgControlTowerMapResource.scriptSamples", VIEW),
            Map.entry("OrgControlTowerMapResource.symptomSignals", VIEW),
            Map.entry("OrgControlTowerMapResource.symptomPositions", VIEW),
            Map.entry("OrgControlTowerMapResource.tripGeofences", VIEW + " | trips:view"),
            Map.entry("OrgControlTowerMapResource.tripPositions", VIEW),
            Map.entry("OrgControlTowerMapResource.tripSymptoms", VIEW),
            Map.entry("OrgControlTowerMapResource.assetPositions", VIEW),
            Map.entry("OrgControlTowerMapResource.assetSignal", VIEW),
            Map.entry("OrgControlTowerOperatorsResource.list", VIEW),
            Map.entry("OrgControlTowerSettingsResource.get", VIEW),
            Map.entry("OrgControlTowerSettingsResource.save", SETTINGS),
            Map.entry("OrgControlTowerTelephonyResource.get", VIEW),
            Map.entry("OrgControlTowerTelephonyResource.save", SETTINGS),
            Map.entry("OrgControlTowerTelephonyResource.webRtcToken", TREAT),
            Map.entry("OrgControlTowerTelephonyResource.callOutcome", VIEW),
            Map.entry("OrgControlTowerTelephonyResource.ringingWhatsAppCalls", VIEW),
            Map.entry("OrgControlTowerTelephonyResource.answerWhatsAppCall", TREAT),
            Map.entry("OrgControlTowerTelephonyResource.reconcile", TREAT),
            Map.entry("OrgControlTowerTelephonyResource.callEnded", TREAT),
            Map.entry("OrgControlTowerTreatmentsResource.listForSymptom", VIEW),
            Map.entry("OrgControlTowerTreatmentsResource.get", VIEW),
            Map.entry("OrgControlTowerTreatmentsResource.open", TREAT),
            Map.entry("OrgControlTowerTreatmentsResource.addAction", TREAT),
            Map.entry("OrgControlTowerTreatmentsResource.close", TREAT),
            Map.entry("OrgControlTowerTreatmentsResource.resume", TREAT),
            Map.entry("OrgControlTowerTreatmentsResource.cancel", TREAT),
            Map.entry("OrgControlTowerTreatmentsResource.abandon", TREAT),
            Map.entry("OrgDataSourcesResource.list", VIEW),
            Map.entry("OrgDataSourcesResource.get", VIEW),
            Map.entry("OrgDataSourcesResource.eventTypes", VIEW),
            Map.entry("OrgDataSourcesResource.ruleVariables", VIEW),
            Map.entry("OrgSymptomDefinitionsResource.stats", VIEW),
            Map.entry("OrgSymptomDefinitionsResource.describe", VIEW),
            Map.entry("OrgSymptomDefinitionsResource.list", VIEW),
            Map.entry("OrgSymptomDefinitionsResource.templates", VIEW),
            Map.entry("OrgSymptomDefinitionsResource.levelResponse", VIEW),
            Map.entry("OrgSymptomDefinitionsResource.get", VIEW),
            Map.entry("OrgSymptomDefinitionsResource.validate", VIEW),
            Map.entry("OrgSymptomDefinitionsResource.preview", VIEW),
            Map.entry("OrgSymptomDefinitionsResource.plan", VIEW),
            Map.entry("OrgSymptomDefinitionsResource.compare", VIEW),
            Map.entry("OrgSymptomDefinitionsResource.importEngine", EDIT),
            Map.entry("OrgSymptomDefinitionsResource.fromTemplate", EDIT),
            Map.entry("OrgSymptomDefinitionsResource.create", EDIT),
            Map.entry("OrgSymptomDefinitionsResource.updateIdentity", EDIT),
            Map.entry("OrgSymptomDefinitionsResource.saveDraft", EDIT),
            Map.entry("OrgSymptomDefinitionsResource.discardDraft", EDIT),
            Map.entry("OrgSymptomDefinitionsResource.fork", EDIT),
            Map.entry("OrgSymptomDefinitionsResource.publish", PUBLISH),
            Map.entry("OrgSymptomDefinitionsResource.rollback", PUBLISH),
            Map.entry("OrgSymptomDefinitionsResource.saveAsTemplate", VIEW),
            Map.entry("OrgSymptomDefinitionsResource.setState", PUBLISH),
            Map.entry("OrgSymptomFamiliesResource.list", VIEW)));

    @Test
    void everyEndpointDeclaresItsOrganizationPermission() {
        Map<String, String> actual = new TreeMap<>();
        for (Class<?> resource : RESOURCES) {
            for (Method method : resource.getDeclaredMethods()) {
                if (!Modifier.isPublic(method.getModifiers()) || !isEndpoint(method)) {
                    continue;
                }
                PermissionsAllowed allowed = method.getAnnotation(PermissionsAllowed.class);
                String name = resource.getSimpleName() + "." + method.getName();
                assertNotNull(allowed, name + " has no @PermissionsAllowed");
                assertEquals(OrgPermission.class, allowed.permission(), name);
                assertArrayEquals(new String[] {"organizationId"}, allowed.params(), name);
                assertFalse(allowed.inclusive(), name + " unexpectedly requires all listed permissions");
                actual.put(name, String.join(" | ", allowed.value()));
            }
        }
        assertEquals(EXPECTED, actual);
    }

    @Test
    void reviewerCanReadMapPositionsAndSummaryWithoutControlTowerWrites() throws NoSuchMethodException {
        AccessRegistry registry = new AccessRegistry(List.of(new CoreAccessCatalog(), new CoordinatorAccessCatalog(),
                new ControlTowerAccessCatalog()));
        Set<String> reviewer = grant(registry, CoordinatorAccessCatalog.REVIEWER);
        for (String endpoint : List.of("positions", "summary")) {
            PermissionsAllowed policy = OrgControlTowerMapResource.class.getMethod(endpoint, String.class)
                    .getAnnotation(PermissionsAllowed.class);
            assertTrue(java.util.Arrays.stream(policy.value()).anyMatch(reviewer::contains), endpoint);
        }
        assertFalse(reviewer.contains(TREAT));
        assertFalse(reviewer.contains(CONTACT_WRITE));
        assertFalse(reviewer.contains(CoordinatorAccessCatalog.TASK_COMPLETE));
        PermissionsAllowed contacts = java.util.Arrays.stream(OrgControlTowerContactsResource.class.getDeclaredMethods())
                .filter(method -> method.getName().equals("list")).findFirst().orElseThrow()
                .getAnnotation(PermissionsAllowed.class);
        assertFalse(java.util.Arrays.stream(contacts.value()).anyMatch(reviewer::contains));
    }

    @Test
    void eachRoleCanDoWhatItsNameSays() {
        AccessRegistry registry = new AccessRegistry(List.of(new CoreAccessCatalog(), new ControlTowerAccessCatalog()));
        Set<String> viewer = grant(registry, ControlTowerAccessCatalog.VIEWER);
        Set<String> operator = grant(registry, ControlTowerAccessCatalog.OPERATOR);
        Set<String> maintainer = grant(registry, ControlTowerAccessCatalog.MAINTAINER);

        assertEquals(Set.of(VIEW), towerPermissions(viewer));
        assertEquals(Set.of(VIEW, TREAT, CONTACT_WRITE), towerPermissions(operator));
        assertEquals(Set.of(VIEW, TREAT, CONTACT_WRITE, CONTACT_DELETE, EDIT, PUBLISH, SETTINGS),
                towerPermissions(maintainer));
        Set<String> sender = grant(registry, ControlTowerAccessCatalog.EVENT_SENDER);
        assertEquals(Set.of(EVENT_SEND), towerPermissions(sender), "a producer's account only sends events");
    }

    @Test
    void legacyPlacesEditRemainsDisabledForEveryBaseRole() {
        String disabled = "controltower:places.edit";
        AccessRegistry registry = new AccessRegistry(List.of(new CoreAccessCatalog(), new ControlTowerAccessCatalog()));
        assertFalse(registry.knowsPermission(disabled));
        for (BaseRole base : BaseRole.values()) {
            for (String role : List.of(ControlTowerAccessCatalog.VIEWER, ControlTowerAccessCatalog.OPERATOR,
                    ControlTowerAccessCatalog.MAINTAINER, ControlTowerAccessCatalog.EVENT_SENDER)) {
                assertFalse(AccessRules.resolve(1L, "example", Caller.user("member@example.com"),
                        new AccessRules.Facts(base, false, Set.of(role)), registry).can(disabled), base + "/" + role);
            }
        }
    }

    @Test
    void theOrganizationsOwnClientOperatesWithoutARole() {
        AccessRegistry registry = new AccessRegistry(List.of(new CoreAccessCatalog(), new ControlTowerAccessCatalog()));
        Set<String> client = AccessRules.resolve(1L, "acme", Caller.client("acme-client"),
                new AccessRules.Facts(null, true, Set.of()), registry).permissions();
        assertEquals(Set.of(VIEW, TREAT, CONTACT_WRITE), towerPermissions(client));
        Set<String> member = AccessRules.resolve(1L, "acme", Caller.user("ana@example.com"),
                new AccessRules.Facts(BaseRole.MEMBER, false, Set.of()), registry).permissions();
        assertEquals(Set.of(), towerPermissions(member), "a member without a role gets no default");
    }

    private static Set<String> towerPermissions(Set<String> permissions) {
        return Set.copyOf(permissions.stream().filter(p -> p.startsWith("controltower:")).toList());
    }

    private static Set<String> grant(AccessRegistry registry, String role) {
        return AccessRules.resolve(1L, "acme", Caller.user("ana@example.com"),
                new AccessRules.Facts(BaseRole.MEMBER, false, Set.of(role)), registry)
                .permissions();
    }

    private static boolean isEndpoint(Method method) {
        return method.isAnnotationPresent(GET.class) || method.isAnnotationPresent(POST.class)
                || method.isAnnotationPresent(PUT.class) || method.isAnnotationPresent(PATCH.class)
                || method.isAnnotationPresent(DELETE.class);
    }
}
