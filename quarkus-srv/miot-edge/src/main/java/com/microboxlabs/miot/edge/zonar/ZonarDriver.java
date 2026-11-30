package com.microboxlabs.miot.edge.zonar;

import cl.streamhub.gps.model.AssetTrackingData;
import cl.streamhub.gps.model.DriverInfo;
import cl.streamhub.gps.model.Event;
import cl.streamhub.gps.model.Gps;
import cl.streamhub.gps.model.Odometer;
import cl.streamhub.gps.model.Sensors;
import com.fasterxml.jackson.databind.JsonNode;
import com.microboxlabs.miot.edge.driver.DriverDescriptor;
import com.microboxlabs.miot.edge.driver.IngestDriver;
import com.microboxlabs.miot.edge.driver.Rejection;
import com.microboxlabs.miot.edge.driver.SourcePaths;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.ZonedDateTime;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/** Zonar/GPSTrackIt webhook readings ({@code zonar.v1}). */
public class ZonarDriver implements IngestDriver<ZonarReading> {

    public static final String NAME = "zonar";
    public static final String FORMAT = "zonar.v1";
    public static final String PATH = "/v1/zonar";
    static final String REQUEST_ID_PREFIX = "zn:";
    static final Set<String> ASSET_ID_FIELDS = Set.of("deviceLabel", "deviceId", "unitId");

    private final ZonarReader reader;
    private final String assetIdField;

    /** @param assetIdField payload field that becomes {@code asset_id}: deviceLabel, deviceId or unitId */
    public ZonarDriver(ZonarReader reader, String assetIdField) {
        if (!ASSET_ID_FIELDS.contains(assetIdField)) {
            throw new IllegalArgumentException(
                    "miot.edge.zonar.asset-id-field must be one of " + ASSET_ID_FIELDS + ", not " + assetIdField);
        }
        this.reader = reader;
        this.assetIdField = assetIdField;
    }

    @Override
    public String format() {
        return FORMAT;
    }

    @Override
    public Class<ZonarReading> inputType() {
        return ZonarReading.class;
    }

    @Override
    public List<AssetTrackingData> map(ZonarReading reading) {
        if (!reading.isNewReading()) {
            return List.of();
        }
        ZonarPayload p = reader.payload(reading);
        String assetId = switch (assetIdField) {
            case "deviceId" -> p.deviceId();
            case "unitId" -> p.unitId();
            default -> p.deviceLabel();
        };
        if (blank(assetId)) {
            throw new Rejection(Rejection.MISSING_FIELD, ZonarReader.payloadPath(reading, assetIdField),
                    "The field that names the asset is missing");
        }
        ZonedDateTime at = ZonedDateTime.ofInstant(Instant.ofEpochMilli(p.unitTime()), ZoneOffset.UTC);

        var frame = new AssetTrackingData();
        frame.setAssetId(assetId.trim());
        frame.setTimestamp(at);

        var gps = new Gps();
        gps.setLatitude(p.latitude().doubleValue());
        gps.setLongitude(p.longitude().doubleValue());
        if (p.speed() != null) {
            gps.setSpeed(finite(p.speed(), reading, "speed"));
        }
        if (p.heading() != null) {
            gps.setHeading(finite(p.heading(), reading, "heading"));
        }
        frame.setGps(gps);

        Boolean engine = ignition(p.ignitionStatus());
        if (engine != null || p.engineOdometer() != null) {
            var sensors = new Sensors();
            sensors.setEngineStatus(engine);
            if (p.engineOdometer() != null) {
                var odometer = new Odometer();
                odometer.setTotalDistance(finite(p.engineOdometer(), reading, "engineOdometer"));
                sensors.setOdometer(odometer);
            }
            frame.setSensors(sensors);
        }

        String driverId = noDriver(p.driverId()) ? null : p.driverId().trim();
        String driverName = blank(p.driverName()) ? null : p.driverName().trim();
        if (driverId != null || driverName != null) {
            var driver = new DriverInfo();
            driver.setDriverId(driverId);
            driver.setName(driverName);
            frame.setDriverInfo(driver);
        }

        if (!blank(p.eventName())) {
            var event = new Event();
            event.setEventType(p.eventName().trim());
            event.setTimestamp(at);
            frame.setEvents(List.of(event));
        }
        return List.of(frame);
    }

    @Override
    public String requestId(ZonarReading reading) {
        JsonNode rowId = ZonarReader.payloadValue(reading, "rowId");
        return rowId == null || rowId.isNull() || rowId.isContainerNode() || rowId.asText().isBlank()
                ? null
                : REQUEST_ID_PREFIX + rowId.asText().trim();
    }

    @Override
    public SourcePaths sourcePaths(ZonarReading reading) {
        return new SourcePaths(ZonarReader.payloadPath(reading, "Latitude"),
                ZonarReader.payloadPath(reading, "Longitude"),
                ZonarReader.payloadPath(reading, "unitTime"),
                ZonarReader.payloadPath(reading, "rowId"));
    }

    @Override
    public DriverDescriptor descriptor() {
        return new DriverDescriptor(NAME, FORMAT, "http-webhook", PATH + "/readings", PATH + "/validate",
                PATH + "/openapi", PATH + "/docs");
    }

    private static double finite(BigDecimal value, ZonarReading reading, String field) {
        double d = value.doubleValue();
        if (!Double.isFinite(d)) {
            throw new Rejection(Rejection.OUT_OF_RANGE, ZonarReader.payloadPath(reading, field),
                    "The value is too large");
        }
        return d;
    }

    private static Boolean ignition(String status) {
        if (status == null) {
            return null;
        }
        return switch (status.trim().toLowerCase(Locale.ROOT)) {
            case "on" -> true;
            case "off" -> false;
            default -> null;
        };
    }

    private static boolean noDriver(String driverId) {
        return blank(driverId) || isZero(driverId.trim());
    }

    private static boolean isZero(String value) {
        try {
            return new BigDecimal(value).signum() == 0;
        } catch (NumberFormatException e) {
            return false;
        }
    }

    private static boolean blank(String value) {
        return value == null || value.isBlank();
    }
}
