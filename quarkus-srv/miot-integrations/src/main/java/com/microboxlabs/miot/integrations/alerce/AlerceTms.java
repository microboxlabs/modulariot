package com.microboxlabs.miot.integrations.alerce;

/**
 * Job type, payload fields and connection keys of the Alerce TMS arrival (4.7) job. The payload contract is documented in {@code docs/alerce-tms-jobs.md}.
 */
public final class AlerceTms {

    private AlerceTms() {
    }

    public static final String JOB_ARRIVAL = "alerce_arrival";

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
