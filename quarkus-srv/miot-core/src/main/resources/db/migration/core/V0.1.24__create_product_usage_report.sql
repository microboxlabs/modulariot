-- Usage counters a product reports for an organization. counters holds only
-- integer values under known keys. One row per product, user, installation and
-- UTC day of receipt (report_day): a later report that day replaces it.
CREATE TABLE miot_core.product_usage_report (
    id              BIGSERIAL    PRIMARY KEY,
    organization_id BIGINT       NOT NULL REFERENCES miot_core.organizations (id) ON DELETE CASCADE,
    user_id         UUID         NOT NULL REFERENCES miot_iam.iam_user (id) ON DELETE CASCADE,
    product         VARCHAR(32)  NOT NULL,
    installation    VARCHAR(64)  NOT NULL,
    app_version     VARCHAR(32)  NOT NULL,
    platform        VARCHAR(32)  NOT NULL,
    reported_at     TIMESTAMPTZ  NOT NULL,
    report_day      DATE         NOT NULL,
    counters        JSONB        NOT NULL,
    received_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT ux_product_usage_report_day UNIQUE (product, user_id, installation, report_day),
    CONSTRAINT chk_product_usage_report_counters CHECK (jsonb_typeof(counters) = 'object')
);
CREATE INDEX ix_product_usage_report_product_day ON miot_core.product_usage_report (product, report_day);
