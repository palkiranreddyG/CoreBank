# CoreBank — Database Architecture and Schema Design

This document details the PostgreSQL storage architecture, role-based privilege model, database catalogs, and baseline schema definition for CoreBank.

---

## 1. PostgreSQL Catalogs

CoreBank provisions two isolated database catalogs on the local PostgreSQL instance:

| Database Name | Purpose | Managed By | Access Roles |
|---------------|---------|------------|--------------|
| `corebank_dev` | Local development and interactive runtime | `corebank_owner` | `corebank_owner`, `corebank_app` |
| `corebank_test` | Integration test execution (automated test suites) | `corebank_owner` | `corebank_owner`, `corebank_app` |

---

## 2. Role-Based Privilege Architecture

In accordance with least-privilege security principles, application runtime processes are strictly separated from schema-altering migration processes:

```mermaid
classDiagram
    class Superuser_postgres {
        +LOGIN
        +SUPERUSER
        +CREATEROLE
        +CREATEDB
    }
    class Migration_corebank_owner {
        +LOGIN
        +Database Owner
        +Flyway Migrations
        +DDL execution (CREATE/ALTER)
    }
    class Runtime_corebank_app {
        +LOGIN
        +NOSUPERUSER
        +NOCREATEDB
        +SELECT, INSERT, UPDATE on Tables
        +USAGE, SELECT on Sequences
        -NO DELETE on audit/baseline tables
    }

    Superuser_postgres --> Migration_corebank_owner : Provisions
    Superuser_postgres --> Runtime_corebank_app : Provisions
    Migration_corebank_owner --> Runtime_corebank_app : Grants Default Privileges
```

### Privilege Matrix

| Role | DDL (CREATE/ALTER/DROP) | SELECT | INSERT | UPDATE | DELETE | CONNECT |
|------|-------------------------|--------|--------|--------|--------|---------|
| `postgres` | Superuser | Yes | Yes | Yes | Yes | Yes |
| `corebank_owner` | Full (Owns DB & Schema) | Yes | Yes | Yes | Yes | Yes |
| `corebank_app` | None (Forbidden) | Yes | Yes | Yes | Revoked / Module-restricted | Yes |

### Default Privileges

Executed inside each database catalog for objects created by `corebank_owner`:

```sql
GRANT CONNECT ON DATABASE corebank_dev TO corebank_app;
GRANT USAGE, CREATE ON SCHEMA public TO corebank_owner;
GRANT USAGE ON SCHEMA public TO corebank_app;

ALTER DEFAULT PRIVILEGES FOR ROLE corebank_owner IN SCHEMA public
    GRANT SELECT, INSERT, UPDATE ON TABLES TO corebank_app;

ALTER DEFAULT PRIVILEGES FOR ROLE corebank_owner IN SCHEMA public
    GRANT USAGE, SELECT ON SEQUENCES TO corebank_app;

GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA public TO corebank_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO corebank_app;
REVOKE DELETE ON ALL TABLES IN SCHEMA public FROM corebank_app;
```

---

## 3. Baseline Schema: `V0__baseline.sql`

The initial Flyway baseline migration provisions the `app_info` table to verify database connectivity, migration execution, and least-privilege runtime restrictions:

```sql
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
```

---

## 4. Core Schema: `V1__core_schema.sql` (Module M1a)

The core schema provisions the foundational identity, customer profiles, bank accounts, session tokens, and audit logging tables.

### 4.1 Entity Relationship Diagram

```mermaid
erDiagram
    roles {
        smallint id PK
        varchar name UK
    }
    users {
        bigint id PK
        varchar email UK
        varchar password_hash
        varchar status
        int failed_login_count
        timestamptz locked_until
        timestamptz created_at
        timestamptz updated_at
    }
    user_roles {
        bigint user_id PK,FK
        smallint role_id PK,FK
    }
    customers {
        bigint id PK
        bigint user_id UK,FK
        varchar full_name
        varchar phone UK
        date date_of_birth
        varchar address
        varchar status
        timestamptz created_at
        timestamptz updated_at
    }
    accounts {
        bigint id PK
        varchar account_number UK
        bigint customer_id FK
        varchar kind
        varchar type
        varchar status
        char currency
        numeric balance
        bigint version
        timestamptz created_at
        timestamptz updated_at
        timestamptz last_transaction_at
        timestamptz closed_at
    }
    refresh_tokens {
        bigint id PK
        bigint user_id FK
        uuid family_id
        char token_hash UK
        timestamptz expires_at
        timestamptz revoked_at
        bigint replaced_by
        timestamptz created_at
    }
    audit_logs {
        bigint id PK
        bigint actor_user_id FK
        varchar action
        varchar entity_type
        varchar entity_id
        jsonb details
        varchar correlation_id
        timestamptz created_at
    }

    users ||--o{ user_roles : "assigned"
    roles ||--o{ user_roles : "grants"
    users ||--o| customers : "has profile"
    customers ||--o{ accounts : "owns"
    users ||--o{ refresh_tokens : "issued"
    users ||--o{ audit_logs : "records"
```

### 4.2 Tables & Integrity Constraints

| Table | Key Constraints & Invariants |
|-------|------------------------------|
| `roles` | PK `id` (`smallint`), UK `name` (`varchar(20)`). Seeded with `CUSTOMER` (1) and `ADMIN` (2). |
| `users` | PK `id` (`identity`), `CHECK (email = lower(email))`, UNIQUE index on `lower(email)`, `status IN ('ACTIVE','LOCKED','DISABLED')`, `failed_login_count >= 0`. |
| `user_roles` | Composite PK `(user_id, role_id)` referencing `users(id)` and `roles(id)`. |
| `customers` | PK `id` (`identity`), UK `user_id` FK to `users(id)`, UK `phone`, `CHECK (date_of_birth <= CURRENT_DATE)`, `status IN ('ACTIVE','SUSPENDED','CLOSED')`. Note: onboarding is simulated KYC. |
| `accounts` | PK `id` (`identity`), UK `account_number` (`CHECK ~ '^[0-9]{12}$'`), sequence `account_number_seq` (restarted at 10000000001 in V3). `currency = 'INR'`. `kind IN ('CUSTOMER','SYSTEM')`. `type IN ('SAVINGS','CURRENT','CASH_CLEARING','INTEREST_EXPENSE')`. `status IN ('ACTIVE','FROZEN','CLOSED')`. Balance invariant: `kind = 'SYSTEM' OR balance >= 0`. Retail account invariant: `kind != 'CUSTOMER' OR (customer_id IS NOT NULL AND type IN ('SAVINGS','CURRENT'))`. System account invariant: `kind != 'SYSTEM' OR (customer_id IS NULL AND type IN ('CASH_CLEARING','INTEREST_EXPENSE'))`. Lifecycle invariant: `status != 'CLOSED' OR closed_at IS NOT NULL`. Seeded system accounts: `000000000001` (CASH_CLEARING), `000000000002` (INTEREST_EXPENSE). Partial index on active savings accounts for interest calculation. |
| `refresh_tokens` | PK `id` (`identity`), FK `user_id`, UK `token_hash` (`char(64)`), `family_id` (`uuid`). Indexes on `user_id` and `family_id`. |
| `audit_logs` | PK `id` (`identity`), FK `actor_user_id` to `users(id)`. Append-only table: enforced by `trg_audit_logs_no_update_delete` trigger raising an exception on any UPDATE or DELETE. Indexes on `created_at` and `(entity_type, entity_id)`. |

### 4.3 Runtime Privileges (`corebank_app`)

- `roles`: `SELECT` only.
- `users`, `user_roles`, `customers`, `accounts`, `refresh_tokens`: `SELECT`, `INSERT`, `UPDATE` (no `DELETE`).
- `audit_logs`: `SELECT`, `INSERT` only (no `UPDATE`, no `DELETE`).
- Sequences: `USAGE`, `SELECT` on `account_number_seq` and all identity sequences.

---

## 5. Ledger Schema: `V2__ledger_schema.sql` (Module M1b)

| Table | Purpose |
|-------|---------|
| `transactions` | Immutable financial transaction headers (`DEPOSIT`, `WITHDRAWAL`, `TRANSFER`, `INTEREST`, `REVERSAL`). Append-only enforced via trigger. |
| `ledger_entries` | Immutable double-entry legs (`DEBIT`, `CREDIT`). Deferred constraint trigger enforces `SUM(DEBIT) = SUM(CREDIT) = transactions.amount` and `>= 2` entries per transaction. |
| `idempotency_records` | Idempotent execution tracking per user and idempotency key. |
| `interest_configurations` | Interest rate schedules by effective date (seeded 3.5000% from 2020-01-01). |
| `interest_accruals` | Periodic interest calculation and crediting records with unique `(account_id, period_start)`. |

---

## 6. Migration Guidelines

1. **Forward-Only:** All database modifications must be performed through sequentially numbered Flyway migrations (`V1__...sql`, `V2__...sql`).
2. **Never Edit Verified Migrations:** Once a migration has been applied and tagged in a milestone, its SQL file is immutable.
3. **Data Types:** Monetary values must use `NUMERIC(19, 2)`. Identifiers use `UUID` or `BIGSERIAL`. Timestamps use `TIMESTAMP WITH TIME ZONE` stored in UTC.


---

## 7. Account Number Scheme (Module M3a)

CoreBank enforces a 12-digit numeric account number scheme complying with ^[0-9]{12}$:
1. **Sequence Allocation (11 digits):** ccount_number_seq generates monotonic sequence numbers within the range [10000000001, 99999999999] (restarted via migration V3__account_number_seq_11_digits.sql).
2. **Check Digit Calculation (1 digit):** A Luhn check digit is computed over the 11-digit payload. The calculation doubles digits at odd positions from right in the payload (positions 2, 4, 6... in the 12-digit string), sums the digits, and computes (10 - (sum % 10)) % 10.
3. **Validation & Integrity:** Full 12-digit account numbers validate against the standard Luhn algorithm (sum % 10 == 0), preventing clerical errors and invalid inputs.
4. **Privacy Masking:** Non-owner account number representations mask the leading 8 digits (e.g. ********1234), protecting customer financial identity while displaying the full 12 digits to the authenticated account owner.

---

## 8. Statement Running-Balance Window SQL & Index Optimization (Module M5)

### 8.1 The Running-Balance Window Query

CoreBank computes running balances on the fly using standard SQL window functions over immutable ledger entries:

```sql
WITH account_history AS (
    SELECT
        le.entry_id,
        le.account_id,
        le.transaction_id,
        le.direction,
        le.amount,
        le.posted_at,
        t.reference,
        t.description,
        SUM(CASE le.direction WHEN 'CREDIT' THEN le.amount ELSE -le.amount END) OVER (
            PARTITION BY le.account_id
            ORDER BY le.posted_at, le.entry_id
        ) AS running_balance,
        ROW_NUMBER() OVER (
            PARTITION BY le.account_id
            ORDER BY le.posted_at, le.entry_id
        ) AS line_number
    FROM ledger_entries le
    JOIN transactions t ON t.id = le.transaction_id
    WHERE le.account_id = ?
)
SELECT *
FROM account_history
WHERE posted_at >= ? AND posted_at < ?
ORDER BY posted_at ASC, entry_id ASC;
```

---

## 9. Monthly Interest Calculation & Accrual Engine (Module M6a)

### 9.1 Interest Convention
CoreBank implements standard Indian retail banking interest conventions:
1. **Business Zone:** Evaluated over calendar months in business time zone `Asia/Kolkata`.
2. **End-of-Day Balances:** Derived from immutable `ledger_entries`. For each calendar day $d \in [\text{period\_start}, \text{period\_end}]$, the end-of-day balance is the `balance_after` of the latest entry with $\text{posted\_at} \le d \text{ 23:59:59.999999+05:30}$. Days without ledger entries carry forward the preceding day's closing balance.
3. **Mid-Month Account Opening:** Days prior to the account's `created_at` in `Asia/Kolkata` count as 0 balance.
4. **Daily Interest Formula:**
   $$\text{Daily Interest} = \frac{\text{Daily Balance} \times \text{Annual Rate}}{100 \times 365}$$
   Daily interest is accumulated without intermediate rounding (using `MathContext.DECIMAL128`).
5. **Monthly Rounding:** Sum of daily interest is rounded **ONCE** at the end of the month to 2 decimal places using `RoundingMode.HALF_EVEN`.
6. **Average Daily Balance (ADB):**
   $$\text{ADB} = \frac{\sum_{d=1}^{N} \text{Daily Balance}_d}{N}$$
   rounded to scale 2 using `HALF_EVEN` ($N$ = days in month: 28, 29, 30, or 31).
7. **Rate Resolution:** Sourced from `interest_configurations` where $\text{effective\_from} \le \text{period\_start}$ ordered by $\text{effective\_from DESC LIMIT 1}$, snapshotted in `interest_accruals.annual_rate`.

### 9.2 Eligibility & Posting Ledger Lifecycle
- **Eligibility:** Account must have `type = 'SAVINGS'`, `kind = 'CUSTOMER'`, and `status = 'ACTIVE'` at run time, with $\text{ADB} > 0$ and $\text{Monthly Interest} \ge 0.01$.
- **Ineligible Accounts:** Frozen (`ACCOUNT_FROZEN`), closed (`ACCOUNT_CLOSED`), current (`NOT_SAVINGS_ACCOUNT`), and zero-balance accounts record a `SKIPPED` accrual row with 0 interest.
- **Double-Entry Ledger Posting:**
  - `DEBIT` system account `INTEREST_EXPENSE` (`000000000002`).
  - `CREDIT` customer savings account.
  - Transaction reference: deterministic `INT-<accountId>-<yyyyMM>`.
  - Transaction type: `INTEREST`.
- **Locking & Deadlock Prevention:** Ascending ID row-level lock (`min(id1, id2)` then `max(id1, id2)`) with a 5-second lock timeout. State validated after lock acquisition.
- **Idempotency & Reconciliation:** Unique constraint on `(account_id, period_start)` prevents duplicate accruals. The global sum of all account balances remains exactly 0.


### 8.2 Why Filtering Happens After the Window

In SQL, window functions (`SUM(...) OVER (...)`) execute as part of the `SELECT` phase, after the `WHERE` clause of the same query block has filtered rows. If date filtering (`WHERE posted_at >= ?`) or pagination (`LIMIT / OFFSET`) were applied in the same block as the window function:
1. **Broken Cumulative Total:** Any prior credits or debits before the `from` date would be excluded from the window partition, resetting the initial running balance to start at the first entry of the filtered range rather than the account's historical balance.
2. **Broken Pagination:** Requesting page 2 (`OFFSET 20`) would calculate running balances starting only from the 21st entry.

By computing the window over the account's **entire history** inside the Common Table Expression (CTE `account_history`) and subsequently filtering by date and applying pagination in the outer query, the running balance accurately and immutably reflects the true account balance at each transaction timestamp regardless of date filters or page slices.

### 8.3 Migration V4 Index Optimization

EXPLAIN execution analysis on `ledger_entries` demonstrated that sorting by `(posted_at, entry_id)` required an explicit in-memory `Sort` node. Flyway migration `V4__statement_index.sql` adds a composite B-tree index:

```sql
CREATE INDEX idx_ledger_entries_account_posted_entry 
ON ledger_entries (account_id, posted_at, entry_id);
```

This index matches the exact partitioning and ordering keys of the window function (`PARTITION BY account_id ORDER BY posted_at, entry_id`), enabling PostgreSQL's query planner to perform a direct index scan and eliminate the `Sort` node entirely (reducing execution cost from 16.61 to 0.55 in plan benchmarks).

---

## 10. Module 1 (v2) Schema Extensions (`V5__v2_banking_workflows.sql`)

Migration `V5__v2_banking_workflows.sql` extends the schema while keeping `transactions` and `ledger_entries` strictly immutable:

- **Role Seed:** Inserts `(3, 'TELLER')` into `roles`.
- **Users & Customers:** Expands `users.status` (`PENDING_EMAIL`, `ACTIVE`, `LOCKED`, `DISABLED`) and `customers.status` (`PENDING_EMAIL`, `EMAIL_VERIFIED`, `PROFILE_COMPLETE`, `KYC_PENDING`, `KYC_APPROVED`, `KYC_REJECTED`, `ACTIVE`, `SUSPENDED`, `CLOSED`); adds `occupation` and `income_band` to `customers`.
- **New Tables:**
  - `email_otps`: 6-digit simulated OTP BCrypt hashes (`otp_hash`), `expires_at`, `attempt_count`, `is_resend`, `consumed_at`.
  - `kyc_submissions`: Simulated synthetic KYC records with `document_type`, `masked_document_number`, `document_number_hash`, optional `document_data BYTEA` (<= 1 MB), `status`, `rejection_reason`, `reviewed_by`.
  - `branch_operations`: Employee branch deposit/withdrawal metadata (`transaction_id`, `operation_type`, `payment_method`, `receipt_reference`, `remarks`, `performed_by`) with `UNIQUE(operation_type, receipt_reference)`.
  - `recipient_verification_tokens`: SHA-256 `token_hash`, `caller_user_id`, `recipient_account_id`, `expires_at`, `used_at`.
  - `user_mpins`: `user_id` PK, BCrypt `mpin_hash`, `failed_attempts`, `locked_until`.
  - `beneficiaries`: `customer_id`, `beneficiary_account_id`, `nickname`, `deleted_at` (partial unique index `WHERE deleted_at IS NULL`).
  - `notifications`: `user_id`, `type`, `title`, `message`, `read_at`, `created_at` written in the same DB transaction as domain events.
- **Privileges:** `corebank_app` granted `SELECT, INSERT, UPDATE` (no `DELETE`, and `branch_operations` is `SELECT, INSERT` only).

```mermaid
erDiagram
    USERS ||--o{ EMAIL_OTPS : "verifies_email"
    USERS ||--o| USER_MPINS : "has_mpin"
    USERS ||--o{ NOTIFICATIONS : "receives"
    USERS ||--o{ RECIPIENT_VERIFICATION_TOKENS : "requests"
    CUSTOMERS ||--o{ KYC_SUBMISSIONS : "submits"
    CUSTOMERS ||--o{ BENEFICIARIES : "saves"
    ACCOUNTS ||--o{ BENEFICIARIES : "targets"
    TRANSACTIONS ||--o| BRANCH_OPERATIONS : "annotated_by"
```

