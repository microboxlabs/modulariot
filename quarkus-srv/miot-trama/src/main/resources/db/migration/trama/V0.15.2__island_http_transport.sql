-- OpAMP over plain HTTP: the transport of the island's current connection, the session state the next poll
-- continues from (OpampSession), and a restart the next poll delivers.
ALTER TABLE miot_trama.island
    ADD COLUMN transport             VARCHAR(16),
    ADD COLUMN poll_instance_uid     UUID,
    ADD COLUMN poll_sequence         BIGINT,
    ADD COLUMN poll_capabilities     BIGINT,
    ADD COLUMN poll_status_reported  BOOLEAN,
    ADD COLUMN poll_reported_hash    BYTEA,
    ADD COLUMN poll_sent_hash        BYTEA,
    ADD COLUMN restart_requested_at  TIMESTAMPTZ,
    ADD CONSTRAINT chk_island_transport CHECK (transport IN ('websocket', 'http'));
