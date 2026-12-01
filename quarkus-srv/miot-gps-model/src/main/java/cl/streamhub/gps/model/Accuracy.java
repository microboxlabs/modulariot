package cl.streamhub.gps.model;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.quarkus.runtime.annotations.RegisterForReflection;
import org.eclipse.microprofile.openapi.annotations.extensions.Extension;
import org.eclipse.microprofile.openapi.annotations.media.Schema;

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
    private Double horizontal;

    @Schema(
        description = "Vertical accuracy in meters. E.g., 5.0 (high precision), 50.0 (low precision)",
        minimum = "0",
        required = false, //
        extensions = {@Extension(name = "x-order", value = "2", parseValue = true)} //
    )
    private Double vertical;

    @Schema(
        description = "Horizontal dilution of precision (HDOP), unitless. Under 1 ideal, 1-2 excellent, 2-5 good, "
            + "5-10 moderate, over 10 poor.",
        minimum = "0",
        examples = {"0.8"},
        required = false, //
        extensions = {@Extension(name = "x-order", value = "3", parseValue = true)} //
    )
    private Double hdop;

    public Double getHorizontal() {
        return horizontal;
    }

    public void setHorizontal(Double horizontal) {
        this.horizontal = horizontal;
    }

    public Double getVertical() {
        return vertical;
    }

    public void setVertical(Double vertical) {
        this.vertical = vertical;
    }

    public Double getHdop() {
        return hdop;
    }

    public void setHdop(Double hdop) {
        this.hdop = hdop;
    }
}
