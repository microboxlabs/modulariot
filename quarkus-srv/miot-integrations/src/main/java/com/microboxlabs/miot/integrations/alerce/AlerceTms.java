package com.microboxlabs.miot.integrations.alerce;

/**
 * Job type, payload fields and connection keys of the Alerce TMS arrival (4.7) job, and the event of the delivery
 * (5.11) binding. Both contracts are documented in {@code docs/alerce-tms-jobs.md}.
 */
public final class AlerceTms {

    private AlerceTms() {
    }

    public static final String JOB_ARRIVAL = "alerce_arrival";

    /** One expedition delivered; a binding on this event sends the 5.11. */
    public static final String EVENT_EXPEDITION_DELIVERED = "delivery.expedition_delivered";

    /** The context roots of {@link #EVENT_EXPEDITION_DELIVERED}. */
    public static final java.util.Set<String> EXPEDITION_DELIVERED_TEMPLATE_ROOTS =
            java.util.Set.of("service", "truck", "expedition", "delivery");

    public static final String PAYLOAD_SERVICE_CODE = "serviceCode";
    public static final String PAYLOAD_DELEGATE_CODE = "delegateCode";
    public static final String PAYLOAD_ARRIVAL_AT = "arrivalAt";
    public static final String PAYLOAD_COMMENT = "comment";

    /** Connection metadata. {@link #META_ARRIVAL_PATH} marks the connection the arrival uses. */
    public static final String META_TMS_ORGANIZATION = "tmsOrganization";
    public static final String META_LOGIN_PATH = "loginPath";
    public static final String META_ARRIVAL_PATH = "arrivalPath";

    public static final String META_TIME_ZONE = "timeZone";
    public static final String META_STATUS_CONNECTION_ID = "statusConnectionId";
    public static final String META_STATUS_PATH = "statusPath";
    public static final String DEFAULT_STATUS_PATH = "rpc/fn_status_alerce";

    /** The {@code ALERCE_TMS} connection's basic-auth credential. */
    public static final String PUBLIC_USERNAME = "username";
    public static final String SECRET_PASSWORD = "password";

}
