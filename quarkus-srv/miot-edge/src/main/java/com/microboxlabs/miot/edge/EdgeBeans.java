package com.microboxlabs.miot.edge;

import com.microboxlabs.miot.edge.driver.FrameChecks;
import com.microboxlabs.miot.edge.zonar.ZonarDriver;
import com.microboxlabs.miot.edge.zonar.ZonarReader;
import io.quarkus.arc.properties.IfBuildProperty;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.inject.Produces;
import jakarta.validation.Validator;
import java.time.Clock;
import java.time.Duration;
import org.eclipse.microprofile.config.inject.ConfigProperty;

@ApplicationScoped
@IfBuildProperty(name = "miot.component.edge.enabled", stringValue = "true")
public class EdgeBeans {

    @Produces
    @ApplicationScoped
    FrameChecks frameChecks(Validator validator,
            @ConfigProperty(name = "miot.edge.max-age", defaultValue = "P7D") Duration maxAge,
            @ConfigProperty(name = "miot.edge.max-ahead", defaultValue = "PT5M") Duration maxAhead) {
        return new FrameChecks(validator, Clock.systemUTC(), maxAge, maxAhead);
    }

    @Produces
    @ApplicationScoped
    ZonarReader zonarReader(Validator validator) {
        return new ZonarReader(validator);
    }

    @Produces
    @ApplicationScoped
    ZonarDriver zonarDriver(ZonarReader reader,
            @ConfigProperty(name = "miot.edge.zonar.asset-id-field", defaultValue = "deviceLabel") String field,
            @ConfigProperty(name = "quarkus.application.version", defaultValue = "unknown") String version) {
        return new ZonarDriver(reader, field, version);
    }
}
