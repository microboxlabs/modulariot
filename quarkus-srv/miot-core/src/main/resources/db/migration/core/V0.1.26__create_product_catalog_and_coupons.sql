-- Products, prices, coupons and promotion codes. Additive: promo_code and the price columns of product_offer stay
-- for the application version before this one; this version no longer reads them.

-- The previous version writes these tables during a rolling update. Its writes wait until the copies and the triggers
-- below commit together. Locked in the order a previous-version checkout takes them, to avoid a deadlock.
LOCK TABLE miot_core.product_offer IN EXCLUSIVE MODE;
LOCK TABLE miot_core.product_subscription IN ACCESS EXCLUSIVE MODE;
LOCK TABLE miot_core.promo_code IN EXCLUSIVE MODE;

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
    legacy_code_id   BIGINT        UNIQUE REFERENCES miot_core.promo_code (id),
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
INSERT INTO miot_core.promotion_code (id, coupon_id, legacy_code_id, code, max_redemptions, redemptions, active, created_by,
                                      created_at, updated_at)
SELECT p.id, p.id, p.id, p.code, p.max_redemptions, p.redemptions, p.active, p.created_by, p.created_at, p.created_at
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

-- Writes of the application version before V0.1.26, which keeps running during a rolling update.
CREATE FUNCTION miot_core.promo_code_to_coupon() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    new_coupon_id BIGINT;
BEGIN
    INSERT INTO miot_core.coupon (product, name, type, value, currency, months, offers, valid_from, valid_until,
                                  max_redemptions, redemptions, active, created_by, created_at, updated_at)
    VALUES (NEW.product, NEW.code, 'INTRO_PRICE', NEW.intro_price, 'CLP', NEW.intro_months, NEW.offers, NEW.valid_from,
            NEW.valid_until, NEW.max_redemptions, NEW.redemptions, NEW.active, NEW.created_by, NEW.created_at,
            NEW.created_at)
    RETURNING id INTO new_coupon_id;
    INSERT INTO miot_core.promotion_code (coupon_id, legacy_code_id, code, max_redemptions, redemptions, active,
                                          created_by, created_at, updated_at)
    VALUES (new_coupon_id, NEW.id, NEW.code, NEW.max_redemptions, NEW.redemptions, NEW.active, NEW.created_by,
            NEW.created_at, NEW.created_at);
    RETURN NULL;
END
$$;

CREATE TRIGGER trg_promo_code_to_coupon AFTER INSERT ON miot_core.promo_code
    FOR EACH ROW EXECUTE FUNCTION miot_core.promo_code_to_coupon();

-- A redemption taken or given back on promo_code is taken or given back on its promotion code and coupon. When
-- either has none left, is inactive or out of its window, the promo_code update is skipped (0 rows). Deactivating
-- a promo_code deactivates its promotion code; that update writes the loaded redemptions, which may be stale.
CREATE FUNCTION miot_core.promo_code_redemptions_to_coupon() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    delta INTEGER := NEW.redemptions - OLD.redemptions;
    pcode miot_core.promotion_code%ROWTYPE;
    cpn   miot_core.coupon%ROWTYPE;
BEGIN
    IF NEW.active IS DISTINCT FROM OLD.active THEN
        NEW.redemptions := OLD.redemptions;
        UPDATE miot_core.promotion_code SET active = NEW.active, updated_at = now()
         WHERE legacy_code_id = NEW.id;
        RETURN NEW;
    END IF;
    IF delta = 0 THEN
        RETURN NEW;
    END IF;
    SELECT * INTO STRICT pcode FROM miot_core.promotion_code WHERE legacy_code_id = NEW.id FOR UPDATE;
    SELECT * INTO cpn FROM miot_core.coupon WHERE id = pcode.coupon_id FOR UPDATE;
    IF pcode.redemptions + delta < 0 OR cpn.redemptions + delta < 0 THEN
        RETURN NULL;
    END IF;
    IF delta > 0 AND NOT (pcode.active AND cpn.active
            AND (pcode.expires_at IS NULL OR pcode.expires_at > now())
            AND (cpn.valid_from IS NULL OR cpn.valid_from <= now())
            AND (cpn.valid_until IS NULL OR cpn.valid_until > now())
            AND (pcode.max_redemptions IS NULL OR pcode.redemptions + delta <= pcode.max_redemptions)
            AND (cpn.max_redemptions IS NULL OR cpn.redemptions + delta <= cpn.max_redemptions)) THEN
        RETURN NULL;
    END IF;
    UPDATE miot_core.promotion_code SET redemptions = redemptions + delta WHERE id = pcode.id;
    UPDATE miot_core.coupon SET redemptions = redemptions + delta WHERE id = cpn.id;
    RETURN NEW;
END
$$;

CREATE TRIGGER trg_promo_code_redemptions BEFORE UPDATE OF redemptions, active ON miot_core.promo_code
    FOR EACH ROW EXECUTE FUNCTION miot_core.promo_code_redemptions_to_coupon();

-- The offer's price columns become its active MONTHLY and ANNUAL prices in its currency. A null column deactivates
-- that price. The current version writes both and finds them equal.
CREATE FUNCTION miot_core.product_offer_prices_to_price() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    want RECORD;
BEGIN
    FOR want IN SELECT * FROM (VALUES ('MONTHLY', NEW.monthly_price), ('ANNUAL', NEW.annual_price)) v(period, amount)
    LOOP
        UPDATE miot_core.product_price SET active = false, updated_by = NEW.updated_by, updated_at = now()
         WHERE product = NEW.product AND offer = NEW.code AND currency = NEW.currency AND period = want.period
           AND active AND amount IS DISTINCT FROM want.amount;
        IF want.amount IS NOT NULL AND NOT EXISTS (SELECT 1 FROM miot_core.product_price
                WHERE product = NEW.product AND offer = NEW.code AND currency = NEW.currency
                  AND period = want.period AND active) THEN
            INSERT INTO miot_core.product_price (product, offer, currency, period, amount, created_by, updated_by)
            VALUES (NEW.product, NEW.code, NEW.currency, want.period, want.amount, NEW.updated_by, NEW.updated_by)
            ON CONFLICT (product, offer, currency, period) WHERE active DO NOTHING;
        END IF;
    END LOOP;
    RETURN NULL;
END
$$;

CREATE TRIGGER trg_product_offer_prices AFTER INSERT OR UPDATE OF monthly_price, annual_price
    ON miot_core.product_offer FOR EACH ROW EXECUTE FUNCTION miot_core.product_offer_prices_to_price();

-- The previous version checks paid subscriptions by promo_code_id and releases unpaid ones by that same id.
CREATE FUNCTION miot_core.product_subscription_link_promo_code() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.promo_code_id IS NOT NULL AND NEW.promotion_code_id IS NULL THEN
        NEW.promotion_code_id := (SELECT id FROM miot_core.promotion_code WHERE legacy_code_id = NEW.promo_code_id);
    ELSIF TG_OP = 'UPDATE' AND NEW.promo_code_id IS NULL AND NEW.promotion_code_id IS NOT NULL
            AND OLD.activated_at IS NULL AND NEW.activated_at IS NOT NULL THEN
        NEW.promo_code_id := (SELECT original.legacy_code_id FROM miot_core.promotion_code redeemed
                                JOIN miot_core.promotion_code original ON original.coupon_id = redeemed.coupon_id
                               WHERE redeemed.id = NEW.promotion_code_id AND original.legacy_code_id IS NOT NULL);
    END IF;
    RETURN NEW;
END
$$;

CREATE TRIGGER trg_product_subscription_link_promo_code BEFORE INSERT OR UPDATE OF promo_code_id, activated_at
    ON miot_core.product_subscription FOR EACH ROW EXECUTE FUNCTION miot_core.product_subscription_link_promo_code();

-- A redemption held by a checkout is recorded when the previous version creates it, and deleted when either version
-- cancels it unpaid. The previous version gives back the counters through promo_code only for its own checkouts.
CREATE FUNCTION miot_core.product_subscription_redemption() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    gone miot_core.promotion_redemption%ROWTYPE;
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.promo_code_id IS NOT NULL AND NEW.promotion_code_id IS NOT NULL THEN
            INSERT INTO miot_core.promotion_redemption (promotion_code_id, coupon_id, organization_id, subscription_id,
                                                        offer, redeemed_by, redeemed_at)
            SELECT p.id, p.coupon_id, NEW.organization_id, NEW.id, NEW.offer, NEW.created_by, NEW.created_at
              FROM miot_core.promotion_code p WHERE p.id = NEW.promotion_code_id
            ON CONFLICT (organization_id, coupon_id) DO NOTHING;
        END IF;
        RETURN NULL;
    END IF;
    IF OLD.status = 'PENDING' AND NEW.status = 'CANCELED' AND NEW.activated_at IS NULL THEN
        DELETE FROM miot_core.promotion_redemption WHERE subscription_id = NEW.id RETURNING * INTO gone;
        IF FOUND AND NEW.promo_code_id IS NULL THEN
            UPDATE miot_core.promotion_code SET redemptions = redemptions - 1
             WHERE id = gone.promotion_code_id AND redemptions > 0;
            UPDATE miot_core.coupon SET redemptions = redemptions - 1 WHERE id = gone.coupon_id AND redemptions > 0;
        END IF;
    END IF;
    RETURN NULL;
END
$$;

CREATE TRIGGER trg_product_subscription_redemption AFTER INSERT OR UPDATE OF status
    ON miot_core.product_subscription FOR EACH ROW EXECUTE FUNCTION miot_core.product_subscription_redemption();
