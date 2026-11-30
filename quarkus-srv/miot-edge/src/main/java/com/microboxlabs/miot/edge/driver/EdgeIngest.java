package com.microboxlabs.miot.edge.driver;

import cl.streamhub.gps.model.AssetTrackingData;
import cl.streamhub.gps.model.EnvelopedMessage;
import com.microboxlabs.miot.edge.auth.EdgeCaller;
import com.microboxlabs.miot.edge.publish.FrameChannel;
import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import io.quarkus.arc.properties.IfBuildProperty;
import io.smallrye.mutiny.Multi;
import io.smallrye.mutiny.Uni;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import org.jboss.logging.Logger;

/** Steps every driver shares: frame checks, envelopes, publishing, the frame counter and rejection logs. */
@ApplicationScoped
@IfBuildProperty(name = "miot.component.edge.enabled", stringValue = "true")
public class EdgeIngest {

    public static final String METRIC = "miot.edge.frames";
    static final int LOGGED_BYTES = 2048;
    private static final Logger LOG = Logger.getLogger(EdgeIngest.class);

    private final FrameChecks checks;
    private final FrameChannel channel;
    private final MeterRegistry registry;

    @Inject
    public EdgeIngest(FrameChecks checks, FrameChannel channel, MeterRegistry registry) {
        this.checks = checks;
        this.channel = channel;
        this.registry = registry;
    }

    /**
     * The envelopes to publish for {@code input}; empty when the driver ignores it.
     *
     * @throws Rejection when the input or a frame fails a check
     */
    public <T> List<EnvelopedMessage> prepare(IngestDriver<T> driver, T input, EdgeCaller caller, Instant receivedAt) {
        List<AssetTrackingData> frames = driver.map(input);
        if (frames.isEmpty()) {
            return List.of();
        }
        String requestId = driver.requestId(input);
        SourcePaths paths = driver.sourcePaths(input);
        List<EnvelopedMessage> envelopes = new ArrayList<>(frames.size());
        for (AssetTrackingData frame : frames) {
            checks.check(frame, requestId, paths);
            var envelope = new EnvelopedMessage();
            envelope.setRequestId(requestId);
            envelope.setTimestamp(receivedAt);
            envelope.setClientId(caller.clientId());
            envelope.setPayload(frame);
            envelopes.add(envelope);
        }
        return envelopes;
    }

    /** Publishes in order, keyed by asset id; completes when the broker took every envelope. */
    public Uni<Void> publish(List<EnvelopedMessage> envelopes) {
        return Multi.createFrom().iterable(envelopes)
                .onItem().transformToUniAndConcatenate(e -> channel.send(e, e.getPayload().getAssetId()))
                .collect().last()
                .replaceWithVoid();
    }

    public void count(String format, String result, String reason) {
        Counter.builder(METRIC)
                .description("Provider records received by the ingest edge")
                .tag("format", format)
                .tag("result", result)
                .tag("reason", reason)
                .register(registry)
                .increment();
    }

    public void logRejection(String format, EdgeCaller caller, String keyId, Rejection rejection, byte[] body) {
        LOG.warnf("Edge rejected a %s record: clientId=%s keyId=%s reason=%s message=%s payload=%s", format,
                caller == null ? null : caller.clientId(), keyId, rejection.code(), rejection.getMessage(),
                truncate(body));
    }

    public static String truncate(byte[] body) {
        if (body == null) {
            return "";
        }
        String text = new String(body, 0, Math.min(body.length, LOGGED_BYTES), StandardCharsets.UTF_8);
        return body.length > LOGGED_BYTES ? text + "…(" + body.length + " bytes)" : text;
    }
}
