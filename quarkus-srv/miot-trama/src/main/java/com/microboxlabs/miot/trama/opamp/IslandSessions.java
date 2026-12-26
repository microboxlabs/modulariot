package com.microboxlabs.miot.trama.opamp;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.microboxlabs.miot.core.db.PgNotificationListener;
import com.microboxlabs.miot.trama.service.IslandService;
import com.microboxlabs.miot.trama.service.RemoteConfig;
import com.microboxlabs.miot.trama.store.PgIslandStore;
import com.microboxlabs.miot.trama.store.PgIslandStore.ConnectionState;
import io.quarkus.arc.properties.IfBuildProperty;
import io.quarkus.runtime.ShutdownEvent;
import io.quarkus.runtime.StartupEvent;
import io.quarkus.websockets.next.CloseReason;
import io.quarkus.websockets.next.WebSocketConnection;
import io.smallrye.mutiny.infrastructure.Infrastructure;
import io.vertx.mutiny.core.Vertx;
import io.vertx.mutiny.sqlclient.Pool;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.event.Observes;
import jakarta.enterprise.inject.Instance;
import jakarta.inject.Inject;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;
import java.util.stream.Stream;
import opamp.proto.v1.Opamp;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import org.jboss.logging.Logger;

/**
 * The island connections this pod holds, at most one per island. The island row stores the id of the island's current
 * connection: the last one opened with a signing key the island accepts. On a message or a push, a connection the row
 * does not name is closed. Notices on {@link PgIslandStore#CHANNEL} reach every pod; the one holding the island's
 * connection pushes the new config, sends the restart command or closes it. A restart waits on the island row until
 * a reply carries it: the one the notice sends, or the first reply of the next connection.
 */
@ApplicationScoped
@IfBuildProperty(name = "miot.component.trama.enabled", stringValue = "true")
public class IslandSessions {

    static final CloseReason REPLACED = new CloseReason(1000, "replaced");
    static final CloseReason REVOKED = new CloseReason(1008, "revoked");
    private static final int INSTANCE_UID_LENGTH = 16;
    private static final Logger LOG = Logger.getLogger(IslandSessions.class);
    private static final ObjectMapper JSON = new ObjectMapper();

    /** One open connection, signed with {@code key}; its lock orders the messages sent on it. */
    static final class Live {
        final UUID island;
        final UUID key;
        final UUID id = UUID.randomUUID();
        final WebSocketConnection connection;
        final OpampSession session = new OpampSession();
        private final Object lock = new Object();
        private boolean replied;

        Live(UUID island, UUID key, WebSocketConnection connection) {
            this.island = island;
            this.key = key;
            this.connection = connection;
        }
    }

    private final Map<UUID, Live> live = new ConcurrentHashMap<>();
    /** Orders the opens of an island on this pod, so that the row names the last one. */
    private final Object[] opening = Stream.generate(Object::new).limit(64).toArray();
    private final IslandService islands;
    private final PgNotificationListener listener;
    private final boolean enabled;

    @Inject
    IslandSessions(IslandService islands, Instance<Pool> pool, Vertx vertx,
            @ConfigProperty(name = "miot.component.trama.enabled", defaultValue = "false") boolean enabled) {
        this.islands = islands;
        this.listener = new PgNotificationListener(pool::get, vertx, PgIslandStore.CHANNEL, this::dispatch);
        this.enabled = enabled;
    }

    void start(@Observes StartupEvent event) {
        if (enabled) {
            listener.start();
        }
    }

    void stop(@Observes ShutdownEvent event) {
        listener.close();
    }

    /**
     * Blocking. Registers the connection before the claim. A removal that commits meanwhile then either fails the claim
     * or finds the connection through its notice.
     */
    public void opened(UUID island, UUID key, WebSocketConnection connection) {
        synchronized (opening[Math.floorMod(island.hashCode(), opening.length)]) {
            Live next = new Live(island, key, connection);
            Live previous = live.put(island, next);
            if (previous != null && previous.connection != connection) {
                close(previous, REPLACED);
            }
            if (!islands.claim(island, next.id, key)) {
                close(next, REVOKED);
            }
        }
    }

    public void closed(UUID island, WebSocketConnection connection) {
        live.computeIfPresent(island, (k, v) -> v.connection == connection ? null : v);
    }

    /** Blocking: records the message on the island row and answers it. */
    public void received(UUID island, WebSocketConnection connection, byte[] frame) {
        Live l = live.get(island);
        if (l == null || l.connection != connection) {
            return;
        }
        synchronized (l.lock) {
            try {
                answer(l, frame);
            } catch (RuntimeException e) {
                LOG.warnf(e, "OpAMP message of island %s not processed", island);
            }
        }
    }

    private void answer(Live l, byte[] frame) {
        Opamp.AgentToServer message;
        try {
            message = OpampFrames.decode(frame);
        } catch (OpampFrames.Malformed e) {
            send(l, l.session.error(e.getMessage()));
            return;
        }
        if (message.getInstanceUid().size() != INSTANCE_UID_LENGTH) {
            send(l, l.session.error("instance_uid must have 16 bytes"));
            return;
        }
        ConnectionState state = islands.seen(l.island, l.id, l.key, AgentReport.of(message));
        if (state != ConnectionState.CURRENT) {
            close(l, reason(state));
            return;
        }
        boolean restart = !l.replied && islands.takeRestart(l.island);
        l.replied = true;
        Supplier<RemoteConfig> current = () -> islands.remoteConfig(l.island);
        Opamp.ServerToAgent reply = restart
                ? l.session.replyWithRestart(message, current)
                : l.session.reply(message, current);
        if (restart && !reply.hasCommand()) {
            LOG.infof("Island %s does not accept the restart command", l.island);
        }
        send(l, reply);
    }

    void dispatch(String payload) {
        JsonNode notice;
        UUID island;
        try {
            notice = JSON.readTree(payload);
            island = UUID.fromString(notice.path("island").asText());
        } catch (Exception e) {
            LOG.debugf("Island notice ignored: %s", e.getMessage());
            return;
        }
        Live l = live.get(island);
        if (l == null) {
            return;
        }
        switch (notice.path("event").asText()) {
            case IslandService.CONFIG -> worker(() -> push(l));
            case IslandService.RESTART_EVENT -> worker(() -> restart(l));
            case IslandService.REVOKED -> closeIfRevoked(notice, l);
            case IslandService.CONNECTED -> closeIfReplaced(notice, l);
            default -> LOG.debugf("Island notice ignored: %s", payload);
        }
    }

    private void push(Live l) {
        synchronized (l.lock) {
            if (live.get(l.island) != l || !stillCurrent(l)) {
                return;
            }
            RemoteConfig config = islands.remoteConfig(l.island);
            if (config != null) {
                l.session.push(config).ifPresent(message -> send(l, message));
            }
        }
    }

    /** Before the first reply, or on a closing connection, the restart waits for the next reply. */
    private void restart(Live l) {
        synchronized (l.lock) {
            if (!l.connection.isOpen() || !stillCurrent(l) || !l.replied || !islands.takeRestart(l.island)) {
                return;
            }
            l.session.restart().ifPresentOrElse(message -> send(l, message),
                    () -> LOG.infof("Island %s does not accept the restart command", l.island));
        }
    }

    /** Without keys, the notice applies to every connection of the island; with keys, to those signed with one. */
    private void closeIfRevoked(JsonNode notice, Live l) {
        JsonNode keys = notice.get(IslandService.REVOKED_KEYS);
        if (keys == null || signedWithOneOf(keys, l)) {
            close(l, REVOKED);
        }
    }

    private static boolean signedWithOneOf(JsonNode keys, Live l) {
        for (JsonNode key : keys) {
            if (l.key.toString().equals(key.asText())) {
                return true;
            }
        }
        return false;
    }

    /** Another connection claimed the island: closes this one unless the island row still names it. */
    private void closeIfReplaced(JsonNode notice, Live l) {
        if (!l.id.toString().equals(notice.path(IslandService.CONNECTION).asText())) {
            worker(() -> stillCurrent(l));
        }
    }

    /** Whether the connection is still its island's current one; closes it when it is not. */
    private boolean stillCurrent(Live l) {
        ConnectionState state = islands.connectionState(l.island, l.id, l.key);
        if (state == ConnectionState.CURRENT) {
            return true;
        }
        close(l, reason(state));
        return false;
    }

    private static CloseReason reason(ConnectionState state) {
        return state == ConnectionState.REPLACED ? REPLACED : REVOKED;
    }

    private void close(Live l, CloseReason reason) {
        live.remove(l.island, l);
        l.connection.close(reason).subscribe().with(ignored -> { },
                failure -> LOG.debugf("Closing the connection of island %s: %s", l.island, failure.getMessage()));
    }

    private static void send(Live l, Opamp.ServerToAgent message) {
        try {
            l.connection.sendBinaryAndAwait(OpampFrames.encode(message));
        } catch (RuntimeException e) {
            LOG.debugf("Sending to island %s failed: %s", l.island, e.getMessage());
        }
    }

    private static void worker(Runnable task) {
        Infrastructure.getDefaultWorkerPool().execute(() -> {
            try {
                task.run();
            } catch (RuntimeException e) {
                LOG.warnf(e, "Island notice not handled");
            }
        });
    }
}
