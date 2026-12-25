-- Trama islands: agents that run recipes inside an organization's network and sync with the platform over OpAMP.
-- An island signs in as a service account of its organization (miot_iam.iam_service_account_key).

CREATE SCHEMA IF NOT EXISTS miot_trama;

CREATE TABLE miot_trama.island (
    id                 UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id    BIGINT       NOT NULL REFERENCES miot_core.organizations (id) ON DELETE CASCADE,
    name               VARCHAR(100) NOT NULL,
    placement          VARCHAR(32)  NOT NULL,
    status             VARCHAR(16)  NOT NULL DEFAULT 'PENDING',
    service_account_id UUID         REFERENCES miot_iam.iam_service_account (id) ON DELETE SET NULL,
    encryption_key     BYTEA,
    encryption_key_id  VARCHAR(16),
    enrolled_at        TIMESTAMPTZ,
    agent_version      VARCHAR(100),
    agent_description  JSONB,
    instance_uid       UUID,
    last_seen_at       TIMESTAMPTZ,
    health             JSONB,
    effective_config   JSONB,
    applied_hash       VARCHAR(64),
    apply_status       VARCHAR(16),
    apply_error        TEXT,
    created_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by         VARCHAR(320),
    deleted_at         TIMESTAMPTZ,
    deleted_by         VARCHAR(320),
    CONSTRAINT chk_island_placement CHECK (placement IN ('CUSTOMER_NETWORK', 'MICROBOXLABS_CLOUD')),
    CONSTRAINT chk_island_status CHECK (status IN ('PENDING', 'ENROLLED')),
    CONSTRAINT chk_island_apply_status CHECK (apply_status IN ('APPLIED', 'APPLYING', 'FAILED')),
    CONSTRAINT chk_island_encryption_key CHECK (octet_length(encryption_key) = 32)
);
-- Deleted islands keep their rows; their names can be used again.
CREATE UNIQUE INDEX ux_island_name ON miot_trama.island (organization_id, lower(name)) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX ux_island_service_account ON miot_trama.island (service_account_id);
CREATE INDEX idx_island_organization ON miot_trama.island (organization_id, created_at DESC);

-- Only the SHA-256 of a token is stored.
CREATE TABLE miot_trama.island_enrollment_token (
    id          UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    island_id   UUID         NOT NULL REFERENCES miot_trama.island (id) ON DELETE CASCADE,
    token_hash  VARCHAR(64)  NOT NULL UNIQUE,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by  VARCHAR(320),
    expires_at  TIMESTAMPTZ  NOT NULL,
    used_at     TIMESTAMPTZ,
    revoked_at  TIMESTAMPTZ
);
CREATE INDEX idx_island_enrollment_token_island ON miot_trama.island_enrollment_token (island_id);

-- document is the plan.json body sent to the island, byte for byte.
CREATE TABLE miot_trama.island_plan_version (
    island_id   UUID         NOT NULL REFERENCES miot_trama.island (id) ON DELETE CASCADE,
    number      INTEGER      NOT NULL,
    document    TEXT         NOT NULL,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by  VARCHAR(320),
    PRIMARY KEY (island_id, number),
    CONSTRAINT chk_island_plan_version_number CHECK (number > 0)
);

-- sealed is a libsodium sealed box for the island's X25519 key encryption_key_id, in standard base64.
CREATE TABLE miot_trama.island_connection (
    island_id          UUID         NOT NULL REFERENCES miot_trama.island (id) ON DELETE CASCADE,
    name               VARCHAR(80)  NOT NULL,
    type               VARCHAR(40)  NOT NULL,
    sealed             TEXT         NOT NULL,
    encryption_key_id  VARCHAR(16)  NOT NULL,
    updated_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_by         VARCHAR(320),
    PRIMARY KEY (island_id, name)
);

CREATE TABLE miot_trama.island_board_server (
    island_id          UUID         PRIMARY KEY REFERENCES miot_trama.island (id) ON DELETE CASCADE,
    runner_id          VARCHAR(22)  NOT NULL,
    sealed             TEXT         NOT NULL,
    encryption_key_id  VARCHAR(16)  NOT NULL,
    updated_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_by         VARCHAR(320)
);

-- The island generates id; a report sent twice is stored once.
CREATE TABLE miot_trama.island_run (
    id             UUID          PRIMARY KEY,
    island_id      UUID          NOT NULL REFERENCES miot_trama.island (id) ON DELETE CASCADE,
    recipe         VARCHAR(80)   NOT NULL,
    request_id     UUID,
    scheduled_at   TIMESTAMPTZ,
    started_at     TIMESTAMPTZ   NOT NULL,
    finished_at    TIMESTAMPTZ   NOT NULL,
    status         VARCHAR(8)    NOT NULL,
    seconds        DOUBLE PRECISION NOT NULL,
    rows_read      BIGINT        NOT NULL,
    bytes_read     BIGINT        NOT NULL,
    sources        JSONB         NOT NULL DEFAULT '[]',
    tables         JSONB         NOT NULL DEFAULT '[]',
    findings_open  INTEGER       NOT NULL DEFAULT 0,
    error          JSONB,
    received_at    TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT chk_island_run_status CHECK (status IN ('ok', 'error'))
);
CREATE INDEX idx_island_run_island ON miot_trama.island_run (island_id, started_at DESC, id DESC);
CREATE INDEX idx_island_run_request ON miot_trama.island_run (island_id, request_id) WHERE request_id IS NOT NULL;
