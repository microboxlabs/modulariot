package com.microboxlabs.miot.trama.opamp;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.google.protobuf.ByteString;
import com.microboxlabs.miot.trama.service.PlanDocument;
import com.microboxlabs.miot.trama.service.RemoteConfig;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Supplier;
import opamp.proto.v1.Anyvalue;
import opamp.proto.v1.Opamp;
import org.junit.jupiter.api.Test;

class OpampSessionTest {

    static final long ISLAND_CAPABILITIES = 0x1C07;
    private static final UUID INSTANCE = UUID.fromString("01940000-0000-7000-8000-0000000000aa");
    private static final RemoteConfig CONFIG = RemoteConfig.of(null, List.of(), null, null);
    private static final RemoteConfig NEXT = RemoteConfig.of(
            PlanDocument.fromStored(PlanDocument.EMPTY).render(1), List.of(), null, null);

    private final OpampSession session = new OpampSession();

    @Test
    void theFirstReplyCarriesCapabilitiesAndTheRemoteConfig() {
        Opamp.ServerToAgent reply = session.reply(fullState(0, ByteString.EMPTY), () -> CONFIG);

        assertArrayEquals(bytes(INSTANCE), reply.getInstanceUid().toByteArray());
        assertEquals(0x7, reply.getCapabilities());
        assertEquals(0, reply.getFlags());
        Opamp.AgentRemoteConfig remote = reply.getRemoteConfig();
        assertArrayEquals(CONFIG.hash(), remote.getConfigHash().toByteArray());
        assertArrayEquals(CONFIG.plan(), remote.getConfig().getConfigMapMap().get("plan.json").getBody().toByteArray());
        assertEquals("application/json", remote.getConfig().getConfigMapMap().get("connections.json").getContentType());

        Opamp.ServerToAgent heartbeat = session.reply(heartbeat(1), () -> CONFIG);
        assertFalse(heartbeat.hasRemoteConfig(), "not sent twice");
        assertEquals(0x7, heartbeat.getCapabilities());
    }

    @Test
    void anIslandThatHasTheCurrentConfigIsNotSentIt() {
        AtomicInteger reads = new AtomicInteger();
        Supplier<RemoteConfig> current = () -> {
            reads.incrementAndGet();
            return CONFIG;
        };
        assertFalse(session.reply(fullState(0, ByteString.copyFrom(CONFIG.hash())), current).hasRemoteConfig());
        assertTrue(session.push(CONFIG).isEmpty());
        assertTrue(session.push(NEXT).isPresent(), "a change is pushed");
        assertTrue(session.push(NEXT).isEmpty(), "once");
        assertEquals(1, reads.get());
    }

    @Test
    void aSequenceGapOrAPartialFirstMessageAsksForTheFullState() {
        assertEquals(1, session.reply(heartbeat(5), () -> CONFIG).getFlags(), "partial first message");
        assertEquals(0, session.reply(fullState(6, ByteString.EMPTY), () -> CONFIG).getFlags());
        assertEquals(0, session.reply(heartbeat(7), () -> CONFIG).getFlags());
        assertEquals(1, session.reply(heartbeat(9), () -> CONFIG).getFlags(), "gap");
        assertEquals(0, session.reply(fullState(10, ByteString.EMPTY), () -> CONFIG).getFlags());
    }

    @Test
    void afterAGapOnlyAMessageWithEveryReportedPartIsTheFullState() {
        session.reply(fullState(0, ByteString.EMPTY), () -> CONFIG);
        Opamp.AgentToServer descriptionOnly = heartbeat(5).toBuilder()
                .setAgentDescription(fullState(5, ByteString.EMPTY).getAgentDescription()).build();
        assertEquals(1, session.reply(descriptionOnly, () -> CONFIG).getFlags(), "the island reports health too");
        assertEquals(0, session.reply(fullState(9, ByteString.EMPTY), () -> CONFIG).getFlags());
        assertEquals(1, session.reply(fullState(12, ByteString.EMPTY).toBuilder().clearEffectiveConfig().build(),
                () -> CONFIG).getFlags(), "no effective config");

        OpampSession statusOnly = new OpampSession();
        assertEquals(0, statusOnly.reply(descriptionOnly.toBuilder().setCapabilities(0x3).build(), () -> CONFIG)
                .getFlags(), "an island that reports only its description");
    }

    @Test
    void theRestartCommandGoesOnlyToAnIslandThatAcceptsIt() {
        assertTrue(session.restart().isEmpty(), "no message yet");
        session.reply(fullState(0, ByteString.copyFrom(CONFIG.hash())), () -> CONFIG);

        Opamp.ServerToAgent restart = session.restart().orElseThrow();
        assertEquals(Opamp.CommandType.CommandType_Restart, restart.getCommand().getType());
        assertEquals(Opamp.ServerToAgent.newBuilder().setInstanceUid(restart.getInstanceUid())
                .setCapabilities(0x7).setCommand(restart.getCommand()).build(), restart, "nothing else beside it");

        OpampSession noRestart = new OpampSession();
        noRestart.reply(fullState(0, ByteString.EMPTY).toBuilder().setCapabilities(0x1805).build(), () -> CONFIG);
        assertTrue(noRestart.restart().isEmpty());
        assertTrue(noRestart.push(NEXT).isEmpty(), "does not accept remote config");
    }

    @Test
    void aPolledSessionContinuesFromTheStateThePreviousPollStored() {
        OpampSession first = OpampSession.polled(null);
        assertTrue(first.reply(fullState(0, ByteString.EMPTY), () -> CONFIG).hasRemoteConfig());

        OpampSession second = OpampSession.polled(first.state());
        Opamp.ServerToAgent applied = second.reply(fullState(1, ByteString.copyFrom(CONFIG.hash())), () -> CONFIG);
        assertEquals(0, applied.getFlags());
        assertFalse(applied.hasRemoteConfig());
        assertFalse(OpampSession.polled(second.state()).reply(heartbeat(2), () -> CONFIG).hasRemoteConfig(),
                "the reported hash is stored");

        OpampSession gap = OpampSession.polled(second.state());
        assertEquals(1, gap.reply(heartbeat(5), () -> CONFIG).getFlags());
        assertEquals(5L, gap.state().lastSequence());
    }

    @Test
    void aPolledSessionSendsTheConfigUntilTheIslandReportsIt() {
        OpampSession lost = OpampSession.polled(null);
        lost.reply(fullState(0, ByteString.EMPTY), () -> CONFIG);
        OpampSession next = OpampSession.polled(lost.state());
        Opamp.ServerToAgent again = next.reply(fullState(1, ByteString.EMPTY), () -> CONFIG);
        assertEquals(0, again.getFlags(), "no gap");
        assertTrue(again.hasRemoteConfig(), "the reply that carried it may be lost");
        assertTrue(OpampSession.polled(null).reply(heartbeat(0), () -> CONFIG).hasRemoteConfig(),
                "an island that never reported a hash");

        OpampSession webSocket = new OpampSession();
        webSocket.reply(fullState(0, ByteString.EMPTY), () -> CONFIG);
        assertFalse(webSocket.reply(fullState(1, ByteString.EMPTY), () -> CONFIG).hasRemoteConfig(),
                "a WebSocket connection sends it once");
    }

    @Test
    void aNewIslandProcessGetsTheConfigThePreviousOneReported() {
        OpampSession applied = OpampSession.polled(null);
        applied.reply(fullState(0, ByteString.copyFrom(CONFIG.hash())), () -> CONFIG);
        Opamp.AgentToServer restarted = heartbeat(0).toBuilder()
                .setInstanceUid(ByteString.copyFrom(bytes(UUID.fromString("01940000-0000-7000-8000-0000000000bb"))))
                .build();

        OpampSession polled = OpampSession.polled(applied.state());
        assertTrue(polled.reply(restarted, () -> CONFIG).hasRemoteConfig());
        assertFalse(polled.state().statusReported());

        OpampSession webSocket = new OpampSession();
        webSocket.reply(fullState(0, ByteString.EMPTY), () -> CONFIG);
        assertTrue(webSocket.reply(restarted, () -> CONFIG).hasRemoteConfig(), "a WebSocket sends it again");
    }

    @Test
    void aWaitingRestartIsTheWholeReplyWhenTheIslandAcceptsIt() {
        OpampSession first = OpampSession.polled(null);
        first.reply(fullState(0, ByteString.copyFrom(CONFIG.hash())), () -> CONFIG);
        OpampSession next = OpampSession.polled(first.state());
        Opamp.ServerToAgent restart = next.replyWithRestart(heartbeat(1), () -> NEXT);
        assertEquals(Opamp.ServerToAgent.newBuilder().setInstanceUid(restart.getInstanceUid()).setCapabilities(0x7)
                .setCommand(Opamp.ServerToAgentCommand.newBuilder()
                        .setType(Opamp.CommandType.CommandType_Restart)).build(), restart);
        assertTrue(OpampSession.polled(next.state()).reply(heartbeat(2), () -> NEXT).hasRemoteConfig(),
                "the config left out of the restart reply");

        Opamp.ServerToAgent noRestart = OpampSession.polled(null).replyWithRestart(fullState(0, ByteString.EMPTY)
                .toBuilder().setCapabilities(0x1807).build(), () -> CONFIG);
        assertFalse(noRestart.hasCommand());
        assertTrue(noRestart.hasRemoteConfig());
    }

    @Test
    void aRestartReplyToAMissedStateLeavesTheFullStateToTheNextMessage() {
        OpampSession first = new OpampSession();
        Opamp.ServerToAgent restart = first.replyWithRestart(heartbeat(5), () -> CONFIG);
        assertTrue(restart.hasCommand());
        assertEquals(0, restart.getFlags());
        assertEquals(1, first.reply(heartbeat(6), () -> CONFIG).getFlags(), "after a first message");

        OpampSession gap = new OpampSession();
        gap.reply(fullState(0, ByteString.EMPTY), () -> CONFIG);
        assertTrue(gap.replyWithRestart(heartbeat(4), () -> CONFIG).hasCommand());
        assertEquals(1, gap.reply(heartbeat(5), () -> CONFIG).getFlags(), "after a gap");

        OpampSession polled = OpampSession.polled(null);
        polled.replyWithRestart(heartbeat(0), () -> CONFIG);
        assertNull(polled.state().lastSequence(), "a poll stores the earlier state");

        OpampSession inOrder = new OpampSession();
        inOrder.reply(fullState(0, ByteString.EMPTY), () -> CONFIG);
        inOrder.replyWithRestart(heartbeat(1), () -> CONFIG);
        assertEquals(0, inOrder.reply(heartbeat(2), () -> CONFIG).getFlags(), "no missed state: the sequence moves on");
    }

    @Test
    void anErrorCarriesOnlyTheInstanceUid() {
        Opamp.ServerToAgent error = session.reply(fullState(0, ByteString.EMPTY).toBuilder()
                .setInstanceUid(ByteString.copyFrom(new byte[3])).build(), () -> CONFIG);
        assertEquals(Opamp.ServerErrorResponseType.ServerErrorResponseType_BadRequest,
                error.getErrorResponse().getType());
        assertFalse(error.hasRemoteConfig());
        assertEquals(0, error.getCapabilities());
    }

    @Test
    void framesStartWithAZeroHeader() throws Exception {
        Opamp.ServerToAgent message = session.reply(fullState(0, ByteString.EMPTY), () -> CONFIG);
        byte[] frame = OpampFrames.encode(message);
        assertEquals(0, frame[0]);
        assertEquals(message, Opamp.ServerToAgent.parseFrom(ByteBuffer.wrap(frame, 1, frame.length - 1)));

        byte[] agent = new byte[fullState(0, ByteString.EMPTY).getSerializedSize() + 1];
        fullState(0, ByteString.EMPTY).writeTo(com.google.protobuf.CodedOutputStream.newInstance(agent, 1,
                agent.length - 1));
        assertEquals(fullState(0, ByteString.EMPTY), OpampFrames.decode(agent));
        agent[0] = 1;
        assertThrows(OpampFrames.Malformed.class, () -> OpampFrames.decode(agent));
        assertThrows(OpampFrames.Malformed.class, () -> OpampFrames.decode(new byte[0]));
        assertThrows(OpampFrames.Malformed.class, () -> OpampFrames.decode(new byte[] {0, (byte) 0xff, 0x01}));
    }

    @Test
    void aReportHasWhatTheIslandRowStores() {
        AgentReport report = AgentReport.of(fullState(0, ByteString.copyFrom(CONFIG.hash())).toBuilder()
                .setRemoteConfigStatus(Opamp.RemoteConfigStatus.newBuilder()
                        .setLastRemoteConfigHash(ByteString.copyFrom(CONFIG.hash()))
                        .setStatus(Opamp.RemoteConfigStatuses.RemoteConfigStatuses_FAILED)
                        .setErrorMessage("El plan no se pudo leer"))
                .build());

        assertEquals(INSTANCE, report.instanceUid());
        assertEquals("0.1.0", report.version());
        assertEquals("{\"host.arch\":\"x86_64\",\"os.type\":\"linux\",\"service.instance.id\":\"" + INSTANCE
                + "\",\"service.name\":\"trama-island\",\"service.version\":\"0.1.0\"}", report.description());
        assertEquals("{\"healthy\":false,\"lastError\":\"recetas\",\"components\":{"
                + "\"recetas\":{\"healthy\":false,\"lastError\":\"embudo-ventas: source_failed\"}}}", report.health());
        assertEquals("{\"format\":1,\"plan\":0,\"boardServer\":\"none\"}", report.effective());
        assertEquals(CONFIG.hashHex(), report.appliedHash());
        assertEquals("FAILED", report.applyStatus());
        assertEquals("El plan no se pudo leer", report.applyError());

        AgentReport beat = AgentReport.of(heartbeat(1));
        assertFalse(beat.statusReported());
        assertNull(beat.health());
        assertNull(beat.description());
    }

    @Test
    void aReportLeavesOutWhatTheIslandRowCannotHold() {
        Opamp.AgentToServer.Builder message = fullState(0, ByteString.copyFrom(new byte[40])).toBuilder();
        message.getAgentDescriptionBuilder()
                .setIdentifyingAttributes(1, attribute("service.version", "1".repeat(101)))
                .addNonIdentifyingAttributes(attribute("host.na\u0000me", "bodega\u0000norte"));
        message.getHealthBuilder().setLastError("sin\u0000red");
        message.getRemoteConfigStatusBuilder().setErrorMessage("plan\u0000roto");
        message.getEffectiveConfigBuilder().getConfigMapBuilder().putConfigMap(AgentReport.EFFECTIVE_FILE,
                Opamp.AgentConfigObject.newBuilder().setBody(ByteString.copyFromUtf8("{\"nota\":\"a\\u0000b\"}"))
                        .build());

        AgentReport report = AgentReport.of(message.build());
        assertNull(report.version(), "over 100 characters");
        assertTrue(report.statusReported());
        assertNull(report.appliedHash(), "not 32 bytes");
        assertTrue(report.description().contains("\"host.name\":\"bodeganorte\""), report.description());
        assertTrue(report.health().startsWith("{\"healthy\":false,\"lastError\":\"sinred\""), report.health());
        assertEquals("planroto", report.applyError());
        assertNull(report.effective(), "a NUL in effective.json");
        assertNull(AgentReport.of(fullState(0, ByteString.EMPTY).toBuilder().setRemoteConfigStatus(
                Opamp.RemoteConfigStatus.newBuilder().setErrorMessage("\u0000")).build()).applyError());
    }

    @Test
    void onlyARealNulDropsTheEffectiveConfig() {
        assertEquals("{\"nota\":\"a\\\\u0000b\"}", effective("{\"nota\":\"a\\\\u0000b\"}"), "an escaped backslash");
        assertNull(effective("{\"a\":[{\"b\\u0000\":1}]}"), "a NUL in a key inside an array");
        assertNull(effective("{\"a\":[\"x\",\"\\u0000\"]}"), "a NUL in an array item");
    }

    private static String effective(String body) {
        Opamp.AgentToServer.Builder message = fullState(0, ByteString.EMPTY).toBuilder();
        message.getEffectiveConfigBuilder().getConfigMapBuilder().putConfigMap(AgentReport.EFFECTIVE_FILE,
                Opamp.AgentConfigObject.newBuilder().setBody(ByteString.copyFromUtf8(body)).build());
        return AgentReport.of(message.build()).effective();
    }

    static Opamp.AgentToServer fullState(long sequence, ByteString lastHash) {
        return Opamp.AgentToServer.newBuilder()
                .setInstanceUid(ByteString.copyFrom(bytes(INSTANCE)))
                .setSequenceNum(sequence)
                .setCapabilities(ISLAND_CAPABILITIES)
                .setAgentDescription(Opamp.AgentDescription.newBuilder()
                        .addIdentifyingAttributes(attribute("service.name", "trama-island"))
                        .addIdentifyingAttributes(attribute("service.version", "0.1.0"))
                        .addIdentifyingAttributes(attribute("service.instance.id", INSTANCE.toString()))
                        .addNonIdentifyingAttributes(attribute("os.type", "linux"))
                        .addNonIdentifyingAttributes(attribute("host.arch", "x86_64")))
                .setHealth(Opamp.ComponentHealth.newBuilder().setHealthy(false).setLastError("recetas")
                        .putComponentHealthMap("recetas", Opamp.ComponentHealth.newBuilder().setHealthy(false)
                                .setLastError("embudo-ventas: source_failed").build()))
                .setEffectiveConfig(Opamp.EffectiveConfig.newBuilder().setConfigMap(Opamp.AgentConfigMap.newBuilder()
                        .putConfigMap(AgentReport.EFFECTIVE_FILE, Opamp.AgentConfigObject.newBuilder()
                                .setBody(ByteString.copyFrom("{\"format\":1,\"plan\":0,\"boardServer\":\"none\"}",
                                        StandardCharsets.UTF_8))
                                .setContentType("application/json").build())))
                .setRemoteConfigStatus(Opamp.RemoteConfigStatus.newBuilder().setLastRemoteConfigHash(lastHash)
                        .setStatus(lastHash.isEmpty() ? Opamp.RemoteConfigStatuses.RemoteConfigStatuses_UNSET
                                : Opamp.RemoteConfigStatuses.RemoteConfigStatuses_APPLIED))
                .build();
    }

    static Opamp.AgentToServer heartbeat(long sequence) {
        return Opamp.AgentToServer.newBuilder().setInstanceUid(ByteString.copyFrom(bytes(INSTANCE)))
                .setSequenceNum(sequence).setCapabilities(ISLAND_CAPABILITIES).build();
    }

    static byte[] bytes(UUID id) {
        return ByteBuffer.allocate(16).putLong(id.getMostSignificantBits()).putLong(id.getLeastSignificantBits())
                .array();
    }

    private static Anyvalue.KeyValue attribute(String key, String value) {
        return Anyvalue.KeyValue.newBuilder().setKey(key)
                .setValue(Anyvalue.AnyValue.newBuilder().setStringValue(value)).build();
    }
}
