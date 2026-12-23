package com.microboxlabs.miot.cli;

import com.oracle.svm.core.annotate.Alias;
import com.oracle.svm.core.annotate.Substitute;
import com.oracle.svm.core.annotate.TargetClass;
import io.github.merlimat.slog.Logger;
import io.github.merlimat.slog.impl.LoggerDiscovery;
import java.time.Clock;

// Native images use Quarkus' SLF4J provider. The optional Log4j Core adapter is absent.
@TargetClass(LoggerDiscovery.class)
final class PulsarLoggingSubstitution {
    private PulsarLoggingSubstitution() {}

    @Substitute
    static Logger createLogger(String name, Attributes attributes, Clock clock) {
        return (Logger) (Object) new Slf4jLogger(name, attributes, clock);
    }

    @TargetClass(className = "io.github.merlimat.slog.impl.AttrChain")
    static final class Attributes {}

    @TargetClass(className = "io.github.merlimat.slog.impl.Slf4jLogger")
    static final class Slf4jLogger {
        @Alias
        Slf4jLogger(String name, Attributes attributes, Clock clock) {}
    }
}
