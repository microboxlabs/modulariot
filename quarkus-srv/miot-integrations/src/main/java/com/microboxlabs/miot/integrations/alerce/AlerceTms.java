package com.microboxlabs.miot.integrations.alerce;

/**
 * Job types, payload fields and connection keys of the Alerce TMS arrival (4.7) and the Diana Pocket delivery
 * (5.11 enviaOrden) jobs. The payload contract is documented in {@code docs/alerce-tms-jobs.md}.
 */
public final class AlerceTms {

    private AlerceTms() {
    }

    public static final String JOB_ARRIVAL = "alerce_arrival";
    public static final String JOB_DELIVERY = "alerce_delivery";

    public static final String PAYLOAD_SERVICE_CODE = "serviceCode";
    public static final String PAYLOAD_DELEGATE_CODE = "delegateCode";
    public static final String PAYLOAD_ARRIVAL_AT = "arrivalAt";
    public static final String PAYLOAD_COMMENT = "comment";
    public static final String PAYLOAD_TRUCK_LICENSE_PLATE = "truckLicensePlate";
    public static final String PAYLOAD_DELIVERED_AT = "deliveredAt";
    public static final String PAYLOAD_EXPEDITIONS = "expeditions";
    public static final String EXPEDITION_CODE = "code";
    public static final String EXPEDITION_NUMBER = "number";

    /** {@code ALERCE_TMS} connection metadata. {@link #META_ARRIVAL_PATH} marks the connection the arrival uses. */
    public static final String META_TMS_ORGANIZATION = "tmsOrganization";
    public static final String META_LOGIN_PATH = "loginPath";
    public static final String META_ARRIVAL_PATH = "arrivalPath";

    /** {@code ALERCE_DIANA} connection metadata. {@link #META_ORDER_PATH} marks the connection the delivery uses. */
    public static final String META_ORDER_PATH = "orderPath";
    public static final String META_DELEGATION = "delegation";
    public static final String META_SIGNER_NAME = "signerName";
    public static final String META_SIGNER_DOCUMENT = "signerDocument";

    /** Metadata of both connections. */
    public static final String META_TIME_ZONE = "timeZone";
    public static final String META_STATUS_CONNECTION_ID = "statusConnectionId";
    public static final String META_STATUS_PATH = "statusPath";
    public static final String DEFAULT_STATUS_PATH = "rpc/fn_status_alerce";

    /** The {@code ALERCE_TMS} connection's basic-auth credential. */
    public static final String PUBLIC_USERNAME = "username";
    public static final String SECRET_PASSWORD = "password";

    /** The Diana service named in the {@code enviaOrden} token. */
    public static final String DIANA_SEND_ORDER = "enviaOrden";
}
