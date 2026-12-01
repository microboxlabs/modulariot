package com.microboxlabs.miot.edge.driver;

/**
 * Event types that drivers emit with a {@code data} object, and the metric that names the driver of a frame.
 * The keys of each {@code data} are documented in the docs site, Integration, Drivers, Event catalog.
 */
public final class EventCatalog {

    public static final String SPEED_LIMIT = "context.speed_limit";
    public static final String ADDRESS = "context.address";
    public static final String PROVIDER_RECEIVED = "ingest.provider_received";
    public static final String TRIP_INFO = "trip.info";
    public static final String TRAVEL_STATE = "trip.travel_state";
    public static final String IGNITION_HISTORY = "ignition.history";
    public static final String IDLE_STATUS = "idle.status";
    public static final String UNIT_LINK = "unit.link";

    /** Extension metric whose value is {@code {name, format, version}} of the driver that produced the frame. */
    public static final String DRIVER_METRIC = "x.ingest.driver";

    private EventCatalog() {
    }
}
