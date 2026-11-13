-- V0__baseline.sql
-- Baseline schema: CoreBank application metadata table

CREATE TABLE IF NOT EXISTS app_info (
    id VARCHAR(64) PRIMARY KEY,
    app_name VARCHAR(64) NOT NULL,
    version VARCHAR(32) NOT NULL,
    environment VARCHAR(32) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO app_info (id, app_name, version, environment)
VALUES ('corebank-root', 'CoreBank Modular Monolith', '0.0.1-SNAPSHOT', 'dev')
ON CONFLICT (id) DO NOTHING;

