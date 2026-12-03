-- Tenant codes can be longer than an Auth0 client id (32): self-service
-- organizations use org-<uuid> (40). Raising a varchar limit does not rewrite rows.
ALTER TABLE miot_tracking.asset_data ALTER COLUMN client_id TYPE VARCHAR(64);
ALTER TABLE miot_tracking.asset_metric_core ALTER COLUMN shared_client_id TYPE VARCHAR(64);
ALTER TABLE miot_tracking.asset_metric_dtc ALTER COLUMN shared_client_id TYPE VARCHAR(64);
ALTER TABLE miot_tracking.asset_metric_ext ALTER COLUMN shared_client_id TYPE VARCHAR(64);
ALTER TABLE miot_tracking.ingest_ledger_metrics ALTER COLUMN client_id TYPE VARCHAR(64);
