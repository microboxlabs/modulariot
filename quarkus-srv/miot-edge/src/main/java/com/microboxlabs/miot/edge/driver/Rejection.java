package com.microboxlabs.miot.edge.driver;

/**
 * An input that cannot become a frame. {@link #reason()} is a stable code without the field, used as the metric
 * tag; {@link #code()} adds the field path in the provider payload.
 */
public class Rejection extends RuntimeException {

    public static final String UNPARSEABLE = "format.unparseable";
    public static final String DUPLICATE_KEY = "format.duplicate_key";
    public static final String INVALID_TYPE = "format.invalid_type";
    public static final String MISSING_FIELD = "missing_field";
    public static final String OUT_OF_RANGE = "out_of_range";
    public static final String ZERO_POSITION = "zero_position";
    public static final String TIMESTAMP_TOO_OLD = "timestamp_too_old";
    public static final String TIMESTAMP_IN_FUTURE = "timestamp_in_future";
    public static final String REQUEST_ID_TOO_LONG = "request_id_too_long";
    public static final String INVALID_FRAME = "invalid_frame";

    private final String reason;
    private final String field;

    public Rejection(String reason, String field, String message) {
        super(message, null, false, false);
        this.reason = reason;
        this.field = field;
    }

    public String reason() {
        return reason;
    }

    /** Path in the provider payload, such as {@code payload.unitTime}; null when the whole body is at fault. */
    public String field() {
        return field;
    }

    public String code() {
        return field == null ? reason : reason + ":" + field;
    }
}
