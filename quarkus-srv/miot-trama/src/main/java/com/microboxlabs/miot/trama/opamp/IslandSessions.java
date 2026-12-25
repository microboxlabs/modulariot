package com.microboxlabs.miot.trama.opamp;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.microboxlabs.miot.core.db.PgNotificationListener;
import com.microboxlabs.miot.trama.service.IslandService;
import com.microboxlabs.miot.trama.service.RemoteConfig;
import com.microboxlabs.miot.trama.store.PgIslandStore;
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
import opamp.proto.v1.Opamp;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import org.jboss.logging.Logger;

/**
 * The island connections this pod holds, at most one per island. Notices on {@link PgIslandStore#CHANNEL} reach every
 * pod; the one holding the island's connection pushes the new config, sends the restart command or closes it. A
 * connection opened on any pod closes the island's older one.
 */
@ApplicationScoped
@IfBuildProperty(name = "miot.component.trama.enabled", stringValue = "true")
public class IslandSessions {

    static final CloseReason REPLACED = new CloseReason(1000, "replaced");
    static final CloseReason REVOKED = new CloseReason(1008, "revoked");
    static final String CONNECTED = "connected";
    private static final int INSTANCE_UID_LENGTH = 16;
    private static final Logger LOG = Logger.getLogger(IslandSessions.class);
    private static final ObjectMapper JSON = new ObjectMapper();

    /** One open connection; its lock orders the messages sent on it. */
    static final class Live {
        final UUID island;
        final WebSocketConnection connection;
        final long openedAt;
        final OpampSession session = new OpampSession();
        private final Object lock = new Object();

        Live(UUID island, WebSocketConnection connection) {
            this.island = island;
            this.connection = connection;
            this.openedAt = connection.creationTime().toEpochMilli();
        }
    }

    private final Map<UUID, Live> live = new ConcurrentHashMap<>();
    private final IslandService islands;
    private final PgIslandStore store;
    private final PgNotificationListener listener;
    private final boolean enabled;

    @Inject
    IslandSessions(IslandService islands, PgIslandStore store, Instance<Pool> pool, Vertx vertx,
            @ConfigProperty(name = "miot.component.trama.enabled", defaultValue = "false") boolean enabled) {
        this.islands = islands;
        this.store = store;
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

    /** Blocking. */
    public void opened(UUID island, WebSocketConnection connection) {
        Live next = new Live(island, connection);
        Live previous = live.put(island, next);
        if (previous != null && previous.connection != connection) {
            close(previous, REPLACED);
        }
        store.notify(island, CONNECTED, Map.of("connection", connection.id(), "openedAt", next.openedAt));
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
        if (!islands.seen(l.island, AgentReport.of(message))) {
            close(l, REVOKED);
            return;
        }
        send(l, l.session.reply(message, () -> islands.remoteConfig(l.island)));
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
            case IslandService.REVOKED -> close(l, REVOKED);
            case CONNECTED -> closeIfReplaced(notice, l);
            default -> LOG.debugf("Island notice ignored: %s", payload);
        }
    }

    private void push(Live l) {
        synchronized (l.lock) {
            if (live.get(l.island) != l) {
                return;
            }
            RemoteConfig config = islands.remoteConfig(l.island);
            if (config != null) {
                l.session.push(config).ifPresent(message -> send(l, message));
            }
        }
    }

    private void restart(Live l) {
        synchronized (l.lock) {
            l.session.restart().ifPresentOrElse(message -> send(l, message),
                    () -> LOG.infof("Island %s does not accept the restart command", l.island));
        }
    }

    private void closeIfReplaced(JsonNode notice, Live l) {
        if (newer(notice, l)) {
            close(l, REPLACED);
        }
    }

    /** Whether the notice is about another connection opened after this one. */
    private static boolean newer(JsonNode notice, Live l) {
        String other = notice.path("connection").asText();
        long openedAt = notice.path("openedAt").asLong();
        return !other.equals(l.connection.id())
                && (openedAt > l.openedAt || openedAt == l.openedAt && other.compareTo(l.connection.id()) > 0);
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
