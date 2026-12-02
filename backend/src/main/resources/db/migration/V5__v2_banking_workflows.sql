-- V5__v2_banking_workflows.sql
-- Module 1 (v2): TELLER role, OTP verification, KYC onboarding, branch operations,
-- recipient verification tokens, MPIN, beneficiaries, and notifications.
-- Runs as corebank_owner. PostgreSQL 18 compatible.

-- =============================================================================
-- 1. SEED TELLER ROLE
-- =============================================================================
INSERT INTO roles (id, name) VALUES (3, 'TELLER')
ON CONFLICT (name) DO NOTHING;

-- =============================================================================
-- 2. USERS & CUSTOMERS STATUS FLOW + PROFILE COMPLETION FIELDS
-- =============================================================================
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_status_check;
ALTER TABLE users ADD CONSTRAINT users_status_check
    CHECK (status IN ('PENDING_EMAIL', 'ACTIVE', 'LOCKED', 'DISABLED'));

ALTER TABLE customers DROP CONSTRAINT IF EXISTS customers_status_check;
ALTER TABLE customers ADD CONSTRAINT customers_status_check
    CHECK (status IN (
        'PENDING_EMAIL',
        'EMAIL_VERIFIED',
        'PROFILE_COMPLETE',
        'KYC_PENDING',
        'KYC_APPROVED',
        'KYC_REJECTED',
        'ACTIVE',
        'SUSPENDED',
        'CLOSED'
    ));

ALTER TABLE customers
    ADD COLUMN IF NOT EXISTS occupation  VARCHAR(100),
    ADD COLUMN IF NOT EXISTS income_band VARCHAR(50);

-- =============================================================================
-- 3. EMAIL OTPS (simulated email verification, 6-digit hashed at rest)
-- =============================================================================
CREATE TABLE email_otps (
    id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id       BIGINT       NOT NULL REFERENCES users (id),
    otp_hash      VARCHAR(100) NOT NULL,
    expires_at    TIMESTAMPTZ  NOT NULL,
    attempt_count INT          NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
    is_resend     BOOLEAN      NOT NULL DEFAULT FALSE,
    consumed_at   TIMESTAMPTZ,
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX idx_email_otps_user_created ON email_otps (user_id, created_at DESC);

-- =============================================================================
-- 4. KYC SUBMISSIONS (simulated onboarding & document storage)
-- =============================================================================
CREATE TABLE kyc_submissions (
    id                     BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    customer_id            BIGINT       NOT NULL REFERENCES customers (id),
    document_type          VARCHAR(30)  NOT NULL
                               CHECK (document_type IN ('AADHAAR', 'PAN', 'PASSPORT', 'DRIVING_LICENCE')),
    masked_document_number VARCHAR(40)  NOT NULL,
    document_number_hash   CHAR(64)     NOT NULL,
    document_file_name     VARCHAR(255),
    document_content_type  VARCHAR(100),
    document_size_bytes    INT          CHECK (document_size_bytes IS NULL OR document_size_bytes <= 1048576),
    document_data          BYTEA,
    status                 VARCHAR(20)  NOT NULL DEFAULT 'PENDING'
                               CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
    rejection_reason       VARCHAR(500),
    reviewed_by            BIGINT       REFERENCES users (id),
    reviewed_at            TIMESTAMPTZ,
    submitted_at           TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX idx_kyc_submissions_customer ON kyc_submissions (customer_id, submitted_at DESC);
CREATE INDEX idx_kyc_submissions_status   ON kyc_submissions (status, submitted_at ASC);

-- =============================================================================
-- 5. BRANCH OPERATIONS (metadata linked to immutable ledger transactions)
-- =============================================================================
CREATE TABLE branch_operations (
    id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    transaction_id    BIGINT       NOT NULL UNIQUE REFERENCES transactions (id),
    account_id        BIGINT       NOT NULL REFERENCES accounts (id),
    operation_type    VARCHAR(20)  NOT NULL CHECK (operation_type IN ('DEPOSIT', 'WITHDRAWAL')),
    payment_method    VARCHAR(20)  NOT NULL CHECK (payment_method IN ('CASH', 'CHEQUE', 'DD')),
    receipt_reference VARCHAR(40)  NOT NULL,
    remarks           VARCHAR(300),
    performed_by      BIGINT       NOT NULL REFERENCES users (id),
    created_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT uq_branch_ops_type_receipt UNIQUE (operation_type, receipt_reference)
);

CREATE INDEX idx_branch_ops_account ON branch_operations (account_id, created_at DESC);

-- =============================================================================
-- 6. RECIPIENT VERIFICATION TOKENS (short-lived, single-use, caller-bound)
-- =============================================================================
CREATE TABLE recipient_verification_tokens (
    id                   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    token_hash           CHAR(64)    NOT NULL UNIQUE,
    caller_user_id       BIGINT      NOT NULL REFERENCES users (id),
    recipient_account_id BIGINT      NOT NULL REFERENCES accounts (id),
    expires_at           TIMESTAMPTZ NOT NULL,
    used_at              TIMESTAMPTZ,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_rvt_caller ON recipient_verification_tokens (caller_user_id, created_at DESC);

-- =============================================================================
-- 7. USER MPINS (6-digit BCrypt-hashed transaction PIN with lockout)
-- =============================================================================
CREATE TABLE user_mpins (
    user_id         BIGINT       PRIMARY KEY REFERENCES users (id),
    mpin_hash       VARCHAR(100) NOT NULL,
    failed_attempts INT          NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
    locked_until    TIMESTAMPTZ,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- =============================================================================
-- 8. BENEFICIARIES (max 20 per customer, soft-deleted via deleted_at)
-- =============================================================================
CREATE TABLE beneficiaries (
    id                     BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    customer_id            BIGINT      NOT NULL REFERENCES customers (id),
    beneficiary_account_id BIGINT      NOT NULL REFERENCES accounts (id),
    nickname               VARCHAR(60) NOT NULL,
    created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at             TIMESTAMPTZ
);

CREATE UNIQUE INDEX uix_beneficiaries_active
    ON beneficiaries (customer_id, beneficiary_account_id)
    WHERE deleted_at IS NULL;

CREATE INDEX idx_beneficiaries_customer
    ON beneficiaries (customer_id, created_at DESC)
    WHERE deleted_at IS NULL;

-- =============================================================================
-- 9. NOTIFICATIONS (written atomically in the same DB transaction as events)
-- =============================================================================
CREATE TABLE notifications (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id    BIGINT       NOT NULL REFERENCES users (id),
    type       VARCHAR(40)  NOT NULL,
    title      VARCHAR(120) NOT NULL,
    message    VARCHAR(500) NOT NULL,
    read_at    TIMESTAMPTZ,
    created_at TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX idx_notifications_user_created ON notifications (user_id, created_at DESC);

-- =============================================================================
-- 10. PRIVILEGES for corebank_app (no DELETE granted)
-- =============================================================================
GRANT SELECT, INSERT, UPDATE ON TABLE email_otps                    TO corebank_app;
GRANT SELECT, INSERT, UPDATE ON TABLE kyc_submissions               TO corebank_app;
GRANT SELECT, INSERT         ON TABLE branch_operations             TO corebank_app;
GRANT SELECT, INSERT, UPDATE ON TABLE recipient_verification_tokens TO corebank_app;
GRANT SELECT, INSERT, UPDATE ON TABLE user_mpins                    TO corebank_app;
GRANT SELECT, INSERT, UPDATE ON TABLE beneficiaries                 TO corebank_app;
GRANT SELECT, INSERT, UPDATE ON TABLE notifications                 TO corebank_app;

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO corebank_app;
