package com.microboxlabs.miot.edge.zonar;

import cl.streamhub.gps.model.Event;
import cl.streamhub.gps.model.metrics.MetricItem;
import cl.streamhub.gps.model.metrics.MetricsEnvelope;
import com.fasterxml.jackson.databind.JsonNode;
import com.microboxlabs.miot.edge.driver.EventCatalog;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * The parts of a Zonar reading that are not position: catalog events and telemetry metrics. Keys inside
 * {@code address} and {@code deviceData} match without regard to case; a value of the wrong type is left out.
 */
final class ZonarExtras {

    static final String SOURCE = "oem";

    private ZonarExtras() {
    }

    static List<Event> events(ZonarPayload p, ZonedDateTime at, Double speedKph) {
        List<Event> events = new ArrayList<>();
        JsonNode data = p.deviceData();

        Map<String, Object> speedLimit = new LinkedHashMap<>();
        Double limit = p.speedLimit() == null ? null : p.speedLimit().doubleValue();
        put(speedLimit, "limit_kph", limit);
        putLookup(speedLimit, field(data, "speedLimitStatus"));
        if (!speedLimit.isEmpty()) {
            Event e = event(EventCatalog.SPEED_LIMIT, at, speedLimit);
            if (limit != null && speedKph != null) {
                e.setThresholdExceeded(speedKph > limit);
            }
            events.add(e);
        }

        Map<String, Object> address = new LinkedHashMap<>();
        for (String key : List.of("address", "city", "state", "zip", "country", "formatted")) {
            put(address, key, text(field(p.address(), key)));
        }
        putLookup(address, field(data, "addressStatus"));
        add(events, EventCatalog.ADDRESS, at, address);

        if (p.serverTime() != null) {
            ZonedDateTime received = epochMillis(p.serverTime());
            Map<String, Object> ingest = new LinkedHashMap<>();
            ingest.put("received_at", received.toString());
            ingest.put("delay_ms", p.serverTime() - at.toInstant().toEpochMilli());
            events.add(event(EventCatalog.PROVIDER_RECEIVED, received, ingest));
        }

        Map<String, Object> trip = new LinkedHashMap<>();
        put(trip, "trip_id", text(field(data, "tripID")));
        put(trip, "started_at", instant(field(data, "LastTripStartTime")));
        put(trip, "notification_type", text(field(data, "notificationType")));
        put(trip, "accumulated_distance", number(field(data, "accumulatedDistance")));
        add(events, EventCatalog.TRIP_INFO, at, trip);

        JsonNode detail = field(data, "detail");
        Map<String, Object> travel = new LinkedHashMap<>();
        put(travel, "trip_id", text(field(detail, "tripID")));
        put(travel, "last_event", text(field(detail, "LastTravelEventGenerated")));
        put(travel, "last_event_at", instant(field(detail, "LastTravelEventUnitTime")));
        put(travel, "last_event_speed_kph", number(field(detail, "LastTravelEventSpeed")));
        put(travel, "no_motion_since", instant(field(detail, "transitioningToNoMotionUnitTime")));
        put(travel, "completed", bool(field(detail, "completed")));
        put(travel, "reading_event", text(field(detail, "eventName")));
        put(travel, "reading_at", instant(field(detail, "unitTime")));
        put(travel, "reading_row_id", text(field(detail, "rowId")));
        add(events, EventCatalog.TRAVEL_STATE, at, travel);

        Map<String, Object> ignition = new LinkedHashMap<>();
        put(ignition, "last_on", instant(field(data, "LastIgnitionOn")));
        put(ignition, "last_off", instant(field(data, "LastIgnitionOff")));
        add(events, EventCatalog.IGNITION_HISTORY, at, ignition);

        Map<String, Object> idle = new LinkedHashMap<>();
        put(idle, "status", text(field(data, "idleStatus")));
        add(events, EventCatalog.IDLE_STATUS, at, idle);

        Map<String, Object> link = new LinkedHashMap<>();
        put(link, "mode", number(field(data, "LinkedMode")));
        put(link, "unit_id", text(field(data, "LinkedUnitId")));
        add(events, EventCatalog.UNIT_LINK, at, link);
        return events;
    }

    static MetricsEnvelope metrics(ZonarReading reading, ZonarPayload p, ZonedDateTime at, String driverVersion) {
        List<MetricItem> items = new ArrayList<>();
        Map<String, Object> driver = new LinkedHashMap<>();
        driver.put("name", ZonarDriver.NAME);
        driver.put("format", ZonarDriver.FORMAT);
        driver.put("version", driverVersion);
        items.add(item(EventCatalog.DRIVER_METRIC, driver, at, null));

        if (!blank(p.deviceId())) {
            items.add(item("x.ext.device_id", p.deviceId().trim(), at, null));
        }
        if (!blank(reading.entityId())) {
            items.add(item("x.ext.entity_id", reading.entityId().trim(), at, null));
        }
        if (p.engineHours() != null) {
            MetricItem hours = item("x.ext.engine_hours", p.engineHours().doubleValue(), at, null);
            JsonNode info = field(p.deviceData(), "engineHourInfo");
            Map<String, Object> meta = new LinkedHashMap<>();
            put(meta, "previous_reading_hours", number(field(info, "previousReadingHours")));
            put(meta, "current_reading_hours", number(field(info, "currentReadingHours")));
            hours.setMeta(meta.isEmpty() ? null : meta);
            items.add(hours);
        }
        if (!blank(p.ecuVin())) {
            items.add(item("vehicle.vin", p.ecuVin().trim(), at, null));
        }

        MetricsEnvelope envelope = new MetricsEnvelope();
        envelope.setSchema("miot.metrics@1.0");
        envelope.setDeviceTs(at);
        envelope.setItems(items);
        envelope.setCapabilities(Map.of("ingest.driver", ZonarDriver.NAME, "ingest.format", ZonarDriver.FORMAT,
                "ingest.driver_version", driverVersion));
        return envelope;
    }

    /** The receiver's IMEI: {@code unitId} when it has 15 digits. */
    static String imei(String unitId) {
        return unitId != null && unitId.trim().matches("\\d{15}") ? unitId.trim() : null;
    }

    static Double accumulatedDistance(ZonarPayload p) {
        return number(field(p.deviceData(), "accumulatedDistance"));
    }

    private static MetricItem item(String key, Object value, ZonedDateTime at, String unit) {
        MetricItem item = new MetricItem();
        item.setK(key);
        item.setV(value);
        item.setU(unit);
        item.setTs(at);
        item.setSrc(SOURCE);
        return item;
    }

    private static void add(List<Event> events, String type, ZonedDateTime at, Map<String, Object> data) {
        if (!data.isEmpty()) {
            events.add(event(type, at, data));
        }
    }

    private static Event event(String type, ZonedDateTime at, Map<String, Object> data) {
        Event e = new Event();
        e.setEventType(type);
        e.setTimestamp(at);
        e.setData(data);
        return e;
    }

    private static void putLookup(Map<String, Object> target, JsonNode status) {
        Map<String, Object> lookup = new LinkedHashMap<>();
        put(lookup, "success", bool(field(status, "success")));
        put(lookup, "source", text(field(status, "source")));
        put(lookup, "message", text(field(status, "message")));
        if (!lookup.isEmpty()) {
            target.put("lookup", lookup);
        }
    }

    private static void put(Map<String, Object> target, String key, Object value) {
        if (value != null) {
            target.put(key, value);
        }
    }

    /** The value of {@code name} in {@code object}, matched without regard to case, or null. */
    static JsonNode field(JsonNode object, String name) {
        if (object == null || !object.isObject()) {
            return null;
        }
        for (Iterator<Map.Entry<String, JsonNode>> it = object.fields(); it.hasNext(); ) {
            Map.Entry<String, JsonNode> entry = it.next();
            if (entry.getKey().equalsIgnoreCase(name)) {
                return entry.getValue().isNull() ? null : entry.getValue();
            }
        }
        return null;
    }

    private static String text(JsonNode node) {
        if (node == null || node.isContainerNode()) {
            return null;
        }
        String value = node.asText().trim();
        return value.isEmpty() ? null : value;
    }

    private static Double number(JsonNode node) {
        if (node == null) {
            return null;
        }
        if (node.isNumber()) {
            double d = node.doubleValue();
            return Double.isFinite(d) ? d : null;
        }
        if (node.isTextual()) {
            try {
                double d = new BigDecimal(node.asText().trim()).doubleValue();
                return Double.isFinite(d) ? d : null;
            } catch (NumberFormatException e) {
                return null;
            }
        }
        return null;
    }

    private static Boolean bool(JsonNode node) {
        if (node == null) {
            return null;
        }
        if (node.isBoolean()) {
            return node.booleanValue();
        }
        String value = node.asText().trim();
        return "true".equalsIgnoreCase(value) ? Boolean.TRUE : "false".equalsIgnoreCase(value) ? Boolean.FALSE : null;
    }

    private static String instant(JsonNode node) {
        Double millis = number(node);
        return millis == null ? null : epochMillis(millis.longValue()).toString();
    }

    private static ZonedDateTime epochMillis(long millis) {
        return ZonedDateTime.ofInstant(Instant.ofEpochMilli(millis), ZoneOffset.UTC);
    }

    private static boolean blank(String value) {
        return value == null || value.isBlank();
    }
}
