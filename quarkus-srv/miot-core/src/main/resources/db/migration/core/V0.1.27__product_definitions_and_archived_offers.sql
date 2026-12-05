-- The limit and feature keys a product's offers hold, in display order: [{key, name, unit}] and [{key, name}].
ALTER TABLE miot_core.product
    ADD COLUMN limit_definitions   JSONB NOT NULL DEFAULT '[]',
    ADD COLUMN feature_definitions JSONB NOT NULL DEFAULT '[]',
    ADD CONSTRAINT chk_product_definitions CHECK (jsonb_typeof(limit_definitions) = 'array'
        AND jsonb_typeof(feature_definitions) = 'array');

-- An archived offer is not shown, sold or chosen again; organizations that have it keep it.
ALTER TABLE miot_core.product_offer ADD COLUMN archived BOOLEAN NOT NULL DEFAULT false;

-- Until now every product's offers used these keys.
UPDATE miot_core.product SET
    limit_definitions = '[{"key":"members","name":"Miembros","unit":null},
                          {"key":"sharedBoards","name":"Tableros compartidos","unit":null},
                          {"key":"invitedReaders","name":"Lectores invitados","unit":null},
                          {"key":"minRefreshSeconds","name":"Refresco mínimo","unit":"s"}]',
    feature_definitions = '[{"key":"platformConnection","name":"Conexión a la plataforma"},
                            {"key":"teams","name":"Equipos"},
                            {"key":"earlyAccess","name":"Acceso anticipado"},
                            {"key":"saml","name":"SAML"},
                            {"key":"emailSupport","name":"Soporte por correo"},
                            {"key":"prioritySupport","name":"Soporte prioritario"},
                            {"key":"invoice","name":"Factura"}]';
