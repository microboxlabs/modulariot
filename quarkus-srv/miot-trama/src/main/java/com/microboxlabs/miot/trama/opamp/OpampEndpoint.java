package com.microboxlabs.miot.trama.opamp;

import io.quarkus.arc.properties.IfBuildProperty;
import io.quarkus.websockets.next.OnBinaryMessage;
import io.quarkus.websockets.next.OnClose;
import io.quarkus.websockets.next.OnOpen;
import io.quarkus.websockets.next.WebSocket;
import io.quarkus.websockets.next.WebSocketConnection;
import jakarta.inject.Inject;
import java.util.UUID;

/** OpAMP over WebSocket for Trama islands. {@link IslandUpgradeCheck} admits only enrolled islands. */
@WebSocket(path = "/api/v1/trama/opamp", endpointId = OpampEndpoint.ID)
@IfBuildProperty(name = "miot.component.trama.enabled", stringValue = "true")
public class OpampEndpoint {

    public static final String ID = "trama-opamp";

    private final IslandSessions sessions;

    @Inject
    public OpampEndpoint(IslandSessions sessions) {
        this.sessions = sessions;
    }

    @OnOpen
    public void open(WebSocketConnection connection) {
        sessions.opened(island(connection), UUID.fromString(connection.userData().get(IslandUpgradeCheck.KEY)),
                connection);
    }

    @OnBinaryMessage
    public void message(WebSocketConnection connection, byte[] frame) {
        sessions.received(island(connection), connection, frame);
    }

    @OnClose
    public void close(WebSocketConnection connection) {
        sessions.closed(island(connection), connection);
    }

    private static UUID island(WebSocketConnection connection) {
        return UUID.fromString(connection.userData().get(IslandUpgradeCheck.ISLAND));
    }
}
