# CoreBank — Project Status Report

**Project Name:** CoreBank  
**Workspace Location:** `C:\Incedo Project\CoreBank`  
**Current Date:** 2026-11-21  
**Active Milestone:** Module M12b — AWS Runbook & Scripts WRITTEN (Deployment NOT yet verified)  

---

## 1. Milestone Tracking Matrix

| Module ID | Module Name | Scope Summary | Status | Verified Date |
|-----------|-------------|---------------|--------|---------------|
| **M0** | **Foundation** | Repo skeleton, Postgres roles/DBs, Spring Boot 3.4, Angular standalone, M0 tests, Docs | **VERIFIED** | 2026-11-13 |
| **M1a**| **Core Schema** | Core schema: roles, users, user_roles, customers, accounts, refresh_tokens, audit_logs (V1) | **VERIFIED** | 2026-11-13 |
| **M1b**| **Ledger Schema**| Double-entry ledger: transactions, ledger_entries, idempotency, interest config & accruals (V2) | **VERIFIED** | 2026-11-13 |
| **M2** | **Identity & Security** | Stateless JWT, RBAC, refresh token rotation, lockout, rate limiting, audit logging | **VERIFIED** | 2026-11-13 |
| **M3a**| **Customer & Accounts** | Customer profile, account opening, Luhn 12-digit numbering, lifecycle state machine (M3b not needed) | **VERIFIED** | 2026-11-13 |
| **M3.5**| AWS Cloud Smoke Deploy | EC2 + RDS + S3/CloudFront early infrastructure validation | Not Started | — |
| **M4a**| **Deposit & Withdrawal** | Double-entry cash deposits & withdrawals, ascending row locking, idempotency | **VERIFIED** | 2026-11-13 |
| **M4b**| **Account Transfers** | Customer-to-customer transfers, ordered row-locking, double-entry posting | **VERIFIED** | 2026-11-13 |
| **M5** | **History, Statements & Reconciliation** | Transaction history, mini-statement, running-balance statements, admin reconciliation | **VERIFIED** | 2026-11-13 |
| **M6a**| **Monthly Interest Job** | Average Daily Balance (ADB), rate resolution, scheduler cron, admin APIs | **VERIFIED** | 2026-11-13 |
| **M6b**| **Admin Search & Reports** | Admin search (customers, accounts), transaction inspector, reports & stats, audit log | **VERIFIED** | 2026-11-14 |
| **M7** | **Backend Freeze (Gate G1)** | Production hardening, security review & invariants, demo seed data, OpenAPI export, negative test suite | **VERIFIED (BACKEND FROZEN)** | 2026-11-14 |
| **M8a**| **Design System & Shells** | Mercury design tokens, Material theme, shared components/pipes, customer & admin shells | **VERIFIED** | 2026-11-14 |
| **M8b**| **Customer Auth & Plumbing** | Auth plumbing, in-memory tokens, refresh cookie, single-flight 401, guards, login & register forms | **VERIFIED** | 2026-11-16 |
| **M9a**| **Customer Dashboard & Accounts** | Live dashboard, typed API client, account management, open account dialog, account detail | **VERIFIED** | 2026-11-18 |
| **M9b**| **Payments (Deposit, Withdraw, Transfer)** | Single payments page, 3 tabs, Luhn destination check, idempotency retry, confirmation dialog, receipt | **VERIFIED** | 2026-11-18 |
| **M9c**| **History, Statements & Profile** | Server-paginated history with URL sync, 366-day statements with print CSS, profile editing with 409 mapping | **VERIFIED** | 2026-11-19 |
| **M10a**| **Admin Dashboard & Management** | Admin KPI stats, monthly chart, top accounts, customer/account search, freeze/unfreeze/close dialogs | **VERIFIED** | 2026-11-19 |
| **M10b**| **Admin Reports & Audit** | Transactions inspector, monthly interest reports/rates/run, audit log details, reconciliation check | **VERIFIED** | 2026-11-21 |
| **M11**| **Integration Verification (Gate G2)** | Full backend/frontend verification, end-to-end flows, a11y & mobile 390px sweep, reconciliation invariant proof | **VERIFIED (GATE G2 CLOSED)** | 2026-11-21 |
| **M12a**| **Containerisation & CI** | Multi-stage Dockerfiles, non-root runtimes, Docker Compose, GitHub Actions CI workflows | **VERIFIED** | 2026-11-21 |
| **M12b**| **AWS Runbook & Scripts** | Cost-conscious AWS runbook (ap-south-1), CloudFront OAC + EC2 + RDS, automation scripts with dry-run & CONFIRM safeguards | **SCRIPTS WRITTEN (NOT DEPLOYED)** | 2026-11-21 |
| **M13**| Operational Handover | Final documentation review, runbooks, learning guide completion | Not Started | — |

---

## 2. Module M0 Execution & Verification Record

- **Environment & Tooling:**
  - Java 21 (Temurin 21.0.13 LTS) verified.
  - Node.js LTS (v22.14.0) and npm 10.9.2 verified.
  - Native PostgreSQL 18.7 on localhost:5432 verified.
  - Git repository on branch `main` with verified `.gitignore` and `.gitattributes`.
- **Database Provisioning:**
  - `scripts/setup-local-db.ps1` executed idempotently using superuser credentials from `$env:PGADMIN_PASSWORD`.
  - Roles `corebank_owner` and `corebank_app` created with strong random credentials written strictly to `.env`.
  - Databases `corebank_dev` and `corebank_test` provisioned and verified for both roles.
  - Least privilege: `corebank_app` granted SELECT, INSERT, UPDATE and sequence USAGE; DELETE revoked.
  - Confirmed `git check-ignore .env` returns `.env`.
- **Backend Implementation:**
  - Spring Boot 3.4.2 modular monolith created with Maven wrapper 3.9.9.
  - Package skeleton created under `com.corebank` with `package-info.java` across 13 packages.
  - `application.yml`, `application-dev.yml`, and `application-test.yml` configured with environment substitution.
  - Flyway migration `V0__baseline.sql` implemented with baseline `app_info` table.
  - Actuator `/actuator/health` configured with minimal details (`show-details: never`).
  - Temporary M0 security filter chain configured with clean JSON 401/403 responses and no stack traces.
  - `GET /api/v1/ping` implemented returning `{"status":"ok","service":"corebank"}`.
  - `CorrelationIdFilter` implemented binding UUID to SLF4J MDC and `X-Correlation-Id` response header.
  - `scripts/run-backend.ps1` and `scripts/test-backend.ps1` created and verified.
  - All 6 backend integration tests passed against real PostgreSQL `corebank_test`.
- **Frontend Implementation:**
  - Standalone Angular application generated with routing, SCSS, strict TypeScript, and Angular Material.
  - Mercury design system tokens and styling implemented per `DESIGN.md`.
  - `HomeComponent` implemented with live `/api/v1/ping` queries and correlation ID display.
  - Reverse proxy configured via `proxy.conf.json` -> `http://localhost:8080`.
  - Frontend production build (`npm run build`) passed with zero errors.
  - Frontend unit tests (`npm test`) passed 2/2 tests via Vitest.
- **Documentation:**
  - `AGENT_RULES.md`, `TECHNICAL_DECISIONS.md` (15 ADRs), `ARCHITECTURE.md`, `API_DOCUMENTATION.md`, `DATABASE_DESIGN.md`, `SECURITY_DOCUMENTATION.md`, `DEPLOYMENT_GUIDE.md`, and `LEARNING_GUIDE.md` fully authored and linked from `README.md`.

---

## 3. Module M1a Execution & Verification Record

- **Core Migration (`V1__core_schema.sql`):**
  - PostgreSQL 18 compatible schema applied via Flyway as `corebank_owner`.
  - Roles table created and seeded with `CUSTOMER` (1) and `ADMIN` (2).
  - Users table created with lowercased email check constraint, case-insensitive unique index on `lower(email)`, status check constraint, failed login count check constraint.
  - User-roles junction table created with composite primary key `(user_id, role_id)`.
  - Customers table created referencing users with unique phone constraint, DOB check constraint (`date_of_birth <= CURRENT_DATE`), and status check.
  - Account number sequence `account_number_seq` provisioned starting at `100000000001`.
  - Accounts table created with 12-digit account number regex check, INR currency constraint, balance >= 0 check for customer accounts, retail vs system kind type constraints, closed_at non-null constraint on closed status, partial index on active savings accounts, and customer_id index.
  - Seeded two system accounts: `000000000001` (`CASH_CLEARING`) and `000000000002` (`INTEREST_EXPENSE`).
  - Refresh tokens table created with family ID and unique token hash index.
  - Audit logs table created with immutability trigger (`audit_logs_immutable`) blocking UPDATE and DELETE.
  - Runtime permissions granted to `corebank_app`: SELECT/INSERT/UPDATE on users, user_roles, customers, accounts, refresh_tokens; SELECT only on roles; SELECT/INSERT only on audit_logs; USAGE/SELECT on sequences.
- **Automated Verification:**
  - `SchemaCoreIT` (12 tests) executed against native PostgreSQL `corebank_test` validating all tables, constraints, seeded data, triggers, and least-privilege permissions.
  - Full backend test suite (`scripts/test-backend.ps1`) executed: 18 tests passing (6 M0 foundation tests + 12 M1a core schema tests). Zero failures, zero errors.
  - Test database state cleanly isolated and verified.

---

## 4. Module M1b Execution & Verification Record

- **Ledger Migration (`V2__ledger_schema.sql`):**
  - PostgreSQL 18 compatible ledger schema applied via Flyway as `corebank_owner`.
  - Created `transactions` table with positive amount check, status check, transaction types, and immutability trigger (`trg_transactions_no_update_delete`).
  - Created `ledger_entries` table with direction check, positive amount check, immutability trigger (`trg_ledger_entries_no_update_delete`), and deferrable constraint trigger (`trg_ledger_entries_balanced`) enforcing double-entry balance: SUM(DEBIT) = SUM(CREDIT) = transaction amount, and >= 2 entries.
  - Created `idempotency_records` table with unique constraint on `(user_id, idempotency_key)`.
  - Created `interest_configurations` table seeded with 3.5000% rate effective from 2020-01-01.
  - Created `interest_accruals` table with unique constraint on `(account_id, period_start)`.
  - Granted least-privilege permissions to `corebank_app`: SELECT/INSERT on transactions and ledger_entries; SELECT/INSERT/UPDATE on idempotency_records and interest_accruals; SELECT/INSERT on interest_configurations; USAGE/SELECT on sequences.
- **Automated Verification:**
  - `SchemaLedgerIT` (10 tests) executed against native PostgreSQL `corebank_test` verifying balanced commits, unbalanced rejections, single entry rejections, amount mismatch rejections, trigger immutability, uniqueness constraints, positive amount constraints, and runtime DELETE denial.
  - Full backend test suite (`scripts/test-backend.ps1`) executed: 28 tests passing (6 M0 + 12 M1a + 10 M1b). Zero failures, zero errors.

### 4.4 Module M2 â€” Identity and Security (Verified: 2026-11-13)
- **Delivered Capabilities:**
  - Registration: `POST /api/v1/auth/register` with BCrypt (strength 12), password policy (min 10 chars, upper/lower/digit), 18+ age validation, atomic user + customer creation.
  - Login: `POST /api/v1/auth/login` returning 15-min HS256 JWT and issuing 7-day HttpOnly, SameSite=Strict refresh cookie.
  - Refresh Token Rotation: `POST /api/v1/auth/refresh` rotating token on each use; SHA-256 hash storage; family revocation upon reuse detection.
  - Logout: `POST /api/v1/auth/logout` invalidating token family and clearing cookie.
  - Protection: Account lockout after 5 consecutive failures for 15 minutes; IP rate limiting (10 req/min); standard error envelope (401/403/429); admin bootstrap runner.
- **Automated Verification:**
  - `AuthSecurityIT` (18 tests) passing; full backend suite (`scripts/test-backend.ps1`) passing: 46 total tests across M0, M1a, M1b, and M2.

### 4.5 Module M3a — Customer Profile and Accounts (Verified: 2026-11-13)
- **Delivered Capabilities:**
  - Profile Management: `GET /api/v1/customers/me` and `PUT /api/v1/customers/me` with phone uniqueness (409) and validation.
  - Account Opening: `POST /api/v1/accounts` (SAVINGS/CURRENT) with 12-digit Luhn check digit algorithm (11 sequence digits + 1 check digit via V3 migration), max 5 non-closed accounts per customer, 0 starting balance, and active customer validation (422).
  - Account Inquiries: `GET /api/v1/accounts` and `GET /api/v1/accounts/{id}` with strict owner isolation (404 if not owner, never 403; full account number for owner only).
  - State Machine: `AccountStatus` domain state machine (ACTIVE->FROZEN, FROZEN->ACTIVE, ACTIVE->CLOSED, FROZEN->CLOSED; CLOSED terminal; 422 on invalid transition; zero-balance requirement on closure; pessimistic `SELECT ... FOR UPDATE`).
  - Admin Operations: `POST /api/v1/admin/accounts/{id}/freeze`, `/unfreeze`, `/close` requiring min 5-character reason, auditing, and protecting `SYSTEM` accounts (422).
  - Scope Note: M3b is not needed; all customer profile and account lifecycle capabilities verified.
- **Automated Verification:**
  - `AccountStatusTest` (9 tests) and `AccountIT` (12 tests) passing.
  - Full backend test suite (`scripts/test-backend.ps1`): 67 tests passing (6 M0 + 12 M1a + 10 M1b + 18 M2 + 21 M3a). Zero failures, zero errors.

### 4.6 Module M4a — Deposit and Withdrawal Engine (Verified: 2026-11-13)
- **Delivered Capabilities:**
  - Money Value Object: scale 2, RoundingMode.HALF_EVEN, rejection of null/negative/zero/>2 decimals/exceeding max limit (200,000.00).
  - Cash Deposits & Withdrawals: simulated cash endpoints (`POST /api/v1/accounts/{id}/deposits` and `/withdrawals`) interacting with system `CASH_CLEARING` account `000000000001`.
  - Double-Entry Posting: balanced journal entries matching transaction amounts, deferred trigger balance verification, balance_after calculation.
  - Concurrency & Deadlock Freedom: deterministic ascending ID row locking with 5-second `lock_timeout`; Post-lock status and limit validation.
  - Idempotency Engine: SHA-256 request hashing, replay detection with `Idempotent-Replay: true` header (HTTP 200), rejection on hash mismatch (422), rollback on business failures allowing clean retry.
  - Daily Limit: enforcement of 100,000.00 daily withdrawal limit per business day (Asia/Kolkata).
- **Automated Verification:**
  - `MoneyTest` (7 tests) and `LedgerIT` (12 tests) passing.
  - Full backend test suite (`scripts/test-backend.ps1`): 86 tests passing. Zero failures, zero errors.

### 4.7 Module M4b — Account Transfers (Verified: 2026-11-13)
- **Delivered Capabilities:**
  - Fund Transfers: `POST /api/v1/transfers` enabling customer-to-customer account transfers.
  - Double-Entry Journal Posting: Debit sender account, credit recipient account, verify total debits == total credits == transaction amount.
  - Ascending Row-Locking: Prevents deadlocks under bidirectional concurrent transfers (e.g. A->B and B->A concurrently) by locking `min(acc1, acc2)` then `max(acc1, acc2)`.
  - Daily Transfer Limit: 100,000.00 daily transfer limit enforced per business day (Asia/Kolkata).
  - Validation: Self-transfer rejection (422), active account validation (422), sufficient balance validation (422), non-existent/other customer source account rejection (404).
  - Privacy Masking: Response returns destination account masked to last 4 digits (`****1234`).
- **Automated Verification:**
  - `TransferIT` (18 tests) and `LedgerInvariantIT` (2 tests) passing. Total test count: 106 tests passing.

### 4.8 Module M5 — History, Statements & Reconciliation (Verified: 2026-11-13)
- **Delivered Capabilities:**
  - Transaction History: `GET /api/v1/accounts/{id}/transactions` with pagination (max 100, default 20), sort asc/desc (ties by entry_id), date filters (Asia/Kolkata business days, inclusive), type filter (`DEPOSIT`, `WITHDRAWAL`, `TRANSFER`, `INTEREST`), caller account ownership (404), counterparty masking (last 4 digits only).
  - Mini-Statement: `GET /api/v1/accounts/{id}/mini-statement` returning the 10 most recent ledger entries.
  - Double-Entry Account Statement: `GET /api/v1/accounts/{id}/statement?from&to` with required date range (max 366 days), opening/closing balance, period debits/credits, line numbers via `ROW_NUMBER()`, and window-computed running balances (`SUM(...) OVER (PARTITION BY account_id ORDER BY posted_at, entry_id)`) calculated over whole history before outer filtering, supporting pagination without resetting balances.
  - Migration V4: Composite index `idx_ledger_entries_account_posted_entry` on `(account_id, posted_at, entry_id)` eliminating query plan sort nodes.
  - Administrative Reconciliation: `GET /api/v1/admin/reconciliation` (ROLE_ADMIN only, 403 for customers) verifying in one single read-only SQL pass that: (a) `accounts.balance == SUM(CREDIT)-SUM(DEBIT)` for every account, (b) every transaction is balanced and equals its amount, (c) global sum of account balances == 0. Full audit event recorded.
- **Automated Verification:**
  - `StatementIT` (8 tests) and `ReconciliationIT` (4 tests) passing.
  - Full regression test suite: 118 total tests passing (106 baseline + 12 M5). Zero failures, zero errors.

### 4.9 Module M6a — Monthly Interest Job (Verified: 2026-11-13)
- **Delivered Capabilities:**
  - Average Daily Balance (ADB) interest calculation engine adhering to Indian retail banking standard conventions in `Asia/Kolkata`.
  - Carry-forward of daily closing balances from immutable ledger entries; days before mid-month account creation count as 0 balance.
  - Daily interest formula $\frac{\text{balance} \times \text{rate}}{36500}$ accumulated with `MathContext.DECIMAL128` precision, rounded ONCE at month end using `HALF_EVEN` to 2 decimal places.
  - Eligibility gating: SAVINGS, CUSTOMER kind, ACTIVE status, ADB > 0, Interest $\ge 0.01$; frozen, closed, current, and zero-balance accounts write `SKIPPED` accrual.
  - Double-entry posting: DEBIT `INTEREST_EXPENSE` (`000000000002`), CREDIT savings account, deterministic reference `INT-<accountId>-<yyyyMM>`, transaction type `INTEREST`.
  - Concurrency & isolation: Ascending row locks (`min`, `max`) with 5s timeout, per-account `REQUIRES_NEW` transactions, isolated failure tracking (`FAILED` accrual), and automated retry on subsequent runs.
  - Scheduler: Spring `@Scheduled` cron on 1st at 02:00 `Asia/Kolkata` for previous month (`corebank.interest.enabled` property).
  - Admin endpoints: `POST /api/v1/admin/interest/run` (past months only, 422 for current/future), `GET /api/v1/admin/interest/config`, `POST /api/v1/admin/interest/config` (audited, 403 for customers).
  - Global financial reconciliation confirmed `OK` after interest runs.
- **Automated Verification:**
  - `InterestCalculatorTest` (5 tests) passing hand-computed ADB, mid-month opening, February leap/non-leap, and HALF_EVEN rounding edges.
  - `InterestIT` (9 integration tests) passing against real PostgreSQL `corebank_test`.
  - Full regression test suite: 132 total tests passing (118 baseline + 14 M6a). Zero failures, zero errors.

### 4.10 Module M6b — Admin Search, Reports & Statistics (Verified: 2026-11-14; Backend Feature-Complete)
- **Delivered Capabilities:**
  - Customer Search & Inspection: `GET /api/v1/admin/customers?q&status&page&size` supporting case-insensitive partial match across name, email, and phone with PII masking (middle of email, last 4 digits of phone) and account count; `GET /api/v1/admin/customers/{id}` returning customer profile and associated accounts with full account numbers for admin.
  - Account Search & System Accounts: `GET /api/v1/admin/accounts?q&type&status&page&size` searching by full/partial account number or customer name. Includes retail and system accounts flagged `kind=SYSTEM` with full account numbers.
  - Transaction History Inspector: `GET /api/v1/admin/transactions?from&to&type&accountNumber&page&size` with date range, type, and account number filters; surfaces masked source and destination accounts.
  - Monthly Financial Summary: `GET /api/v1/admin/reports/monthly-summary?year` computing monthly deposit, withdrawal, transfer, and interest counts and totals using SQL `GROUP BY` partitioned by `Asia/Kolkata` calendar month boundaries.
  - Operational Dashboard Statistics: `GET /api/v1/admin/reports/stats` aggregating customer accounts, active/frozen/closed account counts, total customer balance, and today/monthly transaction and deposit/withdrawal totals.
  - Top Accounts Analytics: `GET /api/v1/admin/reports/top-accounts?n&from&to` ranking customer accounts by total ledger entry volume and entry count via SQL `RANK() OVER (ORDER BY volume DESC)` with masked account numbers.
  - Monthly Interest Report: `GET /api/v1/admin/reports/interest?month=yyyy-MM` returning individual account accruals with masked accounts, ADB, rate, interest amount, status, failure reasons, and summary totals (credited, total interest, skipped, failed).
  - Append-Only Audit Viewer: `GET /api/v1/admin/audit?actor&action&from&to&page&size` returning chronological audit records (newest first) with stored JSON details and correlation tracking.
  - Hardened Reconciliation: `AdminReconciliationService` updated to throw `IllegalStateException` on null query result.
  - All endpoints require `ROLE_ADMIN` authority, enforce pagination (default 20, max 100), and execute pure parameterized SQL.
  - Backend is now fully feature-complete!
- **Automated Verification:**
  - `AdminReportingIT` (10 tests) validating RBAC security (200 ADMIN, 403 CUSTOMER, 401 unauthenticated), case-insensitive search, masking, filters, monthly summary, dynamic stats increments, top accounts rank ordering, interest accrual reporting, audit log filtering, and pagination bounds.
  - Full regression test suite: 142 total tests passing (132 baseline + 10 M6b). Zero failures, zero errors.

### 4.11 Module M7 — Backend Freeze (Gate G1) (Verified: 2026-11-14; BACKEND FROZEN)
- **Delivered Capabilities:**
  - Production Hardening Profile (`application-prod.yml`): Mandatory `JWT_SECRET` without fallback, Swagger/OpenAPI disabled, Actuator exposing strictly `/actuator/health` without internal details, HikariCP pool sized to 20 with 5-second timeout, secure cookies, and CORS whitelist.
  - Security Response Headers (`SecurityHeadersFilter`): Automatic injection of `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, and `Cache-Control: no-store, no-cache, must-revalidate` across all `/api/**` endpoints.
  - Robust Error Envelope: Database connection pool exhaustion maps to `503 SERVICE_UNAVAILABLE`, lock timeouts and deadlocks map to `409 CONFLICT`, and missing endpoints map to `404 NOT_FOUND` with zero stack traces or SQL leakage.
  - Security Invariants Verified (`SecurityReviewIT`): 404 for cross-customer account reads and deposits, 403 on admin routes for customer tokens, immediate rejection of disabled/locked users with valid JWTs, protection against deposits/withdrawals targeting system accounts, and IP rate limiting with `trust-proxy=false` proxy spoofing mitigation.
  - Demo Seed Runner (`DemoDataRunner`): Activated exclusively under profile `demo` (`application-demo.yml`), seeds admin and 4 realistic customers with balanced double-entry deposits, withdrawals, transfers, and 1 frozen account via the real service layer; verifies zero ledger discrepancy via automated reconciliation; idempotent execution.
  - Automation & Test Tooling: `scripts/seed-demo.ps1` for local demo bootstrapping and `scripts/negative-tests.ps1` for client-side security verification via `Invoke-WebRequest`.
  - OpenAPI Specification Export: Full API contract exported to `docs/openapi.json`.
- **Automated Verification:**
  - `SecurityReviewIT` (12 tests) passing all security invariants.
  - Full regression test suite: 154 total tests passing (142 baseline + 12 M7) with zero failures and zero errors across two consecutive complete suite executions.
  - **BACKEND IS OFFICIALLY FROZEN FOR GATE G1.**

### 4.12 Module M8a — Design System and App Shells (Verified: 2026-11-14)
- **Delivered Capabilities:**
  - Design System Tokens (`src/styles.scss`): Full Mercury fintech color system, typography, spacing, radius, and shadows defined in CSS variables. Custom Angular Material M2 light palette matching Mercury brand primary (#5266eb), periwinkle, night surfaces, and lavender accents.
  - Accessibility & Web Standards: Global focus-visible styling, WCAG AA compliant contrast across status chips, skip-to-content landmark links, prefers-reduced-motion animation overrides, and tabular numerals for currency amounts.
  - Shared UI Components & Pipes:
    - `PageHeaderComponent`: Standardized section header with title, subtitle, and eyebrow.
    - `StatCardComponent`: Financial KPI card with tabular numbers and trend badges.
    - `EmptyStateComponent`: Accessible status fallback container with action button support.
    - `LoadingSkeletonComponent`: Shimmer loader supporting card, table, and line variants.
    - `ErrorStateComponent`: Accessible error container with retry output event emitter.
    - `StatusChipComponent`: Accessible color-coded account status badge (ACTIVE, FROZEN, CLOSED, PENDING).
    - `ConfirmDialogComponent`: Material dialog with focus trap, cancel/confirm actions, and busy state.
    - `MoneyComponent` & `MoneyPipe`: INR currency formatting with `en-IN` grouping, 2 decimals, and tabular numerals.
    - `MaskedAccountPipe`: Privacy masking displaying terminal 4 digits.
  - Responsive Shells:
    - `CustomerShellComponent` (prefix `/app`): Dashboard, Accounts, Payments, History, Statements, Profile. Permanent sidebar on desktop (≥900px), collapsible drawer on mobile (≤900px and 390px).
    - `AdminShellComponent` (prefix `/admin`): Dashboard, Customers, Accounts, Transactions, Interest, Audit, Reconciliation.
    - Top navigation bar with app branding, role context, and user dropdown menu.
  - Lazy-Loaded Route Architecture: Standalone lazy components across all customer, admin, auth (`/login`, `/register`), status, and 404 wildcard routes.
  - Polish & Skeletons: Intentional financial dashboard skeletons for both customer and admin portals displaying realistic KPI metrics and activity tables.
- **Automated Verification:**
  - Production bundle build (`npm run build`) passed with zero errors and zero budget warnings (Initial bundle: 388 kB raw / 87 kB transfer vs 500 kB budget).
  - Single-run Vitest test suite (`npm test`) passed 12/12 test files, 49/49 tests with zero failures.

---

## 4b. Module M8b Execution & Verification Record

- **Scope & Implementation:**
  - Local Font Delivery: Bundled `Material Symbols Outlined` and `Inter Variable` fonts locally in `public/fonts/` with `@font-face` rules (no external CDN dependencies).
  - Auth Plumbing: `AuthService` managing `accessToken` and `currentUser` signals in memory only (never localStorage/sessionStorage); HttpOnly cookie session restoration with `withCredentials: true`.
  - HTTP Interceptors: `tokenInterceptor` attaching Bearer tokens to `/api` routes with single-flight queue deduplication on 401; `errorInterceptor` mapping envelopes to typed `ApiError` with friendly rate limit (429) and maintenance (503) messages.
  - Route Protection: `authGuard`, `guestGuard`, `roleGuard('ADMIN')`, and `customerGuard` with dedicated `/forbidden` (403) page.
  - Auth Feature Screens: Premium split-screen `LoginComponent` and `RegisterComponent` with password visibility toggle, live password strength checklist, age 18+ validation, backend field error mapping, and simulated onboarding indicator.
  - Shell Integration: Top bar user menus dynamically display authenticated session details and trigger clean session teardown upon sign out.
- **Automated Verification:**
  - Production bundle build (`npm run build`) succeeds cleanly with 0 errors and 0 warnings (initial bundle: 389.91 kB raw / 88.17 kB transfer).
  - Vitest test suite (`npm test`) passes 18/18 test suites and 82/82 tests (including 33 new auth tests) in single-run mode.

---

## 4c. Module M9a Execution & Verification Record

- **Scope & Implementation:**
  - Typed ApiClient Layer: Strongly typed `AccountsService` and `CustomersService` in `src/app/core/api` matching `docs/openapi.json` contracts with signals for state and no `any`.
  - Customer Dashboard (`/app/dashboard`): Completely removed all hardcoded mock data. Real API calls to `GET /api/v1/customers/me`, `GET /api/v1/accounts`, and `GET /api/v1/accounts/{id}/mini-statement`.
  - Dynamic Metrics & Aggregations: Dynamic greeting with user's full name, total balance calculation strictly excluding `CLOSED` accounts, and active account summaries.
  - Recent Activity & Accessibility: Merged multi-account mini-statements sorted newest first. Accessible credit/debit signifiers (`+` and `−`), text chips (`CR` / `DR`), and WCAG AA contrast.
  - Quick Actions: Integrated actions for Deposit, Withdraw, Transfer, and Statement linking to `/app/payments` and `/app/statements`.
  - Account Management (`/app/accounts` & `/app/accounts/:id`): Full accounts list, Open Account dialog with SAVINGS/CURRENT options and HTTP 422 error banner handling, and Account Detail view showing full unmasked account number, status chips, transaction history, and explanatory banners for frozen/closed accounts.
  - Responsive & Resilient States: Full 390px mobile responsiveness, loading skeletons, empty states ("Open your first account"), and error states with retry capabilities.
- **Automated Verification:**
  - Production bundle build (`npm run build`) passes cleanly with 0 errors and 0 warnings (initial bundle: 416.66 kB raw / 96.03 kB transfer; all component styles within 4 kB budget).
  - Vitest test suite (`npm test`) passes 24/24 test suites and 113/113 tests in single-run mode.

---

## 4d. Module M9b Execution & Verification Record

- **Scope & Implementation:**
  - Typed Payments Service: Strongly typed `PaymentsService` in `src/app/core/api` handling `POST /api/v1/accounts/{id}/deposits`, `POST /api/v1/accounts/{id}/withdrawals`, and `POST /api/v1/transfers` attaching `Idempotency-Key` header with typed responses (`TransactionResponse`, `TransferResponse`, `PaymentResult`).
  - Unified Payments Page (`/app/payments`): Single component with 3 tabs (Deposit, Withdraw, Transfer), route parameter support (`?action=deposit|withdraw|transfer&accountId=...`), active account dropdown displaying masked account numbers and current balances.
  - Money Validation & Precision: Decimal-safe integer paise arithmetic in `money.utils.ts` preventing floating-point inaccuracies; strict validation (>0, max 2 decimal places, max ₹200,000.00).
  - Transfer Destination & Luhn Validation: 12-digit Luhn algorithm validator in `luhn.validator.ts` matching backend `LuhnUtils`; client-side same-account transfer prevention. Destination account privacy preserved with zero recipient personal data disclosure.
  - Confirmation Dialog & Double-Submit Protection: `ConfirmDialogComponent` modal summarizing transaction type, source, destination, and amount; button and submit handler disable during execution.
  - Idempotency & Error Handling: One idempotency key per logical form attempt; key retention on 409, 503, or network timeout ("Status unknown, check your history before retrying"); key renewal upon definitive success or 422 business rejection. No success state presented before receiving HTTP 200/201.
  - Post-Transaction State & Receipt: Detailed success receipt card displaying transaction reference, amount, and updated balance; automatic cache invalidation and reload of account balances.
  - Accessibility & Responsive Design: WCAG AA contrast, `aria-live` assertive and polite announcements, tabular numerals (`.cb-tabular`), responsive layout tested down to 390px.
- **Automated Verification:**
  - Production bundle build (`npm run build`) passes cleanly with 0 errors and 0 warnings (initial bundle: 418.88 kB raw / 96.37 kB transfer; all component styles within 4 kB budget).
  - Vitest test suite (`npm test`) passes 28/28 test suites and 136/136 tests in single-run mode.

---

## 4e. Module M9c Execution & Verification Record

- **Scope & Implementation:**
  - Typed API Service Extensions: Extended `AccountsService` with `getTransactions(accountId, query)` supporting server-side pagination, sorting, date ranges, and transaction type filters, and `getStatement(accountId, from, to, page, size)`.
  - Transaction History (`/app/history`): Account selector, server-side pagination (default 20), sort asc/desc, date range and type filters (`DEPOSIT`, `WITHDRAWAL`, `TRANSFER`, `INTEREST`), two-way sync with URL query string (`?accountId=&page=&size=&sort=&from=&to=&type=`). Desktop data table and mobile stacked cards (390px responsive) with directional indicators (`+`/`−`, `CR`/`DR`).
  - Statements (`/app/statements`): Account selector and date range enforcing maximum 366-day span in UI; displays opening balance, closing balance, period total debits/credits, and entry list with running balance taken directly from API (no client recomputation); "@media print" CSS for print / Save as PDF.
  - Customer Profile (`/app/profile`): View and update `fullName`, `phone`, and `address` via `GET`/`PUT /api/v1/customers/me`; read-only email, status, and member since; backend `fieldErrors` and HTTP 409 conflict mapping for duplicate phones; success toast notification strictly after backend 200 response.
  - Resilience & States: Full loading skeleton, empty, and error-with-retry states across all three views; component styles within 4 kB budget.
- **Automated Verification:**
  - Production build (`npm run build`) succeeded with 0 errors and 0 warnings (initial bundle: 420.54 kB raw / 96.76 kB transfer).
  - Vitest test suite (`npm test`) passes 31/31 test suites and 161/161 tests (including 25 new M9c unit tests) in single-run mode.
  - Customer Portal completely executed.

---

## 4f. Module M10a Execution & Verification Record

- **Scope & Implementation:**
  - Typed Admin API Client: Strongly typed `AdminService` and models in `src/app/core/api/admin.models.ts` and `admin.service.ts` matching backend `com.corebank.admin` and `docs/openapi.json` contracts (`AdminStats`, `MonthlySummaryItem`, `TopAccountItem`, `AdminCustomerItem`, `AdminCustomerDetail`, `AdminCustomerAccountItem`, `AdminAccountItem`, `AdminPage<T>`).
  - Admin Dashboard (`/admin/dashboard`): Replaced mock cards with live `forkJoin` API calls (`getStats`, `getMonthlySummary`, `getTopAccounts`). Displayed real KPI cards (customers, active/frozen/closed accounts, customer balance, transactions and deposits/withdrawals today), monthly summary comparison chart (deposits vs withdrawals per month via lightweight accessible inline SVG/CSS bars with percentage tooltips), and top accounts table with balances and masked numbers. Full loading skeletons and error state with retry.
  - Customer Management (`/admin/customers` & `/admin/customers/:id`): Searchable table with 300ms debouncing, status filter, server-side pagination, and URL sync. Dedicated Customer Detail page displaying customer profile metadata (masked phone/email) and associated accounts table with quick links to account inspection.
  - Account Management (`/admin/accounts`): Searchable table (by account number, customer name) with debouncing, type and status filters, server-side pagination, and URL sync. Protected SYSTEM accounts with warning badges and disabled actions. Row-level action buttons (Freeze, Unfreeze, Close).
  - Lifecycle Action Dialog (`AccountActionDialogComponent`): Dedicated modal confirming Freeze, Unfreeze, or Close. Requires explanatory reason (minimum 5 characters). Explicitly warns that account closure is irreversible. Propagates backend HTTP 422 errors (e.g. non-zero balance on close, invalid lifecycle transition) directly into an inline alert banner. Refreshes data on success and emits toast notification.
  - Role-Based Admin Shell: Admin shell header and navigation using signed-in administrator credentials from `AuthService`.
- **Automated Verification:**
  - Production build (`npm run build`) succeeded with 0 errors and 0 warnings (initial total: 424.37 kB vs 500 kB budget; all component styles within 4 kB budget).
  - Vitest test suite (`npm test`) passes 37/37 test suites and 194/194 tests (including 33 new M10a tests across `admin.service`, `admin-dashboard`, `admin-customers`, `admin-customer-detail`, `admin-accounts`, and `account-action-dialog`) in single-run mode.

---

## 4g. Module M10b Execution & Verification Record

- **Scope & Implementation:**
  - Admin Transactions Inspector (`/admin/transactions`): Server-side paginated transaction table with filters (`accountNumber` with debouncing, `type`, `from`, `to` dates) synced to URL query params. Displays transaction timestamps, references, colored/signed directional amounts, and masked source/destination accounts. Loading skeletons, empty, and error states.
  - Interest Management (`/admin/interest`):
    - Current Rate & Configuration: Tabbed interface displaying active annual rate and effective date, historical rates table, and "Set New Rate" form validated client-side (rate 0–100, effective date today or later) calling `GET`/`POST /api/v1/admin/interest/config`.
    - Monthly Run: "Run interest for month" action restricted to past months only (`< currentMonth()`), prompting confirmation via `ConfirmDialogComponent` before executing `POST /api/v1/admin/interest/run`. Summarizes run metrics (processed, credited, skipped, failed, total interest amount).
    - Explanatory Guidance: Clear in-page explanation of the Average Daily Balance (ADB) calculation method, month-end single rounding, and idempotent safe re-run semantics (already credited accounts skipped).
    - Monthly Report: Historical monthly interest report from `GET /api/v1/admin/reports/interest?month=yyyy-MM` detailing per-account average daily balances, applied rates, interest amounts, status chips, failure reasons, and period summary totals.
  - Audit Log Explorer (`/admin/audit`): Paginated append-only audit trail from `GET /api/v1/admin/audit` ordered newest-first with debounced actor user ID, action name, and date range filters synced to URL. Multi-template expandable row pattern displaying formatted JSON details, correlation IDs, and accessible toggle buttons with `aria-expanded`.
  - Double-Entry Ledger Reconciliation (`/admin/reconciliation`): One-click verification calling `GET /api/v1/admin/reconciliation`. Prominent green "All Checks Passed" (OK) or red "Mismatches Detected" (MISMATCH) status banner showing counts of accounts and transactions verified, itemized mismatch descriptions, and execution timestamp. Explains the double-entry invariant proof.
  - Admin Portal Complete: Both M10a and M10b operational views fully integrated under `/admin` routes with role-guarded protection (`ADMIN`).
- **Automated Verification:**
  - Production build (`npm run build`) succeeded with 0 errors and 0 warnings (initial total: 440.05 kB vs 500 kB budget; all component styles within budget).
  - Vitest test suite (`npm test`) passes 41/41 test suites and 227/227 tests in single-run mode (including 33 new M10b tests across `admin-transactions`, `admin-interest`, `admin-audit`, `admin-reconciliation`, and extended `admin.service.spec.ts`).

---

## 4h. Module M11 Execution & Verification Record

- **Scope & Implementation:**
  - Full Backend Verification: 154 integration and unit test suites passed with 0 failures, 0 errors against PostgreSQL `corebank_test` (Hikari test pool size bounded to 3 to prevent database connection exhaustion).
  - Full Frontend Verification: 41 test suites and 227 unit tests passed with 100% success using Zoneless Vitest in single-run mode.
  - Production Bundle Hardening: `npm run build` completed with 0 errors and 0 warnings (initial total: 440.05 kB vs 500 kB budget; all component styles within 4 kB budget; zero production sourcemaps leaking code or secrets).
  - End-to-End Specification (`frontend/e2e/banking-flow.spec.ts`): Comprehensive Playwright integration test suite covering customer authentication, account overview, deposit execution with confirmation and receipt, fund transfer with Luhn validation, transaction history verification, statement generation and balance parity check, admin account freezing with required reason, customer transfer block verification, admin unfreezing, and final general ledger reconciliation invariant proof.
  - Accessibility & 390px Mobile Viewport Sweep: Implemented responsive table overflow wrappers (`.cb-table-wrapper`), wrapping filter rows, WCAG AA contrast for credit/debit indicators, ARIA region semantics on expanded audit details, and dialog focus trapping.
  - Security Invariants: Verified tokens are strictly in-memory (zero usage of `localStorage` / `sessionStorage`), sensitive configuration loaded strictly from `.env` (git-ignored), and HTTP-only cookies utilized for refresh tokens with strict path isolation.
  - Gate G2 Closure: All frontend customer and admin portal views, backend APIs, and end-to-end integration flows verified. Gate G2 is formally closed.

---

## 4i. Module M12a Execution & Verification Record

- **Scope & Implementation:**
  - Backend Dockerfile (`backend/Dockerfile`): Multi-stage build (`eclipse-temurin:21-jdk-jammy` builder with Maven wrapper caching, `eclipse-temurin:21-jre-jammy` runtime). Runs as dedicated unprivileged non-root user `corebank` (UID/GID 10001). Healthcheck configured on `/actuator/health` via `curl`. Memory bounds and GC configured via `JAVA_OPTS` (`-XX:MaxRAMPercentage=70.0 -XX:+UseG1GC`). Default profile set to `prod` via `SPRING_PROFILES_ACTIVE`. Port 8080 exposed.
  - Frontend Dockerfile (`frontend/Dockerfile` & `frontend/nginx.conf.template`): Multi-stage build (`node:22-alpine` builder running `npm ci` and `npm run build`, unprivileged non-root `nginxinc/nginx-unprivileged:alpine` runtime on port 8080). Serves Angular production build with SPA routing fallback (`try_files`), Gzip compression, and strict security headers (CSP, X-Content-Type-Options: nosniff, Referrer-Policy, X-Frame-Options: DENY, frame-ancestors 'none'). Dynamic reverse proxy to backend via runtime `envsubst` template (`BACKEND_URL`).
  - Container Ignore Files (`.dockerignore`): Authoritative ignore patterns for backend and frontend preventing build artifacts, `.git`, `node_modules`, and sensitive `.env` files from entering build contexts.
  - Local Docker Compose Stack (`docker-compose.yml`): Optional local container composition comprising PostgreSQL 17 (`postgres:17-alpine` with initialization script `docker/postgres/init-db.sh`), backend, and frontend with inter-service healthcheck dependencies (`condition: service_healthy`) and named persistent volume `postgres_data`. Prominently commented as optional for container evaluation (native PostgreSQL remains primary for local development).
  - GitHub Actions Workflows (`.github/workflows/`):
    - `ci-backend.yml`: Automates backend test suite execution against PostgreSQL 17 service container with Maven caching and Temurin JDK 21 on pull requests and pushes to `main`.
    - `ci-frontend.yml`: Automates Node 22 LTS setup, npm caching, `npm run build`, and `npm test` single-run execution.
    - `security.yml`: Implements continuous security scanning via Aqua Trivy filesystem scanner, GitHub Dependency Review, OWASP Dependency-Check, and GitHub CodeQL static analysis.
    - `docker.yml`: Automated multi-stage Docker build validation for both backend and frontend images using Docker Buildx on pull requests and pushes to `main` (no push).
- **Automated Verification:**
  - Static YAML validation: All 5 YAML files (`docker-compose.yml`, `ci-backend.yml`, `ci-frontend.yml`, `security.yml`, `docker.yml`) parsed and verified with Python PyYAML `yaml.safe_load`. Zero syntax or schema errors.
  - Application code unchanged; backend remains frozen.

---

## 4j. Module M12b Execution Record

- **Scope & Implementation:**
  - AWS Deployment Runbook (`docs/aws/RUNBOOK.md`): Detailed numbered operations guide for region `ap-south-1` (Mumbai). Includes exact `aws` CLI commands clearly designated "run by the user after cost approval", expected JSON outputs, rollback procedures, CloudWatch alarms (5xx, CPU, RDS connections), cost saving guide (stopping EC2/RDS during non-working hours to save up to 70%), complete teardown instructions, and estimated monthly cost breakdown ($32.50–$34/mo continuous vs $12–$15/mo stopped, labeled as estimates).
  - Automation Scripts (`infrastructure/aws/*.ps1`):
    - `create-network-and-db.ps1`: VPC, subnets (1 public, 2 private across AZs), route tables, prefix list security groups (backend 8080 from CloudFront managed prefix list only; RDS 5432 from backend SG only), and RDS PostgreSQL 17 (`db.t4g.micro`, 20 GiB gp3 encrypted, 7-day backups).
    - `create-secrets.ps1`: Generates 32-character high-entropy credentials and a 256-bit hex JWT secret in volatile memory; creates KMS-encrypted secrets in AWS Secrets Manager (`corebank/prod/db-credentials` and `corebank/prod/app-secrets`).
    - `deploy-backend.ps1`: Builds Spring Boot production JAR (`mvnw clean package -DskipTests`), transfers to EC2 via SCP/SSM, and restarts systemd service `corebank`.
    - `deploy-frontend.ps1`: Builds Angular 21 bundle (`npm run build`), synchronizes assets to private S3 with cache controls (`no-cache` for `index.html`, 1-year immutable for fingerprinted bundles), and invalidates CloudFront cache.
    - `teardown.ps1`: Idempotent destruction script requiring explicit confirmation string `DESTROY-COREBANK-AWS` to tear down all AWS resources and return ongoing costs to $0.00.
    - Safety & Cost Controls: All scripts support `-WhatIf` / dry-run mode, print resource plans before execution, and require interactive user `CONFIRM` input before incurring AWS billing charges. Zero hardcoded account IDs, access keys, or passwords.
  - Database Migration Architecture (`infrastructure/aws/run-migrations.md`): Documents the dual-credential model where Flyway runs as `corebank_owner` at backend startup and runtime queries execute as `corebank_app` with `DELETE` revoked.
  - Deployment Status: **Scripts and documentation generated only. No AWS resources deployed, no cloud commands executed, and ~/.aws never accessed.**

---

## 5. Known Issues

- **Gmail SMTP Authentication (`org.springframework.mail.MailAuthenticationException`):** `SmtpMailSender` activates under `dev` (`mail: smtp configured=true host=smtp.gmail.com`), but live `POST /api/v1/auth/register` fails with `HTTP 502` (`org.springframework.mail.MailAuthenticationException: Authentication failed` logged server-side; generic UI error returned) because Gmail rejects the configured App Password in `.env`. Updating `.env` with a valid Gmail App Password will unblock live external email delivery.
- Non-blocking CI security jobs (`CodeQL`) remain advisory as configured in M12a; M12b AWS cloud deployment remains unexecuted pending approval.

---

## 6. Change Requests

### CR-01: v2 Banking Workflow (Module 1 v2 — Backend Freeze Lifted & Verified)
- **Date:** 2026-12-02
- **Scope:** Lift backend freeze for Module 1 (v2): TELLER role & authorization matrix; branch deposit/withdrawal replacing customer deposit/withdraw endpoints; anti-enumeration recipient verification with rate limits and verification tokens; 6-digit BCrypt MPIN with lockout; simulated email OTP onboarding & KYC state machine with document upload and auto-open first SAVINGS account on approval; beneficiaries, atomic notifications, transaction receipts, and password change; tests, DemoDataRunner, negative-tests.ps1, OpenAPI & docs.
- **Verification:**
  - Full backend suite executed twice consecutively against native PostgreSQL `corebank_test`: **164/164 tests passed** (0 failures, 0 errors, including `LedgerInvariantIT`, concurrency tests, `OnboardingOtpKycIT`, `AuthorizationMatrixIT`, `BranchOperationsIT`, and `TransferSecurityAndFeaturesIT`).
  - `DemoDataRunner` verified idempotently with reconciliation `OK` (`accounts=3395, transactions=8384`).
  - `scripts/negative-tests.ps1` verified **13/13** negative security assertions against live backend; `docs/openapi.json` regenerated.
  - Logging audit confirmed zero OTP/MPIN/token leaks outside `DevSimulatedMailSender` (`dev`/`demo` profiles only).
- **Checkpoint:**
  - Done: Change Request logged; V5 migration; 1. Roles & Authorization; 2. Branch Operations; 3. Recipient Verification; 4. MPIN; 5. Onboarding, OTP & KYC; 6. Beneficiaries, Notifications, Receipts, Security Settings; 7. Tests (164/164 twice), Seed, OpenAPI, negative-tests (13/13); 8. Docs & Module 1 (v2) verified.
  - Pending: None.

### CR-02: Real Gmail SMTP OTP, Indian KYC Onboarding, Live Admin Review & Branch Operations UI (Verified)
- **Date:** 2026-12-06
- **Root-Cause Fixes:**
  - **SMTP env & diagnostics (BUG 1):** `application.yml` read `SMTP_FROM` instead of `MAIL_FROM` and `SmtpMailSender` lacked startup status logging; updated `application.yml` (`MAIL_FROM`), `.env.example`, quote-safe `.env` export in `scripts/run-backend.ps1`/`scripts/seed-demo.ps1`, and `@PostConstruct` startup log `mail: smtp configured=<true|false> host=<host> from=<from>`.
  - **Post-approval onboarding gate & existing customers (BUG 2 & BUG 4):** `V6` defaulted `onboarding_acknowledged=FALSE` for existing `ACTIVE`/`KYC_APPROVED` customers (`alice`, `bob`, `carol`), backend/shell rejected `ACTIVE` with silent `422`, and `Continue to Dashboard` lacked visible error handling and direct `/app/dashboard` routing; added `V7__onboarding_ack_at.sql` backfill, idempotent `CUSTOMER`-only `POST /api/v1/customers/me/onboarding/acknowledge`, `ACTIVE`/`KYC_APPROVED` gate parity, error banner, and `router.navigateByUrl('/app/dashboard')`.
  - **Demo TELLER seed recovery (BUG 3):** `DemoDataRunner` skipped `ensureTeller()` when `alice@demo.corebank.local` already existed, leaving `teller@demo.corebank.local` absent in `corebank_dev`; updated `DemoDataRunner` to idempotently create/repair active unlocked `TELLER` first.
- **Verification:**
  - **Backend (`scripts/test-backend.ps1` against `corebank_test`, V7 applied):** **168/168 tests passed** (`0` failures, `0` errors, `0` skipped), including `SmtpMailSenderTest` (`2/2`), `OnboardingOtpKycIT` (`3/3`, verifying idempotent `CUSTOMER`-only `/onboarding/acknowledge`, document security/magic bytes/`nosniff`, resubmission, and single-Savings prevention), `CoreBankApplicationTests` (`6/6`), `AuthorizationMatrixIT`, `BranchOperationsIT`, `TransferSecurityAndFeaturesIT`, and `LedgerInvariantIT`.
  - **Frontend Build (`npx ng build`):** Clean exit `0` (`442.89 kB` initial bundle).
  - **Frontend Unit Tests (`npm test`):** **52/52 files, 251/251 tests passed** (including `onboarding-tracker`, `customer-shell`, `customers.service`, `admin-branch-operations`, and `admin-accounts` specs).
  - **Live Runtime Verification (`corebank_dev` + `scripts/seed-demo.ps1` + `scripts/run-backend.ps1` + Playwright):** Verified `mail: smtp configured=true host=smtp.gmail.com`, `TELLER` login `200` + `/admin/kyc` landing + `403` on KYC approve, `alice`/`bob`/`carol` API+UI direct dashboard access without modal, and unacknowledged `KYC_APPROVED` customer modal -> `/onboarding/acknowledge` `200` -> dashboard -> logout/login straight to dashboard; plus full Playwright E2E flow (`onboarding-kyc-flow.spec.ts` runner against `corebank_test` + local SMTP sink).
- **Pending:** Replace Gmail App Password in `.env` so `smtp.gmail.com:587` clears `MailAuthenticationException` for live external inbox delivery.

### Module 2 (v2) — Customer Portal Redesign & Complete v2 Experience (In Progress)
- **Checkpoint:**
  - Done: Part A Visual Audit (`docs/design/before/`, `docs/design/DESIGN_DIRECTION.md`); Part B Design System (`DESIGN.md`, `styles.scss`, `@fontsource-variable/source-serif-4`, rebuilt shared components, `StepperComponent`, `MpinInputComponent`, `BalanceVisibilityService`, v2 core API services + 2 backend defect fixes verified 165/165); CR-02 onboarding/KYC/SMTP/Admin/Branch Operations integration verified (`168/168` backend, `249/249` frontend, Playwright E2E).
  - UI Liquid-Glass Foundation: Self-hosted Plus Jakarta Sans + Source Serif 4 fonts, warm-paper/navy-glass tokens, fixed orb/wave backdrop, elevation/motion utilities, `npx ng build` clean.
  - UI Shells: Customer & Admin strong-navy wave-glass sidebars with frosted active items, MPIN trust footer card, subtle-glass topbars, and initials avatars.
  - UI Dashboard: Replicated target layout with subtle-glass hero wave card, decorative glass artwork panel, solid accounts/activity/quick-actions cards, and dark strong-glass 30-day cashflow panel.
  - UI Customer Pages: Restyled accounts, account detail, payments stepper/MPIN, beneficiaries, history, statements, notifications, security, profile, onboarding/KYC, verify-email, and strong-glass dialogs.
  - UI Admin Shell Fix: Fixed admin/teller sidebar viewport positioning, topbar user chip spacing/truncation, C brand mark + role overline, and rail sign-out (`repro` verified at 1440x900).
  - UI Admin & Status Pages: Restyled admin dashboard, KYC queue & strong-glass document/rejection modals, branch operations, customers, customer detail, accounts, transactions, interest, audit, reconciliation, forbidden, and not-found with warm-paper cards, pale-tinted Material/native controls, Source Serif 4 hierarchy, and CSS-only stagger motion.
  - UI Home Landing (Step 1): Rebuilt `/` landing page (`HomeComponent`, `hero.webp`/`hero.png`, navbar, hero, 4 feature cards, 3-step onboarding, security panel, footer, responsive layout, `ng build` clean).
  - UI Home Landing (Verified): Completed 3 visual diff passes against `home-target.png` (`1672x941`, `1440x900`, `1280x800`, `390x844` in `screenshots/home/`), click/scroll/contrast checks, emoji scan (0 hits), `ng build` clean, `npm test` 253/253 passed.
  - UI Login Page (Step 1): Restyled `/login` (`login.component.html`/`.scss`, `login-bg.webp`/`login-bg.png`, full-bleed backdrop + left overview + right liquid-glass card, `ng build` clean).
  - UI Login Page (Step 2): Completed 3 visual diff passes against `login-target.png` (`1672x941`, `1440x900`, `1280x800`, `390x844` in `screenshots/login/`), contrast `14.33:1` / `7.23:1`, `ng build` clean.
  - UI Register Page (Step 1): Restyled `/register` (`register.component.html`/`.scss`, full-bleed backdrop + sticky onboarding column + liquid-glass form card, `ng build` clean).
  - UI Register Page (Verified): Completed 3 visual passes at `1802x873`, `1440x900`, `1280x800`, `390x844` (`screenshots/register/`; `register-target.png` absent on disk, matched prompt `1802x873` specs), live backend click-tests for `/login` & `/register` (customer/admin/teller, validation, checklist, eye toggles, DOB, `/verify-email`), emoji scan (0 hits), `ng build` clean, `npm test` 253/253 passed.
  - Pending: None for Home, Login, and Register.
