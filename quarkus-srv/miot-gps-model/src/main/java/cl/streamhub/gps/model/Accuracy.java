package cl.streamhub.gps.model;

import com.fasterxml.jackson.annotation.JsonGetter;
import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonSetter;
import io.quarkus.runtime.annotations.RegisterForReflection;
import org.eclipse.microprofile.openapi.annotations.extensions.Extension;
import org.eclipse.microprofile.openapi.annotations.media.Schema;

/**
 * horizontal and vertical stay primitive fields: the topic schema registered them as non-null doubles and the broker
 * requires FULL compatibility. NaN marks an absent value; the getters return null for it and JSON leaves it out.
 */
@Schema(description = "Accuracy of the GPS fix. Send only the values the receiver reports.")
@RegisterForReflection
@JsonInclude(JsonInclude.Include.NON_NULL)
public class Accuracy {
    @Schema(
        description = "Horizontal accuracy in meters. E.g., 5.0 (high precision), 100.0 (low precision)",
        minimum = "0",
        required = false, //
        extensions = {@Extension(name = "x-order", value = "1", parseValue = true)} //
    )
    private double horizontal = Double.NaN;

    @Schema(
        description = "Vertical accuracy in meters. E.g., 5.0 (high precision), 50.0 (low precision)",
        minimum = "0",
        required = false, //
        extensions = {@Extension(name = "x-order", value = "2", parseValue = true)} //
    )
    private double vertical = Double.NaN;

    @Schema(
        description = "Horizontal dilution of precision (HDOP), unitless. Under 1 ideal, 1-2 excellent, 2-5 good, "
            + "5-10 moderate, over 10 poor.",
        minimum = "0",
        examples = {"0.8"},
        required = false, //
        extensions = {@Extension(name = "x-order", value = "3", parseValue = true)} //
    )
    private Double hdop;

    @JsonGetter("horizontal")
    public Double getHorizontal() {
        return Double.isNaN(horizontal) ? null : horizontal;
    }

    @JsonSetter("horizontal")
    public void setHorizontal(Double horizontal) {
        this.horizontal = horizontal == null ? Double.NaN : horizontal;
    }

    @JsonGetter("vertical")
    public Double getVertical() {
        return Double.isNaN(vertical) ? null : vertical;
    }

    @JsonSetter("vertical")
    public void setVertical(Double vertical) {
        this.vertical = vertical == null ? Double.NaN : vertical;
    }

    public Double getHdop() {
        return hdop;
    }

    public void setHdop(Double hdop) {
        this.hdop = hdop;
    }
}
