-- V2__ledger_schema.sql
-- Ledger schema: transactions, ledger entries, idempotency records, interest configurations and accruals
-- Runs as corebank_owner. PostgreSQL 18 compatible. Never edit this file once applied.

-- =============================================================================
-- TRANSACTIONS
-- =============================================================================
CREATE TABLE transactions (
    id                      BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    reference               VARCHAR(40)    NOT NULL UNIQUE,
    type                    VARCHAR(20)    NOT NULL
                                CHECK (type IN ('DEPOSIT', 'WITHDRAWAL', 'TRANSFER', 'INTEREST', 'REVERSAL')),
    status                  VARCHAR(10)    NOT NULL DEFAULT 'POSTED'
                                CHECK (status = 'POSTED'),
    amount                  NUMERIC(19, 2) NOT NULL
                                CHECK (amount > 0),
    description             VARCHAR(200),
    initiated_by            BIGINT         REFERENCES users (id),
    reverses_transaction_id BIGINT         REFERENCES transactions (id),
    created_at              TIMESTAMPTZ    NOT NULL DEFAULT now()
);

-- =============================================================================
-- LEDGER ENTRIES
-- =============================================================================
CREATE TABLE ledger_entries (
    entry_id       BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    transaction_id BIGINT         NOT NULL REFERENCES transactions (id),
    account_id     BIGINT         NOT NULL REFERENCES accounts (id),
    direction      VARCHAR(10)    NOT NULL
                       CHECK (direction IN ('DEBIT', 'CREDIT')),
    amount         NUMERIC(19, 2) NOT NULL
                       CHECK (amount > 0),
    balance_after  NUMERIC(19, 2) NOT NULL,
    posted_at      TIMESTAMPTZ    NOT NULL DEFAULT now()
);

CREATE INDEX idx_ledger_entries_account_entry ON ledger_entries (account_id, entry_id);
CREATE INDEX idx_ledger_entries_transaction   ON ledger_entries (transaction_id);

-- =============================================================================
-- IMMUTABILITY TRIGGERS (transactions & ledger_entries are append-only)
-- =============================================================================
CREATE OR REPLACE FUNCTION transactions_immutable()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'transactions is append-only: % operations are not permitted', TG_OP;
END;
$$;

CREATE TRIGGER trg_transactions_no_update_delete
    BEFORE UPDATE OR DELETE ON transactions
    FOR EACH ROW EXECUTE FUNCTION transactions_immutable();

CREATE OR REPLACE FUNCTION ledger_entries_immutable()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'ledger_entries is append-only: % operations are not permitted', TG_OP;
END;
$$;

CREATE TRIGGER trg_ledger_entries_no_update_delete
    BEFORE UPDATE OR DELETE ON ledger_entries
    FOR EACH ROW EXECUTE FUNCTION ledger_entries_immutable();

-- =============================================================================
-- DEFERRED CONSTRAINT TRIGGER: DOUBLE-ENTRY BALANCE VERIFICATION
-- per transaction: SUM(DEBIT) = SUM(CREDIT), >= 2 entries, and total debits = transactions.amount
-- =============================================================================
CREATE OR REPLACE FUNCTION check_transaction_balanced()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
    v_txn_amount NUMERIC(19, 2);
    v_debit_sum  NUMERIC(19, 2);
    v_credit_sum NUMERIC(19, 2);
    v_entry_count INT;
BEGIN
    SELECT amount INTO v_txn_amount
    FROM transactions
    WHERE id = NEW.transaction_id;

    IF v_txn_amount IS NULL THEN
        RAISE EXCEPTION 'Transaction % does not exist', NEW.transaction_id;
    END IF;

    SELECT
        COALESCE(SUM(CASE WHEN direction = 'DEBIT' THEN amount ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN direction = 'CREDIT' THEN amount ELSE 0 END), 0),
        COUNT(*)
    INTO v_debit_sum, v_credit_sum, v_entry_count
    FROM ledger_entries
    WHERE transaction_id = NEW.transaction_id;

    IF v_entry_count < 2 THEN
        RAISE EXCEPTION 'Transaction % must have at least 2 ledger entries, found %', NEW.transaction_id, v_entry_count;
    END IF;

    IF v_debit_sum <> v_credit_sum THEN
        RAISE EXCEPTION 'Transaction % unbalanced: total debits (%) != total credits (%)', NEW.transaction_id, v_debit_sum, v_credit_sum;
    END IF;

    IF v_debit_sum <> v_txn_amount THEN
        RAISE EXCEPTION 'Transaction % debits sum (%) != transaction amount (%)', NEW.transaction_id, v_debit_sum, v_txn_amount;
    END IF;

    RETURN NEW;
END;
$$;

CREATE CONSTRAINT TRIGGER trg_ledger_entries_balanced
    AFTER INSERT ON ledger_entries
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION check_transaction_balanced();

-- =============================================================================
-- IDEMPOTENCY RECORDS
-- =============================================================================
CREATE TABLE idempotency_records (
    id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id         BIGINT      REFERENCES users (id),
    idempotency_key VARCHAR(64) NOT NULL,
    request_hash    CHAR(64),
    status          VARCHAR(20) NOT NULL
                        CHECK (status IN ('IN_PROGRESS', 'COMPLETED')),
    transaction_id  BIGINT      REFERENCES transactions (id),
    response_status INT,
    response_body   JSONB,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at      TIMESTAMPTZ NOT NULL,
    CONSTRAINT uq_idempotency_records_user_key UNIQUE (user_id, idempotency_key)
);

-- =============================================================================
-- INTEREST CONFIGURATIONS
-- =============================================================================
CREATE TABLE interest_configurations (
    id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    annual_rate    NUMERIC(7, 4) NOT NULL
                       CHECK (annual_rate >= 0 AND annual_rate <= 100),
    effective_from DATE          NOT NULL UNIQUE,
    created_by     BIGINT        REFERENCES users (id),
    created_at     TIMESTAMPTZ   NOT NULL DEFAULT now()
);

-- Seed initial default configuration
INSERT INTO interest_configurations (annual_rate, effective_from)
VALUES (3.5000, '2020-01-01');

-- =============================================================================
-- INTEREST ACCRUALS
-- =============================================================================
CREATE TABLE interest_accruals (
    id                     BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    account_id             BIGINT         NOT NULL REFERENCES accounts (id),
    period_start           DATE           NOT NULL,
    period_end             DATE           NOT NULL,
    average_daily_balance  NUMERIC(19, 2) NOT NULL,
    annual_rate            NUMERIC(7, 4)  NOT NULL,
    interest_amount        NUMERIC(19, 2) NOT NULL
                               CHECK (interest_amount >= 0),
    transaction_id         BIGINT         REFERENCES transactions (id),
    status                 VARCHAR(20)    NOT NULL
                               CHECK (status IN ('CREDITED', 'SKIPPED', 'FAILED')),
    failure_reason         VARCHAR(300),
    created_at             TIMESTAMPTZ    NOT NULL DEFAULT now(),
    CONSTRAINT uq_interest_accruals_account_period UNIQUE (account_id, period_start)
);

-- =============================================================================
-- PRIVILEGES for corebank_app
-- =============================================================================

-- transactions & ledger_entries: SELECT, INSERT only (strictly append-only)
GRANT SELECT, INSERT ON TABLE transactions    TO corebank_app;
GRANT SELECT, INSERT ON TABLE ledger_entries  TO corebank_app;

-- idempotency_records & interest_accruals: SELECT, INSERT, UPDATE
GRANT SELECT, INSERT, UPDATE ON TABLE idempotency_records TO corebank_app;
GRANT SELECT, INSERT, UPDATE ON TABLE interest_accruals   TO corebank_app;

-- interest_configurations: SELECT, INSERT
GRANT SELECT, INSERT ON TABLE interest_configurations     TO corebank_app;

-- Sequences for all identity columns
GRANT USAGE, SELECT ON SEQUENCE transactions_id_seq                TO corebank_app;
GRANT USAGE, SELECT ON SEQUENCE ledger_entries_entry_id_seq        TO corebank_app;
GRANT USAGE, SELECT ON SEQUENCE idempotency_records_id_seq         TO corebank_app;
GRANT USAGE, SELECT ON SEQUENCE interest_configurations_id_seq     TO corebank_app;
GRANT USAGE, SELECT ON SEQUENCE interest_accruals_id_seq           TO corebank_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public              TO corebank_app;
