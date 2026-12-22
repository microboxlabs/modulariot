package com.microboxlabs.miot.symptoms.domain;

/** What an operator is doing in the control tower now. */
public enum OperatorState {
    FREE,
    TREATING,
    /** Connected, but the last treatment ended a while ago. */
    INACTIVE,
    OFFLINE
}
