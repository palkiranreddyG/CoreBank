-- V1__core_schema.sql
-- Core schema: identity, customers, accounts, refresh tokens, audit log
-- Runs as corebank_owner. PostgreSQL 18 compatible. Never edit this file once applied.

-- =============================================================================
-- ROLES (application roles/authority table, not PostgreSQL roles)
-- =============================================================================
CREATE TABLE roles (
    id   SMALLINT     PRIMARY KEY,
    name VARCHAR(20)  NOT NULL UNIQUE
);

INSERT INTO roles (id, name) VALUES
    (1, 'CUSTOMER'),
    (2, 'ADMIN');

-- =============================================================================
-- USERS
-- =============================================================================
CREATE TABLE users (
    id                  BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    email               VARCHAR(254)  NOT NULL,
    password_hash       VARCHAR(100)  NOT NULL,
    status              VARCHAR(20)   NOT NULL DEFAULT 'ACTIVE'
                            CHECK (status IN ('ACTIVE', 'LOCKED', 'DISABLED')),
    failed_login_count  INT           NOT NULL DEFAULT 0
                            CHECK (failed_login_count >= 0),
    locked_until        TIMESTAMPTZ,
    created_at          TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT chk_users_email_lowercase CHECK (email = lower(email))
);

-- Case-insensitive unique email (enforces uniqueness across case variants)
CREATE UNIQUE INDEX uix_users_email_lower ON users (lower(email));

-- =============================================================================
-- USER_ROLES
-- =============================================================================
CREATE TABLE user_roles (
    user_id BIGINT NOT NULL REFERENCES users (id),
    role_id SMALLINT NOT NULL REFERENCES roles (id),
    PRIMARY KEY (user_id, role_id)
);

-- =============================================================================
-- CUSTOMERS
-- Note: onboarding is simulated, not real KYC.
-- =============================================================================
CREATE TABLE customers (
    id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id       BIGINT       NOT NULL UNIQUE REFERENCES users (id),
    full_name     VARCHAR(120) NOT NULL,
    phone         VARCHAR(20)  NOT NULL,
    date_of_birth DATE         NOT NULL,
    address       VARCHAR(300),
    status        VARCHAR(20)  NOT NULL DEFAULT 'ACTIVE'
                      CHECK (status IN ('ACTIVE', 'SUSPENDED', 'CLOSED')),
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT chk_customers_dob CHECK (date_of_birth <= CURRENT_DATE),
    CONSTRAINT uq_customers_phone UNIQUE (phone)
);

-- =============================================================================
-- ACCOUNT NUMBER SEQUENCE (customer range starts at 100000000001)
-- =============================================================================
CREATE SEQUENCE account_number_seq
    START WITH 100000000001
    INCREMENT BY 1;

-- =============================================================================
-- ACCOUNTS
-- =============================================================================
CREATE TABLE accounts (
    id                  BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    account_number      VARCHAR(12)       NOT NULL UNIQUE
                            CHECK (account_number ~ '^[0-9]{12}$'),
    customer_id         BIGINT            REFERENCES customers (id),
    kind                VARCHAR(10)       NOT NULL
                            CHECK (kind IN ('CUSTOMER', 'SYSTEM')),
    type                VARCHAR(20)       NOT NULL
                            CHECK (type IN ('SAVINGS', 'CURRENT', 'CASH_CLEARING', 'INTEREST_EXPENSE')),
    status              VARCHAR(10)       NOT NULL DEFAULT 'ACTIVE'
                            CHECK (status IN ('ACTIVE', 'FROZEN', 'CLOSED')),
    currency            CHAR(3)           NOT NULL DEFAULT 'INR'
                            CHECK (currency = 'INR'),
    balance             NUMERIC(19, 2)    NOT NULL DEFAULT 0,
    version             BIGINT            NOT NULL DEFAULT 0,
    created_at          TIMESTAMPTZ       NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ       NOT NULL DEFAULT now(),
    last_transaction_at TIMESTAMPTZ,
    closed_at           TIMESTAMPTZ,

    -- System accounts may carry negative balance; customer accounts may not
    CONSTRAINT chk_accounts_balance
        CHECK (kind = 'SYSTEM' OR balance >= 0),

    -- Customer accounts must have a customer_id and use retail types
    CONSTRAINT chk_accounts_customer_kind
        CHECK (kind != 'CUSTOMER' OR
               (customer_id IS NOT NULL AND type IN ('SAVINGS', 'CURRENT'))),

    -- System accounts must not have a customer_id and must use system types
    CONSTRAINT chk_accounts_system_kind
        CHECK (kind != 'SYSTEM' OR
               (customer_id IS NULL AND type IN ('CASH_CLEARING', 'INTEREST_EXPENSE'))),

    -- Closed accounts must have a closed_at timestamp
    CONSTRAINT chk_accounts_closed_at
        CHECK (status != 'CLOSED' OR closed_at IS NOT NULL)
);

-- Index for fast lookup of accounts belonging to a customer
CREATE INDEX idx_accounts_customer_id ON accounts (customer_id);

-- Partial index: active savings accounts (frequently queried for interest calculation)
CREATE INDEX idx_accounts_savings_active ON accounts (id)
    WHERE type = 'SAVINGS' AND status = 'ACTIVE';

-- =============================================================================
-- SEED SYSTEM ACCOUNTS (outside customer sequence range: 000000000001, 000000000002)
-- =============================================================================
INSERT INTO accounts (account_number, customer_id, kind, type, status, currency, balance)
VALUES
    ('000000000001', NULL, 'SYSTEM', 'CASH_CLEARING',    'ACTIVE', 'INR', 0),
    ('000000000002', NULL, 'SYSTEM', 'INTEREST_EXPENSE', 'ACTIVE', 'INR', 0);

-- =============================================================================
-- REFRESH TOKENS
-- =============================================================================
CREATE TABLE refresh_tokens (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id     BIGINT      NOT NULL REFERENCES users (id),
    family_id   UUID        NOT NULL,
    token_hash  CHAR(64)    NOT NULL UNIQUE,
    expires_at  TIMESTAMPTZ NOT NULL,
    revoked_at  TIMESTAMPTZ,
    replaced_by BIGINT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_refresh_tokens_user_id   ON refresh_tokens (user_id);
CREATE INDEX idx_refresh_tokens_family_id ON refresh_tokens (family_id);

-- =============================================================================
-- AUDIT LOGS (append-only via trigger)
-- =============================================================================
CREATE TABLE audit_logs (
    id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    actor_user_id  BIGINT       REFERENCES users (id),
    action         VARCHAR(60)  NOT NULL,
    entity_type    VARCHAR(40)  NOT NULL,
    entity_id      VARCHAR(40),
    details        JSONB,
    correlation_id VARCHAR(64),
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX idx_audit_logs_created_at           ON audit_logs (created_at);
CREATE INDEX idx_audit_logs_entity_type_entity_id ON audit_logs (entity_type, entity_id);

-- Trigger function: prevent any UPDATE or DELETE on audit_logs
CREATE OR REPLACE FUNCTION audit_logs_immutable()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'audit_logs is append-only: % operations are not permitted', TG_OP;
END;
$$;

CREATE TRIGGER trg_audit_logs_no_update_delete
    BEFORE UPDATE OR DELETE ON audit_logs
    FOR EACH ROW EXECUTE FUNCTION audit_logs_immutable();

-- =============================================================================
-- PRIVILEGES for corebank_app
-- =============================================================================

-- General tables: SELECT, INSERT, UPDATE (no DELETE)
GRANT SELECT, INSERT, UPDATE ON TABLE users        TO corebank_app;
GRANT SELECT, INSERT, UPDATE ON TABLE user_roles   TO corebank_app;
GRANT SELECT, INSERT, UPDATE ON TABLE customers    TO corebank_app;
GRANT SELECT, INSERT, UPDATE ON TABLE accounts     TO corebank_app;
GRANT SELECT, INSERT, UPDATE ON TABLE refresh_tokens TO corebank_app;

-- roles table: read-only
GRANT SELECT ON TABLE roles TO corebank_app;

-- audit_logs: append and inspect only
GRANT SELECT, INSERT ON TABLE audit_logs TO corebank_app;

-- Sequences
GRANT USAGE, SELECT ON SEQUENCE account_number_seq TO corebank_app;
GRANT USAGE, SELECT ON SEQUENCE users_id_seq       TO corebank_app;
GRANT USAGE, SELECT ON SEQUENCE customers_id_seq   TO corebank_app;
GRANT USAGE, SELECT ON SEQUENCE accounts_id_seq    TO corebank_app;
GRANT USAGE, SELECT ON SEQUENCE refresh_tokens_id_seq TO corebank_app;
GRANT USAGE, SELECT ON SEQUENCE audit_logs_id_seq  TO corebank_app;

