package com.microboxlabs.miot.trama.opamp;

import com.google.protobuf.ByteString;
import com.microboxlabs.miot.trama.service.RemoteConfig;
import java.util.Optional;
import java.util.function.Supplier;
import opamp.proto.v1.Opamp;
import opamp.proto.v1.Opamp.AgentCapabilities;
import opamp.proto.v1.Opamp.ServerCapabilities;

/**
 * What the platform answers one island connection. Holds the connection's state: the last sequence number, the
 * island's capabilities, the config hash it reported and the one sent to it. Not thread safe; the caller serializes
 * access per connection. A WebSocket connection keeps one session; plain HTTP stores {@link #state()} after each
 * poll and rebuilds the session with {@link #polled(State)}.
 */
public final class OpampSession {

    public static final long SERVER_CAPABILITIES = ServerCapabilities.ServerCapabilities_AcceptsStatus_VALUE
            | ServerCapabilities.ServerCapabilities_OffersRemoteConfig_VALUE
            | ServerCapabilities.ServerCapabilities_AcceptsEffectiveConfig_VALUE;
    public static final int INSTANCE_UID_LENGTH = 16;

    /** {@code instanceUid} and {@code lastSequence} are null before the first message. */
    public record State(ByteString instanceUid, Long lastSequence, long capabilities, boolean statusReported,
            ByteString reportedHash) {
    }

    private final boolean polled;
    private ByteString instanceUid;
    private Long lastSequence;
    private long capabilities;
    private boolean statusReported;
    private ByteString reportedHash = ByteString.EMPTY;
    private ByteString sentHash = ByteString.EMPTY;

    public OpampSession() {
        this.polled = false;
    }

    private OpampSession(State state) {
        this.polled = true;
        if (state != null) {
            instanceUid = state.instanceUid();
            lastSequence = state.lastSequence();
            capabilities = state.capabilities();
            statusReported = state.statusReported();
            reportedHash = state.reportedHash();
        }
    }

    /**
     * A plain-HTTP session from the state the previous poll stored; null for the first poll. A reply can be lost, so
     * every reply carries the config until the island reports its hash.
     */
    public static OpampSession polled(State state) {
        return new OpampSession(state);
    }

    public State state() {
        return new State(instanceUid, lastSequence, capabilities, statusReported, reportedHash);
    }

    /**
     * The reply to a message: capabilities always, {@code ReportFullState} when a first message or the message after
     * a sequence gap lacks part of the state the island reports, and the remote config when the island does not have
     * the current one and, on a WebSocket, was not sent it already. {@code current} is read only when the island
     * accepts remote config.
     */
    public Opamp.ServerToAgent reply(Opamp.AgentToServer message, Supplier<RemoteConfig> current) {
        if (message.getInstanceUid().size() != INSTANCE_UID_LENGTH) {
            return error("instance_uid must have 16 bytes");
        }
        return answer(message, receive(message), current);
    }

    /**
     * The reply to a message while a restart waits: the restart command alone, as OpAMP wants a command without
     * other fields, when the island accepts it; otherwise what {@link #reply} answers. A restart reply carries no
     * {@code ReportFullState}, so after a missed state the session keeps its earlier sequence and instance uid and
     * the next message asks for the full state again.
     */
    public Opamp.ServerToAgent replyWithRestart(Opamp.AgentToServer message, Supplier<RemoteConfig> current) {
        if (message.getInstanceUid().size() != INSTANCE_UID_LENGTH) {
            return error("instance_uid must have 16 bytes");
        }
        ByteString earlierUid = instanceUid;
        Long earlierSequence = lastSequence;
        boolean missedState = receive(message);
        Optional<Opamp.ServerToAgent> restart = restart();
        if (restart.isEmpty()) {
            return answer(message, missedState, current);
        }
        if (missedState) {
            instanceUid = earlierUid;
            lastSequence = earlierSequence;
        }
        return restart.get();
    }

    /**
     * Records the message; true when the session missed part of the island's state. A new instance uid is a new
     * island process, which has not reported a config or been sent one.
     */
    private boolean receive(Opamp.AgentToServer message) {
        boolean newProcess = !message.getInstanceUid().equals(instanceUid);
        boolean missedState = lastSequence == null || message.getSequenceNum() != lastSequence + 1 || newProcess;
        if (newProcess) {
            statusReported = false;
            reportedHash = ByteString.EMPTY;
            sentHash = ByteString.EMPTY;
        }
        instanceUid = message.getInstanceUid();
        lastSequence = message.getSequenceNum();
        if (message.getCapabilities() != 0) {
            capabilities = message.getCapabilities();
        }
        if (message.hasRemoteConfigStatus()) {
            statusReported = true;
            reportedHash = message.getRemoteConfigStatus().getLastRemoteConfigHash();
        }
        return missedState;
    }

    private Opamp.ServerToAgent answer(Opamp.AgentToServer message, boolean missedState,
            Supplier<RemoteConfig> current) {
        Opamp.ServerToAgent.Builder reply = base();
        if (missedState && !fullState(message)) {
            reply.setFlags(Opamp.ServerToAgentFlags.ServerToAgentFlags_ReportFullState_VALUE);
        }
        if (has(AgentCapabilities.AgentCapabilities_AcceptsRemoteConfig_VALUE)) {
            RemoteConfig config = current.get();
            boolean islandHasIt = statusReported && config.hashEquals(reportedHash.toByteArray());
            if (!islandHasIt && (polled || !config.hashEquals(sentHash.toByteArray()))) {
                reply.setRemoteConfig(remoteConfig(config));
            }
        }
        return reply.build();
    }

    /** The remote config to push after a change, unless the island has it or was sent it. */
    public Optional<Opamp.ServerToAgent> push(RemoteConfig config) {
        if (lastSequence == null || !has(AgentCapabilities.AgentCapabilities_AcceptsRemoteConfig_VALUE)
                || config.hashEquals(sentHash.toByteArray())
                || statusReported && config.hashEquals(reportedHash.toByteArray())) {
            return Optional.empty();
        }
        return Optional.of(base().setRemoteConfig(remoteConfig(config)).build());
    }

    /** The restart command, when the island said it accepts one. */
    public Optional<Opamp.ServerToAgent> restart() {
        if (lastSequence == null || !has(AgentCapabilities.AgentCapabilities_AcceptsRestartCommand_VALUE)) {
            return Optional.empty();
        }
        return Optional.of(base().setCommand(Opamp.ServerToAgentCommand.newBuilder()
                .setType(Opamp.CommandType.CommandType_Restart)).build());
    }

    /** An error answer carries nothing but the instance uid. */
    public Opamp.ServerToAgent error(String message) {
        Opamp.ServerToAgent.Builder reply = Opamp.ServerToAgent.newBuilder()
                .setErrorResponse(Opamp.ServerErrorResponse.newBuilder()
                        .setType(Opamp.ServerErrorResponseType.ServerErrorResponseType_BadRequest)
                        .setErrorMessage(message));
        if (instanceUid != null) {
            reply.setInstanceUid(instanceUid);
        }
        return reply.build();
    }

    private Opamp.ServerToAgent.Builder base() {
        return Opamp.ServerToAgent.newBuilder().setInstanceUid(instanceUid).setCapabilities(SERVER_CAPABILITIES);
    }

    private boolean has(long capability) {
        return (capabilities & capability) != 0;
    }

    /** Whether the message carries the description and every other part of the state the island reports. */
    private boolean fullState(Opamp.AgentToServer message) {
        return message.hasAgentDescription()
                && (message.hasHealth() || !has(AgentCapabilities.AgentCapabilities_ReportsHealth_VALUE))
                && (message.hasEffectiveConfig()
                        || !has(AgentCapabilities.AgentCapabilities_ReportsEffectiveConfig_VALUE))
                && (message.hasRemoteConfigStatus()
                        || !has(AgentCapabilities.AgentCapabilities_ReportsRemoteConfig_VALUE));
    }

    private Opamp.AgentRemoteConfig remoteConfig(RemoteConfig config) {
        sentHash = ByteString.copyFrom(config.hash());
        return Opamp.AgentRemoteConfig.newBuilder()
                .setConfig(Opamp.AgentConfigMap.newBuilder()
                        .putConfigMap(RemoteConfig.PLAN_FILE, file(config.plan()))
                        .putConfigMap(RemoteConfig.CONNECTIONS_FILE, file(config.connections())))
                .setConfigHash(sentHash)
                .build();
    }

    private static Opamp.AgentConfigObject file(byte[] body) {
        return Opamp.AgentConfigObject.newBuilder()
                .setBody(ByteString.copyFrom(body))
                .setContentType(RemoteConfig.CONTENT_TYPE)
                .build();
    }
}
