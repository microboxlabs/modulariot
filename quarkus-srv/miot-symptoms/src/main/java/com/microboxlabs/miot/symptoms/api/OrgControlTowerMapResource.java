package com.microboxlabs.miot.symptoms.api;

import com.microboxlabs.miot.symptoms.cases.EngineCase;
import com.microboxlabs.miot.symptoms.cases.EngineCase.TreatmentState;
import com.microboxlabs.miot.symptoms.cases.EngineCaseService;
import com.microboxlabs.miot.symptoms.cases.EngineCaseService.Viewer;
import com.microboxlabs.miot.symptoms.cases.EngineCaseStore.OperatorScope;
import io.smallrye.mutiny.infrastructure.Infrastructure;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.microboxlabs.miot.core.auth.OrganizationContext;
import com.microboxlabs.miot.core.auth.TenantContext;
import com.microboxlabs.miot.core.iam.OrgPermission;
import com.microboxlabs.miot.core.iam.CoordinatorAccessCatalog;
import com.microboxlabs.miot.core.permission.OrganizationRoleService;
import com.microboxlabs.miot.symptoms.access.ControlTowerAccessCatalog;
import com.microboxlabs.miot.symptoms.map.ControlTowerMapService;
import com.microboxlabs.miot.symptoms.map.ControlTowerTreatmentService;
import com.microboxlabs.miot.symptoms.map.TripWindows;
import com.microboxlabs.miot.symptoms.service.TreatmentService;
import io.quarkus.arc.properties.IfBuildProperty;
import io.quarkus.security.Authenticated;
import io.quarkus.security.PermissionsAllowed;
import io.quarkus.security.identity.SecurityIdentity;
import io.smallrye.mutiny.Uni;
import jakarta.inject.Inject;
import jakarta.enterprise.inject.Instance;
import com.microboxlabs.miot.core.trips.TripGeofences;
import com.microboxlabs.miot.core.gps.SignalStates;
import com.microboxlabs.miot.symptoms.map.SignalStateFields;
import java.time.Clock;
import java.time.Duration;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.core.Context;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.core.UriInfo;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.UUID;
import java.util.function.Supplier;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import org.eclipse.microprofile.openapi.annotations.Operation;
import org.eclipse.microprofile.openapi.annotations.security.SecurityRequirement;
import org.eclipse.microprofile.openapi.annotations.tags.Tag;

/**
 * The map, the dashboard counters and the treatment page, read from the GPS database as the organization. Answers
 * 404 for a symptom or trip outside the organization, and 503 when the GPS data cannot be read.
 *
 * <p>With {@code miot.symptoms.legacy.enabled=false} the symptoms are the evaluator's cases only: the list, the
 * counters and the summary read no GPS database symptoms, the positions carry each vehicle's level from its open
 * cases, and a GPS database symptom (positive id) is 404.
 */
@Path("/api/v1/orgs/{organizationId}/control-tower/map")
@Produces(MediaType.APPLICATION_JSON)
@Tag(name = "Control Tower — Map", description = "Asset positions and symptom counts from the GPS database")
@SecurityRequirement(name = "oidc")
@Authenticated
@IfBuildProperty(name = "miot.component.symptoms.enabled", stringValue = "true")
public class OrgControlTowerMapResource extends ControlTowerResourceSupport {

    private final TenantContext tenantContext;
    private final ControlTowerMapService map;
    private final ControlTowerTreatmentService treatments;
    private final EngineCaseService cases;
    private final TreatmentService caseTreatments;
    private final TripWindows tripWindows;
    private final Instance<TripGeofences> tripGeofences;
    private final boolean legacy;
    private final Instance<SignalStates> signals;
    private final Clock clock;
    /** Past this silence an asset the detector no longer knows is offline since its position. */
    private final Duration maxSilence;
    private static final String GPS_UNAVAILABLE = "GPS data is not available";
    private static final String OPERATOR = "operator";
    private static final String TREATMENT = "treatment";
    private static final String TOTAL_ROWS = "total_rows";
    private static final String PAGE_SIZE = "page_size";
    private static final String GPS_PAGE_SIZE = "p_page_size";
    private static final String GPS_PAGE = "p_page";
    private static final String SYMPTOM_NAMES = "symptom_name_list";

    @Inject
    public OrgControlTowerMapResource(
            TenantContext tenantContext,
            OrganizationContext organizationContext,
            OrganizationRoleService roleService,
            SecurityIdentity identity,
            ControlTowerMapService map,
            ControlTowerTreatmentService treatments,
            EngineCaseService cases,
            TreatmentService caseTreatments,
            TripWindows tripWindows,
            Instance<TripGeofences> tripGeofences,
            Instance<SignalStates> signals,
            @ConfigProperty(name = "miot.symptoms.legacy.enabled", defaultValue = "true") boolean legacy,
            @ConfigProperty(name = "miot.symptoms.lost-signal.max-silence", defaultValue = "P1D") Duration maxSilence) {
        this(tenantContext, organizationContext, roleService, identity,
                new MapServices(map, treatments, cases, caseTreatments, tripWindows, tripGeofences, signals),
                Clock.systemUTC(), legacy, maxSilence);
    }

    record MapServices(ControlTowerMapService map, ControlTowerTreatmentService treatments,
            EngineCaseService cases, TreatmentService caseTreatments, TripWindows tripWindows,
            Instance<TripGeofences> tripGeofences, Instance<SignalStates> signals) {
    }

    OrgControlTowerMapResource(
            TenantContext tenantContext,
            OrganizationContext organizationContext,
            OrganizationRoleService roleService,
            SecurityIdentity identity,
            MapServices services,
            Clock clock, boolean legacy, Duration maxSilence) {
        super(tenantContext, organizationContext, roleService, identity);
        this.tenantContext = tenantContext;
        this.map = services.map();
        this.treatments = services.treatments();
        this.cases = services.cases();
        this.caseTreatments = services.caseTreatments();
        this.tripWindows = services.tripWindows();
        this.tripGeofences = services.tripGeofences();
        this.legacy = legacy;
        this.signals = services.signals();
        this.clock = clock;
        this.maxSilence = maxSilence;
    }

    @GET
    @Path("/positions")
    @Operation(operationId = "listMapPositions", summary = "Last position of each of the organization's assets",
            description = "Each position has signal: the lost-signal detector's state of its asset (state online, "
                    + "offline or unknown; offline_since, last_frame_at, silence_s, expected_s when known).")
    @PermissionsAllowed(value = {ControlTowerAccessCatalog.VIEW, CoordinatorAccessCatalog.GEOGRAPHIC_VIEW},
            permission = OrgPermission.class, params = "organizationId")
    public Uni<Response> positions(@PathParam("organizationId") String organizationId) {
        String tenant = tenantCode(organizationId);
        return answer(() -> map.positions(tenantContext.getClientId())
                .emitOn(Infrastructure.getDefaultWorkerPool())
                .map(p -> SignalStateFields.withSignal(p, signalStates(), clock.instant(), maxSilence))
                .map(p -> legacy ? p : cases.withCaseLevels(tenant, p)));
    }

    @GET
    @Path("/assets/{assetId}/signal")
    @Operation(operationId = "getMapAssetSignal", summary = "Whether the asset's GPS signal is arriving",
            description = "The lost-signal detector's state: offline once the time since the newest frame arrived "
                    + "passes the silence expected for the vehicle. state online, offline or unknown (no profile); "
                    + "offline_since (the newest frame's GPS time, when offline), last_frame_at, silence_s and "
                    + "expected_s when known. 404 when the asset is not among the organization's positions.")
    @PermissionsAllowed(value = ControlTowerAccessCatalog.VIEW, permission = OrgPermission.class,
            params = "organizationId")
    public Uni<Response> assetSignal(@PathParam("organizationId") String organizationId,
            @PathParam("assetId") String assetId) {
        tenantCode(organizationId);
        return answer(() -> map.positions(tenantContext.getClientId())
                .emitOn(Infrastructure.getDefaultWorkerPool())
                .map(p -> SignalStateFields.one(p, assetId, signalStates(), clock.instant(), maxSilence)));
    }

    private SignalStates signalStates() {
        return signals.isResolvable() ? signals.get() : null;
    }

    @GET
    @Path("/summary")
    @Operation(operationId = "getMapSummary", summary = "Service, fleet and symptom totals shown beside the map")
    @PermissionsAllowed(value = {ControlTowerAccessCatalog.VIEW, CoordinatorAccessCatalog.GEOGRAPHIC_VIEW},
            permission = OrgPermission.class, params = "organizationId")
    public Uni<Response> summary(@PathParam("organizationId") String organizationId) {
        String tenant = tenantCode(organizationId);
        if (!legacy) {
            return answer(() -> blocking(() -> cases.summary(tenant)));
        }
        return answer(() -> map.summary(tenantContext.getClientId()));
    }

    @GET
    @Path("/conditions")
    @Operation(operationId = "countSymptomConditions", summary = "Symptom counts by condition",
            description = "Active symptoms, with the evaluator's open cases, or with from and to (ISO-8601) the "
                    + "symptoms created in that range. operator counts the evaluator's cases whose current level "
                    + "goes to the operators (required), those that do not (none) or both (all); without it, the "
                    + "open cases that go to the operators, or with dates every case. With none, the GPS database's "
                    + "symptoms are not counted. Any other value is a 400.")
    @PermissionsAllowed(value = ControlTowerAccessCatalog.VIEW, permission = OrgPermission.class,
            params = "organizationId")
    public Uni<Response> conditions(
            @PathParam("organizationId") String organizationId,
            @QueryParam("from") String from,
            @QueryParam("to") String to,
            @QueryParam(OPERATOR) String operator) {
        String tenant = tenantCode(organizationId);
        if (!legacy) {
            return answer(() -> {
                OperatorScope scope = OperatorScope.parse(operator);
                return blocking(() -> cases.caseCounts(tenant, from, to, scope));
            });
        }
        return answer(() -> {
            OperatorScope scope = OperatorScope.parse(operator);
            if (scope == OperatorScope.NONE) {
                // Every GPS database symptom goes to the operators.
                return blocking(() -> cases.caseCounts(tenant, from, to, scope));
            }
            Uni<JsonNode> gps = map.conditions(tenantContext.getClientId(), from, to);
            if (notBlank(from) || notBlank(to)) {
                if (scope == null) {
                    return gps;
                }
                return gps.onFailure(ControlTowerMapService.UnavailableException.class).recoverWithNull()
                        .emitOn(Infrastructure.getDefaultWorkerPool())
                        .map(counts -> historicalCounts(counts, cases.caseCounts(tenant, from, to, scope)));
            }
            // As in the symptom list: the open cases count even when the GPS database cannot be read.
            return gps.onFailure(ControlTowerMapService.UnavailableException.class).recoverWithNull()
                    .emitOn(Infrastructure.getDefaultWorkerPool())
                    .map(counts -> {
                        JsonNode out = cases.withOpenCaseCounts(tenant, counts, scope);
                        if (counts == null && out.isEmpty()) {
                            throw new ControlTowerMapService.UnavailableException(GPS_UNAVAILABLE);
                        }
                        return out;
                    });
        });
    }

    private static boolean notBlank(String s) {
        return s != null && !s.isBlank();
    }

    @GET
    @Path("/case-counts")
    @Operation(operationId = "countMapCases",
            summary = "The evaluator's cases by condition and the vehicles on a trip, for the list's filters",
            description = "Takes the symptom list's query parameters, including operator (see listMapSymptoms); p_icu_code and paging "
                    + "are ignored, any other parameter is a 400. conditions: the cases the list shows, by the GPS "
                    + "database's condition keys; without dates the open cases (Under Treatment while one has an "
                    + "open treatment, held cases separately as Ignored), with dates the cases active in the range "
                    + "by level. vehicles_on_trip: the "
                    + "vehicles on a trips-module trip that departed and has not ended, filtered by trip, vehicle, "
                    + "driver, carrier, origin and destination. treatment (untreated, in_treatment or treated) "
                    + "keeps the cases in that treatment state, and then only the evaluator's cases are counted; "
                    + "treatment_states counts the cases by treatment state without that filter. "
                    + "With legacy enabled and an explicit required/all operator "
                    + "scope, conditions also counts GPS symptoms for the same filters; none leaves them out.")
    @PermissionsAllowed(value = ControlTowerAccessCatalog.VIEW, permission = OrgPermission.class,
            params = "organizationId")
    public Uni<Response> caseCounts(@PathParam("organizationId") String organizationId, @Context UriInfo uri) {
        String tenant = tenantCode(organizationId);
        Map<String, String> filters = new LinkedHashMap<>();
        uri.getQueryParameters().forEach((name, values) -> filters.put(name, values.isEmpty() ? null : values.get(0)));
        String operator = filters.remove(OPERATOR);
        String treatment = filters.remove(TREATMENT);
        return answer(() -> {
            Map<String, String> checked = ControlTowerMapService.symptomFilters(filters);
            OperatorScope scope = OperatorScope.parse(operator);
            Viewer viewer = new Viewer(scope, TreatmentState.parse(treatment), null);
            Uni<JsonNode> engine = blocking(() -> cases.filteredCounts(tenant, checked, viewer));
            // A GPS database symptom has no treatment state: only the evaluator's cases match one.
            if (!legacy || scope == null || scope == OperatorScope.NONE || viewer.treatment() != null) {
                return engine;
            }
            String client = tenantContext.getClientId();
            return engine.chain(counted -> map.filteredConditions(client, checked)
                    .onFailure(ControlTowerMapService.UnavailableException.class).recoverWithNull()
                    .map(gps -> {
                        ObjectNode out = counted.deepCopy();
                        out.set("conditions", historicalCounts(gps, counted.path("conditions")));
                        return out;
                    }));
        });
    }

    @GET
    @Path("/symptoms")
    @Operation(operationId = "listMapSymptoms", summary = "One page of the organization's symptoms, with totals",
            description = "Query parameters are the GPS database function's: p_asset_id, p_trip_id, p_driver_id, "
                    + "p_carrier_id, p_origin, p_destination, p_symptom_name, p_icu_code, p_page, p_page_size, "
                    + "p_start_date_historic, p_end_date_historic, and operator: the evaluator's cases whose "
                    + "current level goes to the operators (required), those that do not (none) or both (all); "
                    + "without it, the open cases that go to the operators, or with dates every case. With none, "
                    + "the GPS database's symptoms are left out. treatment keeps the evaluator's cases in one "
                    + "treatment state: untreated, in_treatment (open, with an OPEN treatment) or treated (with a "
                    + "CLOSED treatment); with it the GPS database's symptoms are left out, and without it every "
                    + "case is listed. Each of the evaluator's cases has operator_required, treatment_state and "
                    + "treatment: the episode the state is about (status, type, outcome call, handling, ignore or "
                    + "invalidate, outcome_label, opened_by, opened_at, closed_by, closed_at, operators who have it "
                    + "open, and mine when the caller is one of them), or null. Any other parameter, operator or "
                    + "treatment value is a 400.")
    @PermissionsAllowed(value = ControlTowerAccessCatalog.VIEW, permission = OrgPermission.class,
            params = "organizationId")
    public Uni<Response> symptoms(@PathParam("organizationId") String organizationId, @Context UriInfo uri) {
        String tenant = tenantCode(organizationId);
        Map<String, String> filters = new LinkedHashMap<>();
        uri.getQueryParameters().forEach((name, values) -> filters.put(name, values.isEmpty() ? null : values.get(0)));
        String operator = filters.remove(OPERATOR);
        String treatment = filters.remove(TREATMENT);
        String actor = actor();
        if (!legacy) {
            return answer(() -> casesOnly(tenant, filters,
                    new Viewer(OperatorScope.parse(operator), TreatmentState.parse(treatment), actor)));
        }
        return answer(() -> {
            OperatorScope scope = OperatorScope.parse(operator);
            Viewer viewer = new Viewer(scope, TreatmentState.parse(treatment), actor);
            if (scope == OperatorScope.NONE || viewer.treatment() != null) {
                // Every GPS database symptom goes to the operators, and none has a treatment state.
                return casesOnly(tenant, filters, viewer);
            }
            if (scope != null) {
                return scopedSymptoms(tenant, filters, viewer);
            }
            Uni<JsonNode> gps = map.symptoms(tenantContext.getClientId(), filters);
            if (!EngineCaseService.showsCases(filters)) {
                return gps;
            }
            // The evaluator's cases go first; they still show when the GPS database cannot be read.
            return gps.onFailure(ControlTowerMapService.UnavailableException.class).recoverWithNull()
                    .emitOn(Infrastructure.getDefaultWorkerPool())
                    .map(page -> {
                        JsonNode out = cases.withCases(tenant, filters, page, viewer);
                        if (page == null && out.path("data").isEmpty()) {
                            throw new ControlTowerMapService.UnavailableException(GPS_UNAVAILABLE);
                        }
                        return out;
                    });
        });
    }

    private Uni<JsonNode> casesOnly(String tenant, Map<String, String> filters, Viewer viewer) {
        Map<String, String> checked = ControlTowerMapService.symptomFilters(filters);
        return blocking(() -> cases.casesPage(tenant, checked, viewer));
    }

    private static JsonNode historicalCounts(JsonNode gps, JsonNode engine) {
        if (gps == null && engine.isEmpty()) {
            throw new ControlTowerMapService.UnavailableException(GPS_UNAVAILABLE);
        }
        ObjectNode out = gps == null ? JsonNodeFactory.instance.objectNode() : (ObjectNode) gps.deepCopy();
        engine.properties().forEach(e -> out.put(e.getKey(), out.path(e.getKey()).asLong() + e.getValue().asLong()));
        return out;
    }

    /** Explicit scopes page the engine-first union; the omitted parameter keeps the legacy contract. */
    private Uni<JsonNode> scopedSymptoms(String tenant, Map<String, String> filters, Viewer viewer) {
        Map<String, String> checked = ControlTowerMapService.symptomFilters(filters);
        String client = tenantContext.getClientId();
        return blocking(() -> cases.casesPage(tenant, checked, viewer)).chain(engine -> {
            int size = engine.path(PAGE_SIZE).asInt();
            long offset = gpsOffset(engine);
            Map<String, String> gpsFilters = new LinkedHashMap<>(checked);
            gpsFilters.put(GPS_PAGE_SIZE, Integer.toString(size));
            gpsFilters.put(GPS_PAGE, Long.toString(offset / size + 1));
            return map.symptoms(client, gpsFilters)
                    .onFailure(ControlTowerMapService.UnavailableException.class).recoverWithNull()
                    .chain(gps -> completePage(client, gpsFilters, engine, gps));
        });
    }

    private static long gpsOffset(JsonNode engine) {
        long offset = (engine.path("page").asLong() - 1) * engine.path(PAGE_SIZE).asInt();
        return Math.max(0, offset - engine.path(TOTAL_ROWS).asLong());
    }

    private Uni<JsonNode> completePage(String client, Map<String, String> filters, JsonNode engine, JsonNode gps) {
        if (gps == null) {
            return Uni.createFrom().item(engineFallback(engine));
        }
        int size = engine.path(PAGE_SIZE).asInt();
        long offset = gpsOffset(engine);
        int needed = size - engine.path("data").size();
        boolean crossesPage = offset % size + needed > gps.path("data").size();
        if (crossesPage && (offset / size + 1) * size < gps.path(TOTAL_ROWS).asLong()) {
            Map<String, String> next = new LinkedHashMap<>(filters);
            next.put(GPS_PAGE, Long.toString(offset / size + 2));
            return map.symptoms(client, next)
                    .onFailure(ControlTowerMapService.UnavailableException.class).recoverWithNull()
                    .map(rest -> rest == null ? engineFallback(engine) : combinedPage(engine, gps, rest));
        }
        return Uni.createFrom().item(combinedPage(engine, gps, null));
    }

    private static JsonNode engineFallback(JsonNode engine) {
        if (engine.path(TOTAL_ROWS).asLong() == 0) {
            throw new ControlTowerMapService.UnavailableException(GPS_UNAVAILABLE);
        }
        return engine;
    }

    private static JsonNode combinedPage(JsonNode engine, JsonNode gps, JsonNode rest) {
        ObjectNode out = engine.deepCopy();
        ArrayNode rows = (ArrayNode) out.path("data");
        int size = out.path(PAGE_SIZE).asInt();
        appendRows(rows, gps.path("data"), gpsOffset(engine) % size, size);
        if (rest != null) {
            appendRows(rows, rest.path("data"), 0, size);
        }
        long total = engine.path(TOTAL_ROWS).asLong() + gps.path(TOTAL_ROWS).asLong();
        out.put(TOTAL_ROWS, total);
        out.put("total_pages", Math.max(1, Math.ceilDiv(total, size)));
        var names = new LinkedHashSet<String>();
        engine.path(SYMPTOM_NAMES).forEach(n -> names.add(n.asText()));
        gps.path(SYMPTOM_NAMES).forEach(n -> names.add(n.asText()));
        ArrayNode choices = out.putArray(SYMPTOM_NAMES);
        names.forEach(choices::add);
        return out;
    }

    private static void appendRows(ArrayNode target, JsonNode source, long skip, int size) {
        for (JsonNode row : source) {
            if (skip-- <= 0 && target.size() < size) {
                target.add(row);
            }
        }
    }

    @GET
    @Path("/symptoms/{symptomId}")
    @Operation(operationId = "getMapSymptom", summary = "One symptom with its trip, related symptoms and timeline",
            description = "404 when the symptom is not one of the organization's.")
    @PermissionsAllowed(value = ControlTowerAccessCatalog.VIEW, permission = OrgPermission.class,
            params = "organizationId")
    public Uni<Response> symptom(@PathParam("organizationId") String organizationId,
            @PathParam("symptomId") String symptomId) {
        String tenant = tenantCode(organizationId);
        if (engineCase(symptomId)) {
            long id = Long.parseLong(symptomId.trim());
            String actor = actor();
            return answer(() -> blocking(() -> {
                JsonNode header = cases.header(tenant, id, actor);
                return EngineCaseService.withTreatments(header,
                        caseTreatments.listForSymptoms(tenant, EngineCaseService.timelineSymptomIds(header)));
            }));
        }
        if (!legacy) {
            return notFound();
        }
        return answer(() -> treatments.treatment(clientIds(), symptomId));
    }

    @GET
    @Path("/symptoms/{symptomId}/context")
    @Operation(operationId = "getMapSymptomContext", summary = "What an operator step's script reads for a case",
            description = "case, condition, trip and vehicle of an engine case (negative id); a script writes them "
                    + "as {{trip.driver.name}}. 404 for other cases and for cases not the organization's.")
    @PermissionsAllowed(value = ControlTowerAccessCatalog.VIEW, permission = OrgPermission.class,
            params = "organizationId")
    public Uni<Response> symptomContext(@PathParam("organizationId") String organizationId,
            @PathParam("symptomId") String symptomId) {
        String tenant = tenantCode(organizationId);
        if (!engineCase(symptomId)) {
            return notFound();
        }
        long id = Long.parseLong(symptomId.trim());
        return answer(() -> blocking(() -> cases.context(tenant, id)));
    }

    @GET
    @Path("/symptoms/{symptomId}/timeline")
    @Operation(operationId = "getMapSymptomTimeline", summary = "An engine case's life as one ordered list",
            description = "OPENED, LEVEL_CHANGED, NOTED, HELD, ACTION and CLOSED entries with their time, for the "
                    + "response editor's timeline preview. 404 for other cases and for cases not the organization's.")
    @PermissionsAllowed(value = ControlTowerAccessCatalog.VIEW, permission = OrgPermission.class,
            params = "organizationId")
    public Uni<Response> symptomTimeline(@PathParam("organizationId") String organizationId,
            @PathParam("symptomId") String symptomId) {
        String tenant = tenantCode(organizationId);
        if (!engineCase(symptomId)) {
            return notFound();
        }
        long id = Long.parseLong(symptomId.trim());
        return answer(() -> blocking(() -> cases.timeline(tenant, id, caseTreatments.listForSymptom(tenant, id))));
    }

    @GET
    @Path("/script-samples")
    @Operation(operationId = "getScriptSamples", summary = "Recent cases of a symptom, to write a script with",
            description = "Up to 10 of the symptom's newest engine cases, those at level first, each with the "
                    + "context a script reads (see getMapSymptomContext). 400 without symptom.")
    @PermissionsAllowed(value = ControlTowerAccessCatalog.VIEW, permission = OrgPermission.class,
            params = "organizationId")
    public Uni<Response> scriptSamples(@PathParam("organizationId") String organizationId,
            @QueryParam("symptom") String symptom, @QueryParam("level") Integer level) {
        String tenant = tenantCode(organizationId);
        return answer(() -> blocking(() -> cases.scriptSamples(tenant, symptom, level)));
    }

    @GET
    @Path("/symptoms/{symptomId}/signals")
    @Operation(operationId = "getMapSymptomSignals", summary = "The signals of one symptom, as a FeatureCollection",
            description = "Geometries are hex EWKB. 404 when the symptom is not one of the organization's.")
    @PermissionsAllowed(value = ControlTowerAccessCatalog.VIEW, permission = OrgPermission.class,
            params = "organizationId")
    public Uni<Response> symptomSignals(@PathParam("organizationId") String organizationId,
            @PathParam("symptomId") String symptomId) {
        String tenant = tenantCode(organizationId);
        if (engineCase(symptomId)) {
            return answer(() -> blocking(() -> cases.signals(tenant, Long.parseLong(symptomId.trim()))));
        }
        if (!legacy) {
            return notFound();
        }
        return answer(() -> treatments.signals(clientIds(), symptomId));
    }

    @GET
    @Path("/symptoms/{symptomId}/positions")
    @Operation(operationId = "listMapSymptomPositions",
            summary = "The vehicle's positions around one of the evaluator's cases",
            description = "From an hour before the case opened, or from the vehicle's previous case when nearer, until "
                    + "the case closed or now; a case on a trips-module trip reads the whole trip, as the trip's "
                    + "positions do (at most its last 7 days). Oldest first, at most 20000, sampled evenly. Only for the evaluator's cases "
                    + "(negative ids): a GPS database symptom with a trip reads the trip's positions. 404 when the case is not the "
                    + "organization's. Each position has received_at, when it reached the platform, and delay_s, "
                    + "the seconds after its GPS time (null without an arrival time).")
    @PermissionsAllowed(value = ControlTowerAccessCatalog.VIEW, permission = OrgPermission.class,
            params = "organizationId")
    public Uni<Response> symptomPositions(@PathParam("organizationId") String organizationId,
            @PathParam("symptomId") String symptomId) {
        String tenant = tenantCode(organizationId);
        if (!engineCase(symptomId) && !legacy) {
            return notFound();
        }
        if (!engineCase(symptomId)) {
            return Uni.createFrom().item(error(Response.Status.BAD_REQUEST,
                    "Only the evaluator's cases have positions here; read the trip's"));
        }
        long id = Long.parseLong(symptomId.trim());
        return answer(() -> Uni.createFrom().item(() -> cases.signalWindow(tenant, id))
                .runSubscriptionOn(Infrastructure.getDefaultWorkerPool())
                .flatMap(w -> w.onTrip()
                        ? treatments.tripAssetPositions(clientIds(), w.assetId(), w.from(), w.to())
                        : treatments.assetPositions(clientIds(), w.assetId(), w.from(), w.to())));
    }

    @GET
    @Path("/trips/{tripId}/geofences")
    @Operation(operationId = "listMapTripGeofences", summary = "The owning engine's trip geofences",
            description = "A UUID is a trips-module trip. A service code with assetId resolves the same trip as "
                    + "listMapTripPositions. Without assetId, it resolves to the latest departed or planned "
                    + "trips-module trip. A code without a match uses the GPS database. Service codes require "
                    + "Control Tower view.")
    @PermissionsAllowed(value = {ControlTowerAccessCatalog.VIEW, "trips:view"}, permission = OrgPermission.class,
            params = "organizationId")
    public Uni<Response> tripGeofences(@PathParam("organizationId") String organizationId,
            @PathParam("tripId") String tripId, @QueryParam("assetId") String assetId) {
        String tenant = tenantCode(organizationId);
        var moduleTrip = TripWindows.tripsModuleId(tripId);
        if (moduleTrip.isEmpty()) {
            return access(organizationId).flatMap(access -> access.can(ControlTowerAccessCatalog.VIEW)
                    ? answer(() -> codeGeofences(tenant, tripId, assetId))
                    : Uni.createFrom().item(error(Response.Status.FORBIDDEN, "Control Tower view permission required")));
        }
        return answer(() -> moduleGeofences(tenant, moduleTrip.get()));
    }

    private Uni<JsonNode> moduleGeofences(String tenant, UUID trip) {
        return Uni.createFrom().item(() -> tripGeofences.isUnsatisfied()
                ? (JsonNode) JsonNodeFactory.instance.arrayNode()
                : tripGeofences.get().geofences(tenant, trip))
                .runSubscriptionOn(Infrastructure.getDefaultWorkerPool());
    }

    private Uni<JsonNode> codeGeofences(String tenant, String tripId, String assetId) {
        if (tripGeofences.isUnsatisfied()) {
            return treatments.tripGeofences(clientIds(), tripId);
        }
        return Uni.createFrom().item(() -> tripWindows.tripOfCode(tenant, tripId, assetId))
                .runSubscriptionOn(Infrastructure.getDefaultWorkerPool())
                .flatMap(trip -> trip.isPresent()
                        ? moduleGeofences(tenant, trip.get().id())
                        : treatments.tripGeofences(clientIds(), tripId));
    }

    @GET
    @Path("/trips/{trip}/symptoms")
    @Operation(operationId = "listMapTripSymptoms", summary = "The evaluator's cases on one trip, by symptom",
            description = "trip is a trip id or the client's service code of a trips-module trip (its feed "
                    + "service's or a current mandate's). Each of the organization's ACTIVE symptoms, and any other "
                    + "with a case on the trip: cases, open_cases, max_level and max_condition (the highest level "
                    + "any case reached; null without cases), trip_id of the latest case, first_opened_at and "
                    + "last_opened_at. TEST cases are not counted.")
    @PermissionsAllowed(value = ControlTowerAccessCatalog.VIEW, permission = OrgPermission.class,
            params = "organizationId")
    public Uni<Response> tripSymptoms(@PathParam("organizationId") String organizationId,
            @PathParam("trip") String trip) {
        String tenant = tenantCode(organizationId);
        return answer(() -> blocking(() -> cases.tripSymptoms(tenant, trip)));
    }

    @GET
    @Path("/trips/{tripId}/positions")
    @Operation(operationId = "listMapTripPositions", summary = "The asset's positions during a trip, oldest first",
            description = "At most 20000, sampled evenly over the trip. A UUID is a trips-module trip: the truck's "
                    + "positions from its departure until it ended or now; of a longer trip, its last 7 days; none "
                    + "before it departs. Any other id that is the client's service code of a departed trips-module "
                    + "trip on the truck (as listMapTripSymptoms resolves it; the latest departed when several) reads "
                    + "that trip the same way. Any other id is a GPS database trip. 404 when the trip does not exist for the asset or the "
                    + "asset was not the organization's when the trip started. Each position has received_at and "
                    + "delay_s, as the symptom's positions.")
    @PermissionsAllowed(value = ControlTowerAccessCatalog.VIEW, permission = OrgPermission.class,
            params = "organizationId")
    public Uni<Response> tripPositions(@PathParam("organizationId") String organizationId,
            @PathParam("tripId") String tripId, @QueryParam("assetId") String assetId) {
        String tenant = tenantCode(organizationId);
        var moduleTrip = TripWindows.tripsModuleId(tripId);
        if (moduleTrip.isEmpty()) {
            return answer(() -> Uni.createFrom().item(() -> tripWindows.departedByCode(tenant, tripId, assetId))
                    .runSubscriptionOn(Infrastructure.getDefaultWorkerPool())
                    .flatMap(w -> w.isPresent()
                            ? treatments.tripAssetPositions(clientIds(), assetId.trim(), w.get().from(), w.get().to())
                            : treatments.tripPositions(clientIds(), tripId, assetId)));
        }
        return answer(() -> Uni.createFrom().item(() -> tripWindows.find(tenant, moduleTrip.get(), assetId)
                        .orElseThrow(() -> new NoSuchElementException("Trip not found")))
                .runSubscriptionOn(Infrastructure.getDefaultWorkerPool())
                .flatMap(w -> w.from() == null
                        ? Uni.createFrom().item((JsonNode) JsonNodeFactory.instance.arrayNode())
                        : treatments.tripAssetPositions(clientIds(), assetId.trim(), w.from(), w.to())));
    }

    @GET
    @Path("/assets/{assetId}/positions")
    @Operation(operationId = "listMapAssetPositions", summary = "The asset's positions in a time range, oldest first",
            description = "from and to are ISO-8601 date-times with an offset, from before to, at most 7 days apart "
                    + "(400 otherwise). At most 20000, sampled evenly. Only the signals sent while the asset was the "
                    + "organization's; an empty array when there are none or the asset is not the organization's. "
                    + "Each position has received_at and delay_s, as the symptom's positions.")
    @PermissionsAllowed(value = ControlTowerAccessCatalog.VIEW, permission = OrgPermission.class,
            params = "organizationId")
    public Uni<Response> assetPositions(@PathParam("organizationId") String organizationId,
            @PathParam("assetId") String assetId, @QueryParam("from") String from, @QueryParam("to") String to) {
        tenantCode(organizationId);
        return answer(() -> treatments.rangePositions(clientIds(), assetId, from, to));
    }

    /** The client id the symptom list reads as, so the treatment page shows the symptoms the list shows. */
    private List<String> clientIds() {
        return tenantContext.getClientId() == null ? List.of() : List.of(tenantContext.getClientId());
    }

    /** A negative symptom id is one of the evaluator's cases ({@link EngineCase#symptomId()}). */
    private static boolean engineCase(String symptomId) {
        return symptomId != null && symptomId.trim().matches("-\\d{1,18}");
    }

    /** A GPS database symptom while this installation shows the evaluator's cases only. */
    private static Uni<Response> notFound() {
        return Uni.createFrom().item(error(Response.Status.NOT_FOUND, "Symptom not found"));
    }

    private static Uni<JsonNode> blocking(Supplier<JsonNode> read) {
        return Uni.createFrom().item(read).runSubscriptionOn(Infrastructure.getDefaultWorkerPool());
    }

    private static Uni<Response> answer(Supplier<Uni<JsonNode>> read) {
        Uni<JsonNode> data;
        try {
            data = read.get();
        } catch (IllegalArgumentException e) {
            return Uni.createFrom().item(error(Response.Status.BAD_REQUEST, e.getMessage()));
        }
        return data.map(body -> Response.ok(body).build())
                .onFailure(IllegalArgumentException.class)
                .recoverWithItem(e -> error(Response.Status.BAD_REQUEST, e.getMessage()))
                .onFailure(NoSuchElementException.class)
                .recoverWithItem(e -> error(Response.Status.NOT_FOUND, e.getMessage()))
                .onFailure(ControlTowerMapService.UnavailableException.class)
                .recoverWithItem(e -> error(Response.Status.SERVICE_UNAVAILABLE, e.getMessage()));
    }
}
