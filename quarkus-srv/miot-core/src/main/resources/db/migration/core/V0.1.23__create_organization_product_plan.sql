-- A product's tier for a top-level organization. No row means FREE; sub-accounts use their parent's row.
CREATE TABLE miot_core.organization_product_plan (
    organization_id BIGINT       NOT NULL REFERENCES miot_core.organizations (id) ON DELETE CASCADE,
    product         VARCHAR(32)  NOT NULL,
    tier            VARCHAR(16)  NOT NULL,
    source          VARCHAR(16)  NOT NULL,
    valid_until     TIMESTAMPTZ,
    updated_by      VARCHAR(320),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    PRIMARY KEY (organization_id, product),
    CONSTRAINT chk_organization_product_plan_tier CHECK (tier IN ('FREE', 'STANDARD', 'MAX', 'ENTERPRISE')),
    CONSTRAINT chk_organization_product_plan_source CHECK (source IN ('DEFAULT', 'PROMO', 'MANUAL', 'PAYMENT'))
);
