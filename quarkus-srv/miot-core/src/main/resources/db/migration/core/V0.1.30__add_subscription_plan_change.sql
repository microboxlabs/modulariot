-- A downgrade waits for the next charge in scheduled_*. replaced_by names the subscription an upgrade paid for;
-- the replaced row leaves the one-live-subscription index while that payment is authorized.
ALTER TABLE miot_core.product_subscription
    ADD COLUMN scheduled_offer  VARCHAR(32),
    ADD COLUMN scheduled_amount BIGINT,
    ADD COLUMN scheduled_at     TIMESTAMPTZ,
    ADD COLUMN replaced_by      UUID,
    ADD CONSTRAINT fk_product_subscription_scheduled_offer FOREIGN KEY (product, scheduled_offer)
        REFERENCES miot_core.product_offer (product, code);

DROP INDEX miot_core.ux_product_subscription_live;
CREATE UNIQUE INDEX ux_product_subscription_live ON miot_core.product_subscription (organization_id, product)
    WHERE status IN ('PENDING', 'ACTIVE', 'PAST_DUE') AND replaced_by IS NULL;

ALTER TABLE miot_core.checkout_session
    ADD COLUMN replaces_subscription_id UUID,
    ADD COLUMN credit                   BIGINT;

ALTER TABLE miot_core.billing_notice
    DROP CONSTRAINT chk_billing_notice_kind,
    ADD CONSTRAINT chk_billing_notice_kind
        CHECK (kind IN ('SUBSCRIPTION', 'CHARGE', 'PAYMENT', 'CHECKOUT', 'REPLACED'));
