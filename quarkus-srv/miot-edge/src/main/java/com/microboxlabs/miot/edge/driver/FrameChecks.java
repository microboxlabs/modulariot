package com.microboxlabs.miot.edge.driver;

import cl.streamhub.gps.model.AssetTrackingData;
import cl.streamhub.gps.model.Gps;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validator;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Comparator;
import java.util.Set;

/** Checks every frame passes before it is published. Each failure is a {@link Rejection}. */
public class FrameChecks {

    public static final int MAX_REQUEST_ID = 32;

    private final Validator validator;
    private final Clock clock;
    private final Duration maxAge;
    private final Duration maxAhead;

    public FrameChecks(Validator validator, Clock clock, Duration maxAge, Duration maxAhead) {
        this.validator = validator;
        this.clock = clock;
        this.maxAge = maxAge;
        this.maxAhead = maxAhead;
    }

    public void check(AssetTrackingData frame, String requestId, SourcePaths paths) {
        if (requestId == null || requestId.isBlank()) {
            throw new Rejection(Rejection.MISSING_FIELD, paths.requestId(), "The request id is missing");
        }
        if (requestId.length() > MAX_REQUEST_ID) {
            throw new Rejection(Rejection.REQUEST_ID_TOO_LONG, paths.requestId(),
                    "The request id " + requestId + " is longer than " + MAX_REQUEST_ID + " characters");
        }
        Gps gps = frame.getGps();
        if (gps == null) {
            throw new Rejection(Rejection.MISSING_FIELD, paths.latitude(), "The position is missing");
        }
        double lat = gps.getLatitude();
        double lon = gps.getLongitude();
        if (!Double.isFinite(lat) || lat < -90 || lat > 90) {
            throw new Rejection(Rejection.OUT_OF_RANGE, paths.latitude(), "Latitude must be within [-90, 90]");
        }
        if (!Double.isFinite(lon) || lon < -180 || lon > 180) {
            throw new Rejection(Rejection.OUT_OF_RANGE, paths.longitude(), "Longitude must be within [-180, 180]");
        }
        if (lat == 0 && lon == 0) {
            throw new Rejection(Rejection.ZERO_POSITION, paths.latitude(), "The position is 0, 0");
        }
        if (frame.getTimestamp() == null) {
            throw new Rejection(Rejection.MISSING_FIELD, paths.timestamp(), "The timestamp is missing");
        }
        Instant at = frame.getTimestamp().toInstant();
        Instant now = clock.instant();
        if (at.isBefore(now.minus(maxAge))) {
            throw new Rejection(Rejection.TIMESTAMP_TOO_OLD, paths.timestamp(),
                    "The timestamp " + at + " is older than " + maxAge);
        }
        if (at.isAfter(now.plus(maxAhead))) {
            throw new Rejection(Rejection.TIMESTAMP_IN_FUTURE, paths.timestamp(),
                    "The timestamp " + at + " is more than " + maxAhead + " ahead");
        }
        Set<ConstraintViolation<AssetTrackingData>> violations = validator.validate(frame);
        if (!violations.isEmpty()) {
            ConstraintViolation<AssetTrackingData> first = violations.stream()
                    .min(Comparator.comparing(v -> v.getPropertyPath().toString()))
                    .orElseThrow();
            throw new Rejection(Rejection.INVALID_FRAME, first.getPropertyPath().toString(), first.getMessage());
        }
    }
}
