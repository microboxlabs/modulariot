package com.microboxlabs.miot.symptoms.store;

import com.microboxlabs.miot.symptoms.domain.OperatorActivity;
import java.time.OffsetDateTime;
import java.util.List;

/** When each operator last used the control tower, per organization. */
public interface OperatorStore {

    /** Inserts or updates the operator's row; a null name keeps the stored one. */
    void seen(String tenantCode, String email, String name, OffsetDateTime at);

    /**
     * The organization's operators seen since {@code seenSince}, by email. Each comes with the treatment they have
     * open and touched since {@code treatingSince}, else the last one they opened and did not cancel.
     */
    List<OperatorActivity> list(String tenantCode, OffsetDateTime seenSince, OffsetDateTime treatingSince);
}
