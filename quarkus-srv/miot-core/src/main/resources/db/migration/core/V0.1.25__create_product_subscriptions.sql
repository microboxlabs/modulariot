-- What a product sells: price in CLP (VAT included), limits and features. Platform owners edit it.
-- A null limit is unlimited. A null price is not sold at that period.
CREATE TABLE miot_core.product_offer (
    product        VARCHAR(32)  NOT NULL,
    code           VARCHAR(32)  NOT NULL,
    name           VARCHAR(80)  NOT NULL,
    currency       VARCHAR(3)   NOT NULL DEFAULT 'CLP',
    monthly_price  BIGINT,
    annual_price   BIGINT,
    limits         JSONB        NOT NULL,
    features       JSONB        NOT NULL,
    sort_order     INTEGER      NOT NULL DEFAULT 0,
    visible        BOOLEAN      NOT NULL DEFAULT true,
    purchasable    BOOLEAN      NOT NULL DEFAULT false,
    updated_by     VARCHAR(320),
    updated_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
    PRIMARY KEY (product, code),
    CONSTRAINT chk_product_offer_code CHECK (code ~ '^[A-Z][A-Z0-9_]{0,31}$'),
    CONSTRAINT chk_product_offer_prices CHECK ((monthly_price IS NULL OR monthly_price > 0)
        AND (annual_price IS NULL OR annual_price > 0)),
    CONSTRAINT chk_product_offer_purchasable CHECK (NOT purchasable OR monthly_price IS NOT NULL),
    CONSTRAINT chk_product_offer_json CHECK (jsonb_typeof(limits) = 'object' AND jsonb_typeof(features) = 'object')
);

INSERT INTO miot_core.product_offer
    (product, code, name, monthly_price, annual_price, limits, features, sort_order, visible, purchasable)
VALUES
    ('trama', 'STARTER', 'Starter', 9990, 99900,
     '{"members":1,"sharedBoards":3,"invitedReaders":10,"minRefreshSeconds":60}',
     '{"platformConnection":false,"teams":false,"earlyAccess":false,"saml":false,"emailSupport":false,"prioritySupport":false,"invoice":false}',
     10, true, true),
    ('trama', 'PRO', 'Pro', 19990, 199900,
     '{"members":1,"sharedBoards":20,"invitedReaders":50,"minRefreshSeconds":10}',
     '{"platformConnection":true,"teams":false,"earlyAccess":false,"saml":false,"emailSupport":true,"prioritySupport":false,"invoice":false}',
     20, true, true),
    ('trama', 'TEAM', 'Equipo', 59990, 599900,
     '{"members":5,"sharedBoards":null,"invitedReaders":null,"minRefreshSeconds":10}',
     '{"platformConnection":true,"teams":true,"earlyAccess":true,"saml":false,"emailSupport":true,"prioritySupport":true,"invoice":false}',
     30, true, true),
    ('trama', 'ENTERPRISE', 'Enterprise', NULL, NULL,
     '{"members":null,"sharedBoards":null,"invitedReaders":null,"minRefreshSeconds":null}',
     '{"platformConnection":true,"teams":true,"earlyAccess":true,"saml":true,"emailSupport":true,"prioritySupport":true,"invoice":true}',
     40, true, false);

-- Manual plans name an offer. FREE is gone: an organization without a plan has none.
DELETE FROM miot_core.organization_product_plan WHERE tier = 'FREE';
ALTER TABLE miot_core.organization_product_plan
    DROP CONSTRAINT chk_organization_product_plan_tier,
    DROP CONSTRAINT chk_organization_product_plan_source;
ALTER TABLE miot_core.organization_product_plan RENAME COLUMN tier TO offer;
ALTER TABLE miot_core.organization_product_plan ALTER COLUMN offer TYPE VARCHAR(32);
UPDATE miot_core.organization_product_plan
   SET offer = CASE offer WHEN 'STANDARD' THEN 'PRO' WHEN 'MAX' THEN 'TEAM' ELSE offer END;
UPDATE miot_core.organization_product_plan SET source = 'MANUAL' WHERE source IN ('DEFAULT', 'PAYMENT');
ALTER TABLE miot_core.organization_product_plan
    ADD CONSTRAINT chk_organization_product_plan_source CHECK (source IN ('MANUAL', 'PROMO')),
    ADD CONSTRAINT fk_organization_product_plan_offer FOREIGN KEY (product, offer)
        REFERENCES miot_core.product_offer (product, code);

-- A free trial: once per organization and product.
CREATE TABLE miot_core.product_trial (
    organization_id BIGINT       NOT NULL REFERENCES miot_core.organizations (id) ON DELETE CASCADE,
    product         VARCHAR(32)  NOT NULL,
    offer           VARCHAR(32)  NOT NULL,
    started_at      TIMESTAMPTZ  NOT NULL,
    ends_at         TIMESTAMPTZ  NOT NULL,
    started_by      VARCHAR(320),
    PRIMARY KEY (organization_id, product),
    CONSTRAINT fk_product_trial_offer FOREIGN KEY (product, offer) REFERENCES miot_core.product_offer (product, code)
);

-- A discount code: an introductory price for some months, then the offer's price.
CREATE TABLE miot_core.promo_code (
    id               BIGSERIAL    PRIMARY KEY,
    code             VARCHAR(40)  NOT NULL,
    product          VARCHAR(32)  NOT NULL,
    offers           JSONB        NOT NULL,
    intro_price      BIGINT       NOT NULL,
    intro_months     INTEGER      NOT NULL,
    max_redemptions  INTEGER,
    redemptions      INTEGER      NOT NULL DEFAULT 0,
    valid_from       TIMESTAMPTZ,
    valid_until      TIMESTAMPTZ,
    active           BOOLEAN      NOT NULL DEFAULT true,
    created_by       VARCHAR(320),
    created_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT ux_promo_code_code UNIQUE (code),
    CONSTRAINT chk_promo_code_code CHECK (code ~ '^[A-Z0-9_-]{3,40}$'),
    CONSTRAINT chk_promo_code_offers CHECK (jsonb_typeof(offers) = 'array' AND jsonb_array_length(offers) > 0),
    CONSTRAINT chk_promo_code_intro CHECK (intro_price > 0 AND intro_months BETWEEN 1 AND 24),
    CONSTRAINT chk_promo_code_redemptions CHECK (redemptions >= 0
        AND (max_redemptions IS NULL OR (max_redemptions > 0 AND redemptions <= max_redemptions)))
);

-- A paid subscription to a product. At most one PENDING, ACTIVE or PAST_DUE per organization and product.
CREATE TABLE miot_core.product_subscription (
    id                 UUID          PRIMARY KEY,
    organization_id    BIGINT        NOT NULL REFERENCES miot_core.organizations (id) ON DELETE CASCADE,
    product            VARCHAR(32)   NOT NULL,
    offer              VARCHAR(32)   NOT NULL,
    period             VARCHAR(8)    NOT NULL,
    status             VARCHAR(16)   NOT NULL,
    provider           VARCHAR(32)   NOT NULL,
    external_id        VARCHAR(64),
    provider_status    VARCHAR(32),
    checkout_url       VARCHAR(1024),
    currency           VARCHAR(3)    NOT NULL,
    list_amount        BIGINT        NOT NULL,
    current_amount     BIGINT        NOT NULL,
    payer_email        VARCHAR(320)  NOT NULL,
    paid_until         TIMESTAMPTZ,
    last_charge_at     TIMESTAMPTZ,
    promo_code_id      BIGINT        REFERENCES miot_core.promo_code (id),
    intro_price        BIGINT,
    intro_months       INTEGER,
    intro_charges_left INTEGER       NOT NULL DEFAULT 0,
    intro_until        TIMESTAMPTZ,
    created_by         VARCHAR(320),
    created_at         TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at         TIMESTAMPTZ   NOT NULL DEFAULT now(),
    activated_at       TIMESTAMPTZ,
    canceled_at        TIMESTAMPTZ,
    CONSTRAINT fk_product_subscription_offer FOREIGN KEY (product, offer)
        REFERENCES miot_core.product_offer (product, code),
    CONSTRAINT ux_product_subscription_external UNIQUE (provider, external_id),
    CONSTRAINT chk_product_subscription_status CHECK (status IN ('PENDING', 'ACTIVE', 'PAST_DUE', 'CANCELED')),
    CONSTRAINT chk_product_subscription_period CHECK (period IN ('MONTHLY', 'ANNUAL')),
    CONSTRAINT chk_product_subscription_amounts CHECK (list_amount > 0 AND current_amount > 0
        AND intro_charges_left >= 0)
);
CREATE UNIQUE INDEX ux_product_subscription_live ON miot_core.product_subscription (organization_id, product)
    WHERE status IN ('PENDING', 'ACTIVE', 'PAST_DUE');
CREATE INDEX ix_product_subscription_intro ON miot_core.product_subscription (status)
    WHERE intro_charges_left = 0 AND current_amount <> list_amount;

-- One charge of a subscription, as the provider reported it.
CREATE TABLE miot_core.billing_charge (
    id               BIGSERIAL     PRIMARY KEY,
    subscription_id  UUID          NOT NULL REFERENCES miot_core.product_subscription (id) ON DELETE CASCADE,
    provider         VARCHAR(32)   NOT NULL,
    external_id      VARCHAR(64)   NOT NULL,
    payment_id       VARCHAR(64),
    status           VARCHAR(16)   NOT NULL,
    amount           NUMERIC(14, 2),
    currency         VARCHAR(3),
    charged_at       TIMESTAMPTZ,
    intro            BOOLEAN       NOT NULL DEFAULT false,
    created_at       TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT ux_billing_charge_external UNIQUE (provider, external_id),
    CONSTRAINT chk_billing_charge_status CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'MISMATCHED'))
);
CREATE INDEX ix_billing_charge_subscription ON miot_core.billing_charge (subscription_id);

-- Provider notices to process: only the resource named. A repeated notice sets the row PENDING again
-- and increments generation.
CREATE TABLE miot_core.billing_notice (
    id               BIGSERIAL     PRIMARY KEY,
    provider         VARCHAR(32)   NOT NULL,
    kind             VARCHAR(16)   NOT NULL,
    resource_id      VARCHAR(64)   NOT NULL,
    status           VARCHAR(16)   NOT NULL DEFAULT 'PENDING',
    attempts         INTEGER       NOT NULL DEFAULT 0,
    last_error       VARCHAR(500),
    received_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
    next_attempt_at  TIMESTAMPTZ   NOT NULL DEFAULT now(),
    processed_at     TIMESTAMPTZ,
    generation       INTEGER       NOT NULL DEFAULT 0,
    CONSTRAINT ux_billing_notice_resource UNIQUE (provider, kind, resource_id),
    CONSTRAINT chk_billing_notice_kind CHECK (kind IN ('SUBSCRIPTION', 'CHARGE', 'PAYMENT')),
    CONSTRAINT chk_billing_notice_status CHECK (status IN ('PENDING', 'DONE', 'FAILED'))
);
CREATE INDEX ix_billing_notice_pending ON miot_core.billing_notice (next_attempt_at) WHERE status = 'PENDING';
