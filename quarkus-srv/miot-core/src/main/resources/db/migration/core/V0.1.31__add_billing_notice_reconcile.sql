ALTER TABLE miot_core.billing_notice
    DROP CONSTRAINT chk_billing_notice_kind,
    ADD CONSTRAINT chk_billing_notice_kind
        CHECK (kind IN ('SUBSCRIPTION', 'CHARGE', 'PAYMENT', 'CHECKOUT', 'REPLACED', 'RECONCILE'));
