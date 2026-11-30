package com.microboxlabs.miot.edge.zonar;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import org.eclipse.microprofile.openapi.annotations.media.Schema;

/**
 * The {@code payload} of a {@code DeviceReading}. Keys are matched without regard to case; numbers may come as JSON
 * strings. Fields not listed here ({@code serverTime}, {@code engineHours}, {@code hDop}, {@code speedLimit},
 * {@code address}, {@code deviceData}) are ignored.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
@Schema(name = "ZonarPayload")
public record ZonarPayload(
        @JsonProperty("Latitude") @Schema(examples = "4.123456789", required = true) @NotNull BigDecimal latitude,
        @JsonProperty("Longitude") @Schema(examples = "-74.123456789", required = true) @NotNull BigDecimal longitude,
        @Schema(examples = "VEH-001") String deviceLabel,
        @Schema(examples = "200000001") String deviceId,
        @Schema(examples = "860000000000001") String unitId,
        @Schema(description = "km/h", examples = "37") BigDecimal speed,
        @Schema(description = "Degrees", examples = "141") BigDecimal heading,
        @Schema(enumeration = {"on", "off"}) String ignitionStatus,
        @Schema(examples = "Drive") String eventName,
        @Schema(description = "Epoch milliseconds of the reading", examples = "1700000023000", required = true)
                @NotNull Long unitTime,
        @Schema(description = "Unique id of the reading", examples = "170000005659", required = true)
                @NotBlank String rowId,
        @Schema(description = "0 or empty when no driver is identified") String driverId,
        String driverName,
        @Schema(examples = "15000.0") BigDecimal engineOdometer) {
}
