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
