package com.microboxlabs.miot.edge;

import com.microboxlabs.miot.edge.driver.DriverDescriptor;
import com.microboxlabs.miot.edge.driver.IngestDriver;
import io.quarkus.arc.properties.IfBuildProperty;
import jakarta.enterprise.inject.Instance;
import jakarta.inject.Inject;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import java.util.Comparator;
import java.util.List;
import org.eclipse.microprofile.openapi.annotations.Operation;
import org.eclipse.microprofile.openapi.annotations.tags.Tag;

@Path("/v1/drivers")
@Tag(name = "Ingest drivers", description = "Provider formats the ingest edge accepts")
@IfBuildProperty(name = "miot.component.edge.enabled", stringValue = "true")
public class DriversResource {

    private final Instance<IngestDriver<?>> drivers;

    @Inject
    DriversResource(Instance<IngestDriver<?>> drivers) {
        this.drivers = drivers;
    }

    @GET
    @Produces(MediaType.APPLICATION_JSON)
    @Operation(operationId = "listIngestDrivers", summary = "List the provider drivers of the ingest edge")
    public List<DriverDescriptor> list() {
        return drivers.stream().map(IngestDriver::descriptor)
                .sorted(Comparator.comparing(DriverDescriptor::name))
                .toList();
    }
}
