-- token_hash stores the SHA-256 of the checkout credential.
-- outcome_unknown is set before authorization and cleared when the result is recorded.
CREATE TABLE miot_core.checkout_session (
    id               UUID          PRIMARY KEY,
    token_hash       VARCHAR(64)   NOT NULL,
    organization_id  BIGINT        NOT NULL REFERENCES miot_core.organizations (id) ON DELETE CASCADE,
    product          VARCHAR(32)   NOT NULL,
    offer            VARCHAR(32)   NOT NULL,
    period           VARCHAR(8)    NOT NULL,
    promo_code       VARCHAR(40),
    currency         VARCHAR(3)    NOT NULL,
    list_amount      BIGINT        NOT NULL,
    first_amount     BIGINT        NOT NULL,
    intro_months     INTEGER,
    payer_email      VARCHAR(320)  NOT NULL,
    status           VARCHAR(8)    NOT NULL,
    attempts         INTEGER       NOT NULL DEFAULT 0,
    subscription_id  UUID          NOT NULL,
    outcome_unknown  BOOLEAN       NOT NULL DEFAULT false,
    rejections       INTEGER       NOT NULL DEFAULT 0,
    created_by       VARCHAR(320)  NOT NULL,
    created_at       TIMESTAMPTZ   NOT NULL DEFAULT now(),
    expires_at       TIMESTAMPTZ   NOT NULL,
    paid_at          TIMESTAMPTZ,
    CONSTRAINT ux_checkout_session_token UNIQUE (token_hash),
    CONSTRAINT ux_checkout_session_subscription UNIQUE (subscription_id),
    CONSTRAINT fk_checkout_session_offer FOREIGN KEY (product, offer)
        REFERENCES miot_core.product_offer (product, code),
    CONSTRAINT chk_checkout_session_status CHECK (status IN ('OPEN', 'PAID')),
    CONSTRAINT chk_checkout_session_period CHECK (period IN ('MONTHLY', 'ANNUAL')),
    CONSTRAINT chk_checkout_session_attempts CHECK (attempts >= 0)
);
CREATE UNIQUE INDEX ux_checkout_session_open ON miot_core.checkout_session (organization_id, product)
    WHERE status = 'OPEN';

ALTER TABLE miot_core.billing_notice
    DROP CONSTRAINT chk_billing_notice_kind,
    ADD CONSTRAINT chk_billing_notice_kind CHECK (kind IN ('SUBSCRIPTION', 'CHARGE', 'PAYMENT', 'CHECKOUT'));
