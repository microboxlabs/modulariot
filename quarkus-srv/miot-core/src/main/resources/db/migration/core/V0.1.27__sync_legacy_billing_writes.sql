-- Writes of the application version before V0.1.26, which keeps running during a rolling update.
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
         WHERE id = NEW.id AND code = NEW.code;
        RETURN NEW;
    END IF;
    IF delta = 0 THEN
        RETURN NEW;
    END IF;
    SELECT * INTO pcode FROM miot_core.promotion_code WHERE id = NEW.id AND code = NEW.code FOR UPDATE;
    IF NOT FOUND THEN
        RETURN NEW;
    END IF;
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
