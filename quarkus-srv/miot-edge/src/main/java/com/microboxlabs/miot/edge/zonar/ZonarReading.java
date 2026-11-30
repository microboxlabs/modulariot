package com.microboxlabs.miot.edge.zonar;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.databind.JsonNode;
import jakarta.validation.constraints.NotBlank;
import org.eclipse.microprofile.openapi.annotations.media.Schema;

/**
 * One Zonar/GPSTrackIt webhook delivery: a change event of one entity. {@link #payload()} stays raw until the event
 * is known to be a device reading. {@link #payloadKey()} is the payload's key as sent.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
@Schema(name = "ZonarReading", description = "Zonar/GPSTrackIt webhook delivery, one record per request")
public record ZonarReading(
        @Schema(examples = "DeviceReading", required = true) @NotBlank String entityName,
        @Schema(examples = "200000001") String entityId,
        @Schema(examples = "created", required = true) @NotBlank String event,
        @Schema(implementation = ZonarPayload.class) JsonNode payload,
        @JsonIgnore @Schema(hidden = true) String payloadKey) {

    public static final String DEVICE_READING = "DeviceReading";
    public static final String CREATED = "created";

    /** Only created device readings become frames; every other event is acknowledged and ignored. */
    public boolean isNewReading() {
        return DEVICE_READING.equals(entityName) && CREATED.equals(event);
    }
}
