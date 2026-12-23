package com.microboxlabs.miot.symptoms.store;

import com.microboxlabs.miot.symptoms.domain.OperatorActivity;
import java.time.OffsetDateTime;
import java.util.List;

/** When each operator last used an organization, and until when their session lasts. */
public interface OperatorStore {

    /**
     * Inserts or updates the operator's row; a null name keeps the stored one. Of several sessions the longest counts.
     * Does nothing in the 10 seconds after a session ends: a request sent before signing out can arrive after it.
     */
    void seen(String tenantCode, String email, String name, OffsetDateTime at, OffsetDateTime sessionEndsAt);

    /** Ends the operator's session in every organization. */
    void signedOut(String email, OffsetDateTime at);

    /**
     * Everyone noted in the organization, by email. Each comes with the treatment they have open and touched since
     * {@code treatingSince}, else the last one they opened and did not cancel.
     */
    List<OperatorActivity> list(String tenantCode, OffsetDateTime treatingSince);
}
