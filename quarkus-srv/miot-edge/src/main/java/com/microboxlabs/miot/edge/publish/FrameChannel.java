package com.microboxlabs.miot.edge.publish;

import cl.streamhub.gps.model.EnvelopedMessage;
import io.quarkus.arc.properties.IfBuildProperty;
import io.smallrye.common.annotation.Identifier;
import io.smallrye.mutiny.Multi;
import io.smallrye.mutiny.Uni;
import io.smallrye.mutiny.subscription.BackPressureStrategy;
import io.smallrye.mutiny.subscription.MultiEmitter;
import io.smallrye.reactive.messaging.pulsar.PulsarOutgoingMessageMetadata;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.inject.Produces;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.apache.pulsar.client.api.Schema;
import org.eclipse.microprofile.reactive.messaging.Message;
import org.eclipse.microprofile.reactive.messaging.Metadata;
import org.eclipse.microprofile.reactive.messaging.Outgoing;

/**
 * The {@code edge-frames} channel: the GPS frames topic the legacy publisher writes. Frames are encoded as the
 * publisher encodes them ({@code Schema.JSON(EnvelopedMessage.class)}) and keyed by asset id. The producer uses
 * {@code AUTO_PRODUCE_BYTES}: it takes the schema registered on the topic and never registers another, because this
 * copy of {@link EnvelopedMessage} has fields the publisher's copy lacks. {@link #send} completes when the broker
 * took the frame. At most {@link #MAX_PENDING} frames wait for the broker; more fail at once.
 */
@ApplicationScoped
@IfBuildProperty(name = "miot.component.edge.enabled", stringValue = "true")
public class FrameChannel {

    /** Name of the schema bean in {@code mp.messaging.outgoing.edge-frames.schema}. */
    public static final String SCHEMA = "edge-frames-schema";
    static final Schema<EnvelopedMessage> ENCODING = Schema.JSON(EnvelopedMessage.class);
    static final int MAX_PENDING = 1000;

    private final AtomicReference<MultiEmitter<? super Message<byte[]>>> emitter = new AtomicReference<>();
    private final AtomicInteger pending = new AtomicInteger();
    private final int maxPending;

    public FrameChannel() {
        this(MAX_PENDING);
    }

    FrameChannel(int maxPending) {
        this.maxPending = maxPending;
    }

    @Outgoing("edge-frames")
    public Multi<Message<byte[]>> frames() {
        return Multi.createFrom().<Message<byte[]>>emitter(emitter::set, BackPressureStrategy.BUFFER);
    }

    @Produces
    @Identifier(SCHEMA)
    Schema<byte[]> schema() {
        return Schema.AUTO_PRODUCE_BYTES();
    }

    /** The bytes the legacy publisher sends for {@code envelope}. */
    public static byte[] encode(EnvelopedMessage envelope) {
        return ENCODING.encode(envelope);
    }

    /** Fails with {@link PublishException} when the channel is off or the broker did not take the frame. */
    public Uni<Void> send(EnvelopedMessage envelope, String key) {
        MultiEmitter<? super Message<byte[]>> e = emitter.get();
        if (e == null || e.isCancelled()) {
            return Uni.createFrom().failure(new PublishException("the frames channel is not connected", null));
        }
        byte[] bytes;
        try {
            bytes = encode(envelope);
        } catch (RuntimeException ex) {
            return Uni.createFrom().failure(new PublishException("the frame could not be encoded", ex));
        }
        if (pending.incrementAndGet() > maxPending) {
            pending.decrementAndGet();
            return Uni.createFrom().failure(new PublishException("too many frames wait for the broker", null));
        }
        CompletableFuture<Void> taken = new CompletableFuture<>();
        e.emit(Message.of(bytes, Metadata.of(PulsarOutgoingMessageMetadata.builder().withKey(key).build()),
                () -> {
                    pending.decrementAndGet();
                    taken.complete(null);
                    return CompletableFuture.completedFuture(null);
                },
                failure -> {
                    pending.decrementAndGet();
                    taken.completeExceptionally(new PublishException("the broker did not take the frame", failure));
                    return CompletableFuture.completedFuture(null);
                }));
        return Uni.createFrom().completionStage(taken);
    }

    public static class PublishException extends RuntimeException {
        public PublishException(String message, Throwable cause) {
            super(message, cause);
        }
    }
}
