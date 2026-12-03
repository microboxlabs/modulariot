package com.microboxlabs.miot.edge.zonar;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.fasterxml.jackson.databind.JsonNode;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import org.eclipse.microprofile.openapi.annotations.enums.SchemaType;
import org.eclipse.microprofile.openapi.annotations.media.Schema;

/**
 * The {@code payload} of a {@code DeviceReading}. Keys are matched without regard to case; numbers may come as JSON
 * strings. {@code address} and {@code deviceData} stay raw: {@link ZonarExtras} reads the keys it knows and ignores
 * the rest.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
@Schema(name = "ZonarPayload")
public record ZonarPayload(
        @JsonProperty("Latitude") @Schema(examples = "4.123456789", required = true) @NotNull BigDecimal latitude,
        @JsonProperty("Longitude") @Schema(examples = "-74.123456789", required = true) @NotNull BigDecimal longitude,
        @Schema(examples = "VEH-001") String deviceLabel,
        @Schema(examples = "200000001") String deviceId,
        @Schema(examples = "860000000000001") String unitId,
        @Schema(description = "km/h", examples = "37", required = true) @NotNull BigDecimal speed,
        @Schema(description = "Degrees", examples = "141") BigDecimal heading,
        @Schema(enumeration = {"on", "off"}) String ignitionStatus,
        @Schema(examples = "Drive") String eventName,
        @Schema(description = "Epoch milliseconds of the reading", examples = "1700000023000", required = true)
                @NotNull Long unitTime,
        @Schema(description = "Unique id of the reading", examples = "170000005659", required = true)
                @NotBlank String rowId,
        @Schema(description = "0 or empty when no driver is identified") String driverId,
        String driverName,
        @Schema(examples = "15000.0") BigDecimal engineOdometer,
        @Schema(description = "Epoch milliseconds when Zonar received the reading", examples = "1700000057351")
                Long serverTime,
        @Schema(description = "Horizontal dilution of precision, unitless", examples = "0.8") BigDecimal hDop,
        @Schema(description = "Engine hours counter; unit to be confirmed by Zonar", examples = "3000000")
                BigDecimal engineHours,
        @Schema(description = "Vehicle identification number read from the ECU") String ecuVin,
        @Schema(description = "Speed limit of the road segment, km/h", examples = "60.0") BigDecimal speedLimit,
        @Schema(type = SchemaType.OBJECT, implementation = java.util.Map.class,
                description = "Address resolved by Zonar: address, city, state, zip, country, formatted")
                JsonNode address,
        @Schema(type = SchemaType.OBJECT, implementation = java.util.Map.class,
                description = "Zonar device context: trip, ignition, idle, linked unit and lookup status")
                JsonNode deviceData) {
}
