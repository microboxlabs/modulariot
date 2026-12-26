package com.microboxlabs.miot.trama.opamp;

import com.google.protobuf.InvalidProtocolBufferException;
import opamp.proto.v1.Opamp;

/**
 * OpAMP messages on the wire. A WebSocket frame is a header byte 0x00 followed by the protobuf message; a plain-HTTP
 * body is the protobuf message alone.
 */
public final class OpampFrames {

    /** A frame the server answers with {@code ServerErrorResponse{type: BAD_REQUEST}}. */
    public static final class Malformed extends Exception {
        public Malformed(String message) {
            super(message, null, false, false);
        }
    }

    private OpampFrames() {
    }

    public static Opamp.AgentToServer decode(byte[] frame) throws Malformed {
        if (frame == null || frame.length == 0 || frame[0] != 0) {
            throw new Malformed("The frame header must be 0x00");
        }
        try {
            return Opamp.AgentToServer.parser().parseFrom(frame, 1, frame.length - 1);
        } catch (InvalidProtocolBufferException e) {
            throw new Malformed("The frame is not an AgentToServer message");
        }
    }

    public static Opamp.AgentToServer decodeBody(byte[] body) throws Malformed {
        try {
            return Opamp.AgentToServer.parseFrom(body == null ? new byte[0] : body);
        } catch (InvalidProtocolBufferException e) {
            throw new Malformed("The body is not an AgentToServer message");
        }
    }

    public static byte[] encode(Opamp.ServerToAgent message) {
        byte[] body = message.toByteArray();
        byte[] frame = new byte[body.length + 1];
        System.arraycopy(body, 0, frame, 1, body.length);
        return frame;
    }
}
