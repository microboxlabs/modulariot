-- Products, prices, coupons and promotion codes. Additive: promo_code and the price columns of product_offer stay
-- for the application version before this one; this version no longer reads them.

CREATE TABLE miot_core.product (
    code        VARCHAR(32)   PRIMARY KEY,
    name        VARCHAR(80)   NOT NULL,
    description VARCHAR(500),
    status      VARCHAR(16)   NOT NULL DEFAULT 'ACTIVE',
    created_by  VARCHAR(320),
    created_at  TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_by  VARCHAR(320),
    updated_at  TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT chk_product_code CHECK (code ~ '^[a-z][a-z0-9-]{1,31}$'),
    CONSTRAINT chk_product_status CHECK (status IN ('ACTIVE', 'ARCHIVED'))
);

INSERT INTO miot_core.product (code, name) VALUES ('trama', 'Trama');
INSERT INTO miot_core.product (code, name)
SELECT DISTINCT product, product FROM miot_core.product_offer ON CONFLICT (code) DO NOTHING;

ALTER TABLE miot_core.product_offer
    ADD CONSTRAINT fk_product_offer_product FOREIGN KEY (product) REFERENCES miot_core.product (code);

-- An offer's price in one currency and period. At most one active price per offer, currency and period.
CREATE TABLE miot_core.product_price (
    id          BIGSERIAL     PRIMARY KEY,
    product     VARCHAR(32)   NOT NULL,
    offer       VARCHAR(32)   NOT NULL,
    currency    VARCHAR(3)    NOT NULL,
    period      VARCHAR(8)    NOT NULL,
    amount      BIGINT        NOT NULL,
    providers   JSONB         NOT NULL DEFAULT '["MERCADOPAGO"]',
    active      BOOLEAN       NOT NULL DEFAULT true,
    created_by  VARCHAR(320),
    created_at  TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_by  VARCHAR(320),
    updated_at  TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT fk_product_price_offer FOREIGN KEY (product, offer) REFERENCES miot_core.product_offer (product, code),
    CONSTRAINT chk_product_price_currency CHECK (currency ~ '^[A-Z]{3}$'),
    CONSTRAINT chk_product_price_period CHECK (period IN ('MONTHLY', 'ANNUAL')),
    CONSTRAINT chk_product_price_amount CHECK (amount > 0),
    CONSTRAINT chk_product_price_providers CHECK (jsonb_typeof(providers) = 'array')
);
CREATE UNIQUE INDEX ux_product_price_active ON miot_core.product_price (product, offer, currency, period)
    WHERE active;

INSERT INTO miot_core.product_price (product, offer, currency, period, amount, created_by, created_at)
SELECT product, code, currency, 'MONTHLY', monthly_price, updated_by, updated_at
  FROM miot_core.product_offer WHERE monthly_price IS NOT NULL;
INSERT INTO miot_core.product_price (product, offer, currency, period, amount, created_by, created_at)
SELECT product, code, currency, 'ANNUAL', annual_price, updated_by, updated_at
  FROM miot_core.product_offer WHERE annual_price IS NOT NULL;

-- A discount rule. value: INTRO_PRICE the amount charged, PERCENT_OFF the percent taken off, AMOUNT_OFF the
-- amount taken off, COURTESY none. months: charges discounted, or months of plan a COURTESY coupon grants.
CREATE TABLE miot_core.coupon (
    id               BIGSERIAL     PRIMARY KEY,
    product          VARCHAR(32)   NOT NULL REFERENCES miot_core.product (code),
    name             VARCHAR(80)   NOT NULL,
    type             VARCHAR(16)   NOT NULL,
    value            BIGINT,
    currency         VARCHAR(3),
    months           INTEGER       NOT NULL,
    offers           JSONB         NOT NULL,
    valid_from       TIMESTAMPTZ,
    valid_until      TIMESTAMPTZ,
    max_redemptions  INTEGER,
    redemptions      INTEGER       NOT NULL DEFAULT 0,
    active           BOOLEAN       NOT NULL DEFAULT true,
    created_by       VARCHAR(320),
    created_at       TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_by       VARCHAR(320),
    updated_at       TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT chk_coupon_type CHECK (type IN ('INTRO_PRICE', 'PERCENT_OFF', 'AMOUNT_OFF', 'COURTESY')),
    CONSTRAINT chk_coupon_value CHECK (COALESCE(CASE type
        WHEN 'COURTESY' THEN value IS NULL
        WHEN 'PERCENT_OFF' THEN value BETWEEN 1 AND 99
        ELSE value > 0 AND currency IS NOT NULL END, false)),
    CONSTRAINT chk_coupon_months CHECK (months BETWEEN 1 AND 36),
    CONSTRAINT chk_coupon_offers CHECK (jsonb_typeof(offers) = 'array' AND jsonb_array_length(offers) > 0),
    CONSTRAINT chk_coupon_redemptions CHECK (redemptions >= 0
        AND (max_redemptions IS NULL OR (max_redemptions > 0 AND redemptions <= max_redemptions)))
);

-- A code a customer types. It may be limited to one organization or one e-mail.
CREATE TABLE miot_core.promotion_code (
    id               BIGSERIAL     PRIMARY KEY,
    coupon_id        BIGINT        NOT NULL REFERENCES miot_core.coupon (id),
    code             VARCHAR(40)   NOT NULL,
    max_redemptions  INTEGER,
    redemptions      INTEGER       NOT NULL DEFAULT 0,
    organization_id  BIGINT        REFERENCES miot_core.organizations (id) ON DELETE CASCADE,
    email            VARCHAR(320),
    expires_at       TIMESTAMPTZ,
    active           BOOLEAN       NOT NULL DEFAULT true,
    created_by       VARCHAR(320),
    created_at       TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_by       VARCHAR(320),
    updated_at       TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT ux_promotion_code_code UNIQUE (code),
    CONSTRAINT chk_promotion_code_code CHECK (code ~ '^[A-Z0-9_-]{3,40}$'),
    CONSTRAINT chk_promotion_code_restriction CHECK (organization_id IS NULL OR email IS NULL),
    CONSTRAINT chk_promotion_code_redemptions CHECK (redemptions >= 0
        AND (max_redemptions IS NULL OR (max_redemptions > 0 AND redemptions <= max_redemptions)))
);
CREATE INDEX ix_promotion_code_coupon ON miot_core.promotion_code (coupon_id);

ALTER TABLE miot_core.product_subscription
    ADD COLUMN promotion_code_id BIGINT REFERENCES miot_core.promotion_code (id),
    ADD COLUMN canceled_by VARCHAR(320),
    ADD COLUMN cancel_reason VARCHAR(500);

-- One organization used a code: a checkout (subscription_id) or a COURTESY plan (offer, plan_valid_until).
-- One per organization and coupon.
CREATE TABLE miot_core.promotion_redemption (
    id                 BIGSERIAL     PRIMARY KEY,
    promotion_code_id  BIGINT        NOT NULL REFERENCES miot_core.promotion_code (id),
    coupon_id          BIGINT        NOT NULL REFERENCES miot_core.coupon (id),
    organization_id    BIGINT        NOT NULL REFERENCES miot_core.organizations (id) ON DELETE CASCADE,
    subscription_id    UUID          REFERENCES miot_core.product_subscription (id) ON DELETE SET NULL,
    offer              VARCHAR(32),
    plan_valid_until   TIMESTAMPTZ,
    redeemed_by        VARCHAR(320),
    redeemed_at        TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT ux_promotion_redemption_coupon UNIQUE (organization_id, coupon_id)
);
CREATE INDEX ix_promotion_redemption_code ON miot_core.promotion_redemption (promotion_code_id);
CREATE INDEX ix_promotion_redemption_subscription ON miot_core.promotion_redemption (subscription_id);

-- Each promo_code becomes a coupon and a promotion code with the same id, so subscriptions keep their code.
INSERT INTO miot_core.coupon (id, product, name, type, value, currency, months, offers, valid_from, valid_until,
                              max_redemptions, redemptions, active, created_by, created_at, updated_at)
SELECT p.id, p.product, p.code, 'INTRO_PRICE', p.intro_price, 'CLP', p.intro_months, p.offers, p.valid_from,
       p.valid_until, p.max_redemptions, p.redemptions, p.active, p.created_by, p.created_at, p.created_at
  FROM miot_core.promo_code p;
INSERT INTO miot_core.promotion_code (id, coupon_id, code, max_redemptions, redemptions, active, created_by,
                                      created_at, updated_at)
SELECT p.id, p.id, p.code, p.max_redemptions, p.redemptions, p.active, p.created_by, p.created_at, p.created_at
  FROM miot_core.promo_code p;
SELECT setval(pg_get_serial_sequence('miot_core.coupon', 'id'),
              GREATEST((SELECT max(id) FROM miot_core.coupon), 1), (SELECT count(*) > 0 FROM miot_core.coupon));
SELECT setval(pg_get_serial_sequence('miot_core.promotion_code', 'id'),
              GREATEST((SELECT max(id) FROM miot_core.promotion_code), 1),
              (SELECT count(*) > 0 FROM miot_core.promotion_code));

UPDATE miot_core.product_subscription SET promotion_code_id = promo_code_id WHERE promo_code_id IS NOT NULL;

-- A subscription holds a redemption once paid, or while its checkout is open.
INSERT INTO miot_core.promotion_redemption (promotion_code_id, coupon_id, organization_id, subscription_id, offer,
                                            redeemed_by, redeemed_at)
SELECT DISTINCT ON (s.organization_id, s.promo_code_id)
       s.promo_code_id, s.promo_code_id, s.organization_id, s.id, s.offer, s.created_by, s.created_at
  FROM miot_core.product_subscription s
 WHERE s.promo_code_id IS NOT NULL AND (s.activated_at IS NOT NULL OR s.status <> 'CANCELED')
 ORDER BY s.organization_id, s.promo_code_id, s.created_at DESC;
