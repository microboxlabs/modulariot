package com.microboxlabs.miot.trama.opamp;

import com.microboxlabs.miot.core.iam.Caller;
import com.microboxlabs.miot.core.iam.IamIdentityAugmentor;
import com.microboxlabs.miot.trama.service.IslandService;
import com.microboxlabs.miot.trama.store.PgIslandStore.Island;
import io.quarkus.arc.properties.IfBuildProperty;
import io.quarkus.security.Authenticated;
import io.quarkus.security.identity.SecurityIdentity;
import io.smallrye.mutiny.Uni;
import io.smallrye.mutiny.infrastructure.Infrastructure;
import jakarta.inject.Inject;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.Response;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.Optional;
import java.util.UUID;
import opamp.proto.v1.Opamp;
import org.eclipse.microprofile.openapi.annotations.Operation;
import org.eclipse.microprofile.openapi.annotations.tags.Tag;

/**
 * OpAMP over plain HTTP, on the path of {@link OpampEndpoint}, for islands whose network blocks WebSocket. Each POST
 * carries one {@code AgentToServer} and gets one {@code ServerToAgent}, both without the WebSocket header byte.
 */
@Path("/api/v1/trama/opamp")
@Tag(name = "Trama — Island agent")
@IfBuildProperty(name = "miot.component.trama.enabled", stringValue = "true")
public class OpampHttpResource {

    public static final String PROTOBUF = "application/x-protobuf";
    /** The largest message, as {@code quarkus.websockets-next.server.max-message-size} in miot-cli. */
    static final int MAX_MESSAGE_BYTES = 1024 * 1024;

    private final IslandService islands;
    private final SecurityIdentity identity;

    @Inject
    public OpampHttpResource(IslandService islands, SecurityIdentity identity) {
        this.islands = islands;
        this.identity = identity;
    }

    @POST
    @Authenticated
    @Consumes(PROTOBUF)
    @Produces(PROTOBUF)
    @Operation(operationId = "pollTramaIslandOpamp", summary = "One OpAMP message of an island over plain HTTP")
    public Uni<Response> poll(InputStream body) {
        Caller account = IamIdentityAugmentor.serviceAccountOf(identity);
        UUID key = IamIdentityAugmentor.signingKeyOf(identity);
        if (account == null || key == null) {
            return Uni.createFrom().item(refused());
        }
        return Uni.createFrom().item(() -> answer(account.serviceAccountId(), key, body))
                .runSubscriptionOn(Infrastructure.getDefaultWorkerPool());
    }

    private Response answer(UUID serviceAccountId, UUID key, InputStream body) {
        Optional<Island> island = islands.enrolledIsland(serviceAccountId);
        if (island.isEmpty()) {
            return refused();
        }
        byte[] bytes = readAtMost(body, MAX_MESSAGE_BYTES + 1);
        if (bytes.length > MAX_MESSAGE_BYTES) {
            return Response.status(Response.Status.REQUEST_ENTITY_TOO_LARGE).build();
        }
        Opamp.AgentToServer message;
        try {
            message = OpampFrames.decodeBody(bytes);
        } catch (OpampFrames.Malformed e) {
            return badRequest(e.getMessage());
        }
        if (message.getInstanceUid().size() != OpampSession.INSTANCE_UID_LENGTH) {
            return badRequest("instance_uid must have 16 bytes");
        }
        return islands.poll(island.get().id(), key, message)
                .map(reply -> Response.ok(reply.toByteArray(), PROTOBUF).build())
                .orElseGet(OpampHttpResource::refused);
    }

    private static byte[] readAtMost(InputStream body, int limit) {
        try (body) {
            return body.readNBytes(limit);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static Response badRequest(String message) {
        return Response.status(Response.Status.BAD_REQUEST).type(PROTOBUF)
                .entity(new OpampSession().error(message).toByteArray()).build();
    }

    private static Response refused() {
        return Response.status(Response.Status.UNAUTHORIZED).build();
    }
}
