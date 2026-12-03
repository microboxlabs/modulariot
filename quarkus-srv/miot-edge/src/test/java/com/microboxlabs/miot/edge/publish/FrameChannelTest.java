package com.microboxlabs.miot.edge.publish;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertNull;

import cl.streamhub.gps.model.EnvelopedMessage;
import io.smallrye.mutiny.helpers.test.UniAssertSubscriber;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import org.eclipse.microprofile.reactive.messaging.Message;
import org.junit.jupiter.api.Test;

class FrameChannelTest {

    @Test
    void framesBeyondThePendingLimitFailUntilTheBrokerAcknowledges() {
        FrameChannel channel = new FrameChannel(2);
        List<Message<byte[]>> sent = new CopyOnWriteArrayList<>();
        channel.frames().subscribe().with(sent::add);

        var first = channel.send(new EnvelopedMessage(), "a").subscribe().withSubscriber(UniAssertSubscriber.create());
        var second = channel.send(new EnvelopedMessage(), "b").subscribe().withSubscriber(UniAssertSubscriber.create());
        var third = channel.send(new EnvelopedMessage(), "c").subscribe().withSubscriber(UniAssertSubscriber.create());
        assertEquals(2, sent.size());
        assertInstanceOf(FrameChannel.PublishException.class, third.getFailure());

        sent.get(0).ack();
        first.assertCompleted();
        sent.get(1).nack(new IllegalStateException("broker"));
        assertInstanceOf(FrameChannel.PublishException.class, second.getFailure());

        var fourth = channel.send(new EnvelopedMessage(), "d").subscribe().withSubscriber(UniAssertSubscriber.create());
        assertEquals(3, sent.size());
        assertNull(fourth.getFailure());
    }
}
