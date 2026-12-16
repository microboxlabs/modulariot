-- ALERCE_DIANA connections (Diana Pocket) and their ALERCE_DIANA_TOKEN credentials.
-- Replaces the provider_type and credential_type allow-lists (never edit an applied migration).
ALTER TABLE miot_integrations.integration_connections
    DROP CONSTRAINT chk_integration_connections_provider_type;

ALTER TABLE miot_integrations.integration_connections
    ADD CONSTRAINT chk_integration_connections_provider_type CHECK (
        provider_type IN (
            'POSTGREST',
            'ALERCE_TMS',
            'ALERCE_DIANA',
            'N8N',
            'AUTH0',
            'ECM',
            'CUSTOM_HTTP',
            'WHATSAPP',
            'GPS_WEBHOOK',
            'RESEND',
            'CAR_IMAGES',
            'GEOCODING',
            'TELNYX',
            'TEAMS_PHONE'
        )
    );

ALTER TABLE miot_integrations.integration_templates
    DROP CONSTRAINT chk_integration_templates_provider_type;

ALTER TABLE miot_integrations.integration_templates
    ADD CONSTRAINT chk_integration_templates_provider_type CHECK (
        provider_type IN (
            'POSTGREST',
            'ALERCE_TMS',
            'ALERCE_DIANA',
            'N8N',
            'AUTH0',
            'ECM',
            'CUSTOM_HTTP',
            'WHATSAPP',
            'GPS_WEBHOOK',
            'RESEND',
            'CAR_IMAGES',
            'GEOCODING',
            'TELNYX',
            'TEAMS_PHONE'
        )
    );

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
