# CoreBank — Developer Learning Guide

Welcome to the CoreBank Learning Guide! This guide explains core banking concepts, architectural decisions, and step-by-step code implementations in simple, accessible language.

---

## 1. What Makes Core Banking Systems Different?

In standard web applications, an occasional glitch, approximate number, or eventual consistency is acceptable. In a **core banking system**, it is catastrophic:

1. **Zero Rounding Tolerance:** You can never use floating-point numbers (`float` or `double`) to represent money. IEEE 754 floating point arithmetic introduces binary representation errors (e.g. `0.1 + 0.2 = 0.30000000000000004`). In banking, every single cent or paisa must balance to the exact decimal using `BigDecimal` and `NUMERIC(19, 2)`.
2. **Double-Entry Bookkeeping:** Money cannot simply be created or destroyed. Every transaction must have at least one debit leg and one credit leg, and the total debits must equal total credits (`Σ Debits == Σ Credits`).
3. **Immutable History:** Banks do not `UPDATE` or `DELETE` historical transactions. If an error is made, a compensating transaction (reversal or correction) is entered.
4. **Concurrency & Deadlock Prevention:** If Alice sends money to Bob while Bob sends money to Alice at the exact same millisecond, an un-ordered locking system will deadlock the database. Banking systems enforce strict deterministic locking orders.
5. **Least-Privilege Security:** The application's database account should not even have permission to delete audit logs or drop tables, even if compromised by an SQL injection attack.

---

## 2. Module M0 — Foundation Breakdown

### 2.1 Purpose of Module M0

Module M0 establishes the bedrock foundation upon which all subsequent banking domains are constructed:
- Validates the local host environment and tooling (Java 21, Node LTS, PostgreSQL).
- Creates the git repository and directory hierarchy.
- Provisions a hardened PostgreSQL database with two distinct roles: `corebank_owner` (for DDL/Flyway migrations) and `corebank_app` (for least-privilege runtime queries).
- Bootstraps the Spring Boot 3.4 backend with correlation tracing, health checks, baseline Flyway migration, and clean security boundaries.
- Bootstraps the Angular standalone frontend with Mercury fintech design tokens and proxy communication.

### 2.2 End-to-End Flow

```text
[Browser / User]
       │
       ▼ (1. GET http://localhost:4200/api/v1/ping)
[Angular Dev Server Proxy]
       │
       ▼ (2. Proxy forwards to http://localhost:8080/api/v1/ping)
[CorrelationIdFilter]
       │  Generates or captures X-Correlation-Id UUID
       │  Binds UUID to SLF4J MDC logger context
       │  Attaches X-Correlation-Id to HTTP Response
       ▼
[SecurityFilterChain]
       │  Permits /api/v1/ping, /actuator/health, /v3/api-docs
       │  Denies all other unauthenticated requests with clean JSON (no stack trace)
       ▼
[PingController]
       │  Returns {"status":"ok","service":"corebank"}
       ▼
[Angular HomeComponent]
       Renders live status badge, service name, and correlation ID pill
```

### 2.3 Key Classes and Responsibilities

- **`CoreBankApplication.java`:** Spring Boot entry point. In `@PostConstruct`, enforces JVM default timezone `UTC` so timestamps across database queries and logs are consistent.
- **`CorrelationIdFilter.java`:** A `OncePerRequestFilter` with highest precedence. Ensures every incoming request receives a trace ID in logs and HTTP response headers.
- **`PingController.java` & `PingResponse.java`:** REST controller and Java record exposing `GET /api/v1/ping`.
- **`SecurityConfig.java`:** Temporary M0 security filter chain. Clearly marked for replacement in Module M2. Provides customized `AuthenticationEntryPoint` and `AccessDeniedHandler` that return clean JSON error envelopes instead of HTML error pages or stack traces.
- **`HomeComponent` (Frontend):** Standalone Angular component styled per Mercury `DESIGN.md`. Uses Angular signals (`pingData`, `correlationId`, `loading`, `error`) and Angular Material to display the gateway status.

### 2.4 Database Interactions & Privilege Enforcement

During Module M0:
1. `scripts/setup-local-db.ps1` creates databases `corebank_dev` and `corebank_test` owned by `corebank_owner`.
2. Flyway connects as `corebank_owner` and applies `V0__baseline.sql`, creating the `app_info` table.
3. The application connects as `corebank_app`. Because default privileges grant SELECT, INSERT, UPDATE but revoke DELETE, the application can read and insert data, but an attempt to execute `DELETE FROM app_info` immediately triggers a PostgreSQL permission denied error:
   ```text
   PSQLException: ERROR: permission denied for table app_info
   ```
   This exact behavior is verified by our automated integration test `appRoleCannotDeleteFromAppInfo`.

### 2.5 Key Decisions Explained

- **Why No Lombok?** Java 21 records provide native immutability and clean syntax without external compiler bytecode manipulation plugins.
- **Why No Testcontainers Locally?** Testcontainers requires Docker Desktop running locally, consuming 3 GB+ RAM and heavy CPU. On an 8 GB RAM i3 computer, testing against a real local database (`corebank_test`) provides 100% PostgreSQL dialect accuracy with zero container overhead.
- **Why Mercury Design Tokens?** Consistent, professional fintech UI design (ink violet night palette, confident indigo pill, subtle cards) ensures the application looks like a modern financial product.

---

## 3. Module M1a — Core Database Schema Breakdown

### 3.1 Purpose of Module M1a

Before writing business logic, controllers, or JPA entities, a banking platform needs a rock-solid data model. Module M1a provisions the core relational schema (`V1__core_schema.sql`) for:
- **Identity & Roles:** User credentials, account lockouts, RBAC roles (`CUSTOMER`, `ADMIN`).
- **Customer Profiles:** Real names, phone numbers, date of birth, addresses (onboarding is simulated KYC).
- **Bank Accounts:** 12-digit account numbers, customer vs system kinds, savings/current types, status lifecycles, and balances.
- **Session Security:** Refresh token rotation family tracking and hashed tokens.
- **Audit Logging:** An append-only historical audit trail enforced by database triggers.

### 3.2 Tables at a Glance

1. `roles`: Static authority lookup (`CUSTOMER`, `ADMIN`).
2. `users`: Authentication credentials and login security state (`failed_login_count`, `locked_until`).
3. `user_roles`: Many-to-many relationship linking users to roles.
4. `customers`: Retail customer demographic details tied 1-to-1 with a user.
5. `accounts`: Retail customer accounts (`SAVINGS`, `CURRENT`) and internal bank system accounts (`CASH_CLEARING`, `INTEREST_EXPENSE`).
6. `refresh_tokens`: Refresh token families for secure JWT rotation.
7. `audit_logs`: Tamper-proof event logs recording every critical user action.

### 3.3 Why Constraints Must Live in the Database

A common junior developer mistake is relying solely on application-level validation (e.g. Java Bean Validation or service `if` statements). In financial engineering, this is dangerous:
1. **Concurrency Races:** Two concurrent withdrawals might both pass application validation checks before either commits, resulting in a negative customer balance. A database `CHECK (kind = 'SYSTEM' OR balance >= 0)` makes overdrawing mathematically impossible at the disk level.
2. **Defense-in-Depth:** If an application bug, flawed migration script, or administrative SQL tool attempts to insert an invalid account number or duplicate phone, the database engine forcefully rejects the write.
3. **Database-Level Immutability:** Audit records must never be rewritten or erased. An application role might be tricked by SQL injection, but a PostgreSQL `BEFORE UPDATE OR DELETE` trigger aborts the transaction before any mutation occurs.
4. **Least-Privilege Isolation:** The application user `corebank_app` is explicitly denied `DELETE` privileges across all tables and restricted to `SELECT, INSERT` on `audit_logs`, keeping the database safe by design.

---

## 4. Module M1b — Immutable Ledger Schema

Module M1b establishes the core double-entry accounting schema (`V2__ledger_schema.sql`). In core banking, money cannot be created or deleted; every transaction header (`transactions`) requires at least two balanced debit and credit entries (`ledger_entries`) where total debits equal total credits and match the transaction amount. Both tables are protected by PostgreSQL triggers that reject any `UPDATE` or `DELETE` attempt at the database engine level, ensuring an append-only historical audit trail. Idempotency tracking (`idempotency_records`) and interest rate configuration/accrual tables (`interest_configurations`, `interest_accruals`) guarantee safe retry semantics and deterministic periodic interest calculation.


---

## 5. Module M2 — Identity, Authentication & Security Architecture

Module M2 introduces production-grade, stateless security to CoreBank:
1. **Stateless Access Tokens (JWT):** Short-lived (15 minutes) HS256 tokens carry user ID, email, and roles, avoiding database roundtrips on standard queries while remaining cryptographically verified.
2. **Refresh Token Rotation & Reuse Detection:** 7-day refresh tokens are stored exclusively as SHA-256 hashes. Each refresh cycle issues a new token and revokes the previous one. If an already-revoked refresh token is replayed (indicating credential compromise), the entire token family is immediately revoked and audited.
3. **Password Protection & Timing Attack Mitigation:** Passwords are hashed using BCrypt (strength 12). During login failures with non-existent accounts, dummy password comparison equalizes response latency to prevent user enumeration.
4. **Brute-Force & Denial-of-Service Defense:** Accounts lock automatically for 15 minutes after 5 consecutive failed login attempts. In-memory sliding-window IP rate limiting restricts rapid abuse (10 requests/minute per client IP).


---

## 6. Module M3a — Customer Profiles, Luhn Numbering & Account Lifecycle

Module M3a introduces customer profile management and core account domain services:
1. **Luhn Algorithm Check Digits:** Account numbers are constructed as 11 sequence digits (ccount_number_seq restarted at 10000000001 via Flyway V3) plus a 12th Luhn check digit. This guarantees that typos or single-digit transposition errors are immediately caught before querying the database.
2. **Account Lifecycle State Machine:** Account transitions follow strict finite state rules (ACTIVE <-> FROZEN -> CLOSED). Closure is terminal and mathematically impossible if balance != 0. Pessimistic row locking (SELECT ... FOR UPDATE) prevents concurrent race conditions during status mutations.
3. **Information Disclosure Prevention:** Endpoints return 404 Not Found (never 403 Forbidden) when customer A attempts to inspect customer B's account ID, preventing malicious account ID enumeration. Furthermore, account numbers are masked (********1234) for non-owner contexts.


---

## 7. Module M4a — Deposit and Withdrawal Engine

Module M4a implements high-integrity financial operations backed by PostgreSQL:
1. **Deterministic Ascending Row-Locking:** When two accounts are modified in a transaction (e.g. customer account and CASH_CLEARING), locking rows in arbitrary order causes cyclic wait deadlocks under high concurrency. CoreBank always locks min(acc1.id, acc2.id) before max(acc1.id, acc2.id), establishing a global total ordering that makes deadlocks mathematically impossible.
2. **Validation After Locking:** Validating account status or balance before acquiring a row lock introduces Time-of-Check to Time-of-Use (TOCTOU) race conditions. By locking rows first (SELECT ... FOR UPDATE), the transaction reads the canonical, unchangeable balance and status, guaranteeing that concurrent withdrawals cannot overdraw an account.
3. **Idempotency Flow & Failure Rollback:** Every financial write requires a unique Idempotency-Key UUID. The transaction inserts an IN_PROGRESS idempotency record with a SHA-256 hash of the method, path, and normalized body. If a business-rule failure occurs (e.g. insufficient funds), the transaction rolls back the entire write—including the idempotency row—enabling the client to retry with the same key after addressing the root cause. Replaying an already-completed key immediately returns the stored response (HTTP 200) with header Idempotent-Replay: true.
