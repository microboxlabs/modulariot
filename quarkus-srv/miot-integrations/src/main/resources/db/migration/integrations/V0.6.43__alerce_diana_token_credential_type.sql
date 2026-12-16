-- ALERCE_DIANA_TOKEN credentials: basic auth plus the Diana Pocket body token.
-- Replaces the credential_type allow-list (never edit an applied migration).
ALTER TABLE miot_integrations.credential_profiles
    DROP CONSTRAINT chk_credential_profiles_credential_type,
    ADD CONSTRAINT chk_credential_profiles_credential_type CHECK (
        credential_type IN (
            'AZURE_ENTRA_CLIENT_CREDENTIALS',
            'OAUTH2_CLIENT_CREDENTIALS',
            'API_KEY',
            'BEARER_TOKEN',
            'BASIC_AUTH',
            'GOOGLE_SERVICE_ACCOUNT',
            'ALERCE_DIANA_TOKEN'
        )
    );
