-- When each operator last used the control tower, per organization.
CREATE TABLE miot_symptoms.operator_presence (
    tenant_code  VARCHAR(128) NOT NULL,
    email        VARCHAR(255) NOT NULL,
    name         TEXT,
    last_seen_at TIMESTAMPTZ  NOT NULL,
    PRIMARY KEY (tenant_code, email)
);

-- An operator's latest treatments.
CREATE INDEX idx_treatment_operator
    ON miot_symptoms.treatment (tenant_code, opened_by, opened_at DESC);
