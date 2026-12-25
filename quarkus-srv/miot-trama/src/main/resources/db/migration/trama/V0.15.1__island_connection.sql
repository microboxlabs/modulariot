-- The island's current OpAMP connection: the last one opened with a signing key the island accepts.
ALTER TABLE miot_trama.island ADD COLUMN connection_id UUID;
