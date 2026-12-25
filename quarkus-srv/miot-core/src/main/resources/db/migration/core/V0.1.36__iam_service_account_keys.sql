-- Ed25519 public keys of service accounts. The account signs short-lived EdDSA JWTs with the private key
-- (kid = id); only the raw 32-byte public key is stored.
CREATE TABLE miot_iam.iam_service_account_key (
    id                 UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    service_account_id UUID        NOT NULL REFERENCES miot_iam.iam_service_account (id) ON DELETE CASCADE,
    algorithm          TEXT        NOT NULL DEFAULT 'Ed25519',
    public_key         BYTEA       NOT NULL,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_used_at       TIMESTAMPTZ,
    revoked_at         TIMESTAMPTZ,
    CONSTRAINT chk_iam_service_account_key_algorithm CHECK (algorithm = 'Ed25519'),
    CONSTRAINT chk_iam_service_account_key_length CHECK (octet_length(public_key) = 32)
);
CREATE INDEX idx_iam_service_account_key_account ON miot_iam.iam_service_account_key (service_account_id);
