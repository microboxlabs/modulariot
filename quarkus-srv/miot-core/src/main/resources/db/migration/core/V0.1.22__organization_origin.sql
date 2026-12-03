-- How a top-level organization was created: PLATFORM (by a platform owner) or
-- SELF_SERVICE (by the person in created_by_user_id, through /api/v1/me/organizations).
ALTER TABLE miot_core.organizations
    ADD COLUMN origin VARCHAR(16) NOT NULL DEFAULT 'PLATFORM',
    ADD COLUMN created_by_user_id UUID REFERENCES miot_iam.iam_user (id) ON DELETE SET NULL,
    ADD CONSTRAINT chk_organizations_origin CHECK (origin IN ('PLATFORM', 'SELF_SERVICE'));

-- One active self-service organization per person.
CREATE UNIQUE INDEX ux_organizations_self_service_creator
    ON miot_core.organizations (created_by_user_id)
    WHERE origin = 'SELF_SERVICE' AND active;
