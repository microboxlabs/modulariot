package com.microboxlabs.miot.edge.zonar;

import cl.streamhub.gps.model.EnvelopedMessage;
import com.microboxlabs.miot.edge.auth.EdgeAuthException;
import com.microboxlabs.miot.edge.auth.EdgeAuthenticator;
import com.microboxlabs.miot.edge.auth.EdgeCaller;
import com.microboxlabs.miot.edge.driver.EdgeIngest;
import com.microboxlabs.miot.edge.driver.EdgeResponses;
import com.microboxlabs.miot.edge.driver.Rejection;
import io.quarkus.arc.properties.IfBuildProperty;
import io.smallrye.mutiny.Uni;
import jakarta.inject.Inject;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.HeaderParam;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.eclipse.microprofile.openapi.annotations.Operation;
import org.eclipse.microprofile.openapi.annotations.enums.SecuritySchemeType;
import org.eclipse.microprofile.openapi.annotations.extensions.Extension;
import org.eclipse.microprofile.openapi.annotations.media.Content;
import org.eclipse.microprofile.openapi.annotations.media.Schema;
import org.eclipse.microprofile.openapi.annotations.parameters.RequestBody;
import org.eclipse.microprofile.openapi.annotations.responses.APIResponse;
import org.eclipse.microprofile.openapi.annotations.security.SecurityRequirement;
import org.eclipse.microprofile.openapi.annotations.security.SecurityScheme;
import org.eclipse.microprofile.openapi.annotations.tags.Tag;
import org.jboss.logging.Logger;

@Path(ZonarDriver.PATH)
@Tag(name = "Zonar", description = "Zonar/GPSTrackIt webhook readings")
@SecurityScheme(securitySchemeName = "edge", type = SecuritySchemeType.HTTP, scheme = "bearer",
        description = "Auth0 M2M token with the asset:track:write scope, or a MIOT API key (miot_sk_...)")
@IfBuildProperty(name = "miot.component.edge.enabled", stringValue = "true")
public class ZonarResource {

    static final String PROFILE = "x-smallrye-profile-zonar";
    private static final Logger LOG = Logger.getLogger(ZonarResource.class);

    private final EdgeAuthenticator auth;
    private final ZonarReader reader;
    private final ZonarDriver driver;
    private final EdgeIngest ingest;

    @Inject
    ZonarResource(EdgeAuthenticator auth, ZonarReader reader, ZonarDriver driver, EdgeIngest ingest) {
        this.auth = auth;
        this.reader = reader;
        this.driver = driver;
        this.ingest = ingest;
    }

    @POST
    @Path("/readings")
    @Consumes(MediaType.APPLICATION_JSON)
    @Produces(MediaType.APPLICATION_JSON)
    @SecurityRequirement(name = "edge")
    @Extension(name = PROFILE, value = "")
    @Operation(operationId = "zonarReading", summary = "Receive one Zonar reading and publish it as a GPS frame")
    @RequestBody(required = true, content = @Content(schema = @Schema(implementation = ZonarReading.class)))
    @APIResponse(responseCode = "200", description = "Published (status accepted), or ignored (status ignored)")
    @APIResponse(responseCode = "400", description = "Rejected; the body names the field and a reason code")
    @APIResponse(responseCode = "401", description = "Missing or invalid token or API key")
    @APIResponse(responseCode = "403", description = "The token lacks the asset:track:write scope")
    @APIResponse(responseCode = "503", description = "Publishing or the API key exchange failed; retry after Retry-After")
    public Uni<Response> readings(byte[] body,
            @HeaderParam("Authorization") String authorization,
            @HeaderParam("X-Request-Timestamp") String requestTimestamp) {
        Instant receivedAt = EdgeResponses.receivedAt(requestTimestamp, Instant.now());
        String keyId = EdgeAuthenticator.keyId(authorization);
        return auth.authenticate(authorization)
                .flatMap(caller -> publish(body, caller, keyId, receivedAt))
                .onFailure(EdgeAuthException.class).recoverWithItem(e -> refused((EdgeAuthException) e, keyId));
    }

    @POST
    @Path("/validate")
    @Consumes(MediaType.APPLICATION_JSON)
    @Produces(MediaType.APPLICATION_JSON)
    @SecurityRequirement(name = "edge")
    @Extension(name = PROFILE, value = "")
    @Operation(operationId = "zonarValidate",
            summary = "Check one Zonar reading and return the GPS frame it becomes, without publishing it")
    @RequestBody(required = true, content = @Content(schema = @Schema(implementation = ZonarReading.class)))
    @APIResponse(responseCode = "200", description = "Valid (status valid, with the frames), or ignored")
    @APIResponse(responseCode = "400", description = "Rejected; the body names the field and a reason code")
    @APIResponse(responseCode = "401", description = "Missing or invalid token or API key")
    @APIResponse(responseCode = "403", description = "The token lacks the asset:track:write scope")
    @APIResponse(responseCode = "503", description = "The API key exchange failed; retry after Retry-After")
    public Uni<Response> validate(byte[] body,
            @HeaderParam("Authorization") String authorization,
            @HeaderParam("X-Request-Timestamp") String requestTimestamp) {
        Instant receivedAt = EdgeResponses.receivedAt(requestTimestamp, Instant.now());
        String keyId = EdgeAuthenticator.keyId(authorization);
        return auth.authenticate(authorization)
                .map(caller -> {
                    try {
                        List<EnvelopedMessage> envelopes = prepare(body, caller, receivedAt);
                        if (envelopes.isEmpty()) {
                            return ignored();
                        }
                        Map<String, Object> result = new LinkedHashMap<>();
                        result.put("status", "valid");
                        result.put("request_id", envelopes.getFirst().getRequestId());
                        result.put("client_id", caller.clientId());
                        result.put("frames", envelopes.stream().map(EnvelopedMessage::getPayload).toList());
                        return EdgeResponses.ok(result);
                    } catch (Rejection r) {
                        ingest.logRejection(ZonarDriver.FORMAT + " (validate)", caller, keyId, r, body);
                        return EdgeResponses.rejected(r);
                    }
                })
                .onFailure(EdgeAuthException.class).recoverWithItem(e -> refused((EdgeAuthException) e, keyId));
    }

    private Uni<Response> publish(byte[] body, EdgeCaller caller, String keyId, Instant receivedAt) {
        List<EnvelopedMessage> envelopes;
        try {
            envelopes = prepare(body, caller, receivedAt);
        } catch (Rejection r) {
            ingest.logRejection(ZonarDriver.FORMAT, caller, keyId, r, body);
            ingest.count(ZonarDriver.FORMAT, "rejected", r.reason());
            return Uni.createFrom().item(EdgeResponses.rejected(r));
        }
        if (envelopes.isEmpty()) {
            ingest.count(ZonarDriver.FORMAT, "ignored", "event_ignored");
            return Uni.createFrom().item(ignored());
        }
        String requestId = envelopes.getFirst().getRequestId();
        return ingest.publish(envelopes)
                .map(v -> {
                    ingest.count(ZonarDriver.FORMAT, "accepted", "none");
                    Map<String, Object> result = new LinkedHashMap<>();
                    result.put("status", "accepted");
                    result.put("request_id", requestId);
                    result.put("frames", envelopes.size());
                    return EdgeResponses.ok(result);
                })
                .onFailure().recoverWithItem(e -> {
                    LOG.errorf("Edge could not publish %s: clientId=%s requestId=%s: %s", ZonarDriver.FORMAT,
                            caller.clientId(), requestId, e.toString());
                    ingest.count(ZonarDriver.FORMAT, "unavailable", "publish_failed");
                    return EdgeResponses.unavailable("publish_failed", "The frame was not published; retry");
                });
    }

    private List<EnvelopedMessage> prepare(byte[] body, EdgeCaller caller, Instant receivedAt) {
        return ingest.prepare(driver, reader.read(body), caller, receivedAt);
    }

    private Response refused(EdgeAuthException e, String keyId) {
        LOG.warnf("Edge refused a %s request: status=%d reason=%s keyId=%s", ZonarDriver.FORMAT, e.status(),
                e.reason(), keyId);
        ingest.count(ZonarDriver.FORMAT, e.status() == 503 ? "unavailable" : "unauthorized", e.reason());
        return EdgeResponses.refused(e);
    }

    private static Response ignored() {
        return EdgeResponses.ok(Map.of("status", "ignored", "reason", "event_ignored"));
    }
}
