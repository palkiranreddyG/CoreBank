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

---

## 8. Module M4b — Account Transfers & Concurrency Invariants

Module M4b expands double-entry ledger operations to customer-to-customer fund transfers:
1. **Transfer Lifecycle:** A transfer moves funds from a source account to a destination account identified by account number. Within a single `@Transactional` boundary, the engine verifies ownership, confirms both accounts are `ACTIVE`, checks that source balance covers the transfer amount, posts double-entry legs (debit sender, credit recipient), updates both account balances, and returns the response with destination account privacy masking (`****1234`).
2. **Deterministic Ordered Locking:** Unlike cash deposits (which always involve system account `000000000001`), peer-to-peer transfers involve arbitrary pairs of accounts. If Account 10 transfers to Account 20 while Account 20 transfers to Account 10 concurrently, acquiring locks in request order (`10->20` vs `20->10`) creates a classic cyclic wait deadlock. CoreBank enforces ascending ID row locking: `SELECT ... FOR UPDATE` is strictly executed in `min(id1, id2)` order followed by `max(id1, id2)`. This global total ordering guarantees that transactions always acquire locks in the same sequence, making deadlocks mathematically impossible.
3. **Automated Concurrency Invariant Testing:** Financial systems must verify invariants under randomized concurrent load. `LedgerInvariantIT` executes 100+ random concurrent operations (deposits, withdrawals, transfers) across multiple accounts and verifies that: (a) for every account, recorded balance equals `SUM(CREDIT) - SUM(DEBIT)`; (b) no customer account ever drops below zero; (c) for every transaction, total debits equal total credits.

---

## 9. Module M5 — Window Functions & Financial Reconciliation

Module M5 introduces historical transaction querying, statement generation, and system-wide audit reconciliation:
1. **Window Functions for Statements:** In SQL, `SUM(...) OVER (PARTITION BY ... ORDER BY ...)` computes cumulative running totals. A critical architectural requirement in banking statements is that running balances must not be broken by date range filters or pagination. If date filtering (`WHERE posted_at >= ?`) occurred before the window calculation, previous transactions would be excluded, resetting the running balance to start at the first filtered entry. CoreBank computes the window function across the account's **entire history** in an inner query (CTE) and then filters by date and applies `LIMIT / OFFSET` in the outer query, ensuring that pagination on page 2 never resets the running balance.
2. **Composite Single-Pass Reconciliation:** CoreBank implements an automated, read-only reconciliation routine (`GET /api/v1/admin/reconciliation`) for administrators. In a single composite SQL query utilizing Common Table Expressions, it inspects three fundamental financial invariants simultaneously:
   - **Account Integrity:** For every account in the system (customer and system accounts), `accounts.balance == SUM(CREDIT) - SUM(DEBIT)`.
   - **Transaction Integrity:** For every transaction, `SUM(DEBIT) == SUM(CREDIT) == transactions.amount`.
   - **Conservation of Money:** The global sum of all account balances in the entire bank equals zero (`SUM(balance) == 0`).
   Any deviation is surfaced as a mismatch and recorded in `audit_logs` for compliance inspection.

---

## 10. Module M6a — Monthly Average Daily Balance Interest Job

Module M6a implements monthly interest calculation and automated double-entry credit posting:
1. **Average Daily Balance (ADB) vs Minimum Balance:** Modern retail banking does not award interest on a single snapshot (e.g. month-end balance) because that incentivizes customers to deposit right before the snapshot date and withdraw immediately after. Instead, interest accrues on daily end-of-day balances over the calendar month in the local business zone (`Asia/Kolkata`). Days with no ledger entries carry forward the previous day's closing balance.
2. **Preventing Premature Rounding:** Rounding each day's interest individually produces cumulative penny drift. In CoreBank, daily interest $\frac{\text{balance} \times \text{rate}}{36500}$ is accumulated at full precision (`MathContext.DECIMAL128`), and the monthly sum is rounded **ONCE** to 2 decimal places using bankers' rounding (`RoundingMode.HALF_EVEN`).
3. **Transaction Isolation & Failure Resilience:** Every account is evaluated and posted in its own transaction (`Propagation.REQUIRES_NEW`). If one account fails (e.g. lock timeout), its failure is isolated and stored as a `FAILED` accrual in a separate transaction, while remaining accounts continue processing uninterrupted. The next run retries failed accruals without re-crediting already settled accounts.
4. **Deterministic Reference & Double-Entry Leg:** Interest is credited via standard double-entry ledger entries: `DEBIT INTEREST_EXPENSE (000000000002)` and `CREDIT <savings_account>` with deterministic transaction reference `INT-<accountId>-<yyyyMM>`, preserving the global sum of balances at zero.

---

## 11. Module M6b — Administrative Search, Reports & Analytics

Module M6b delivers comprehensive administrative observability, search capabilities, financial reports, and audit trail inspection:
1. **PII Masking at the Repository Layer:** Financial regulations and privacy standards require masking customer PII (email, phone, account numbers) when surfaced in administrative list queries. CoreBank masks the middle of email addresses (`c***r@domain.com`), masks phone numbers preserving only the last 4 digits (`******3210`), and masks account numbers (`********1234`) while maintaining full 12-digit account numbers for verified account inspection.
2. **Business Zone-Aware Temporal Aggregations:** Reports such as monthly financial summaries and dashboard statistics evaluate month boundaries and "today" transactions in the local business zone (`Asia/Kolkata`) rather than UTC. This guarantees accurate financial period boundaries regardless of server clock configurations.
3. **Analytical Window Functions for Ranking:** The top-accounts report uses standard SQL `RANK() OVER (ORDER BY volume DESC)` over customer ledger entries to rank accounts by total financial volume and entry counts, cleanly handling ties and pagination limits (default 10, capped at 50).
4. **Audit Immutability & Parameterized SQL:** All search and reporting endpoints execute pure parameterized SQL via `JdbcTemplate` to eliminate SQL injection vectors. The audit log viewer surfaces append-only audit events ordered newest first with intact JSON metadata.

---

## 12. Module M7 — Backend Freeze & Production Hardening (Gate G1)

Module M7 prepares the backend monolith for production readiness and locks down all API contracts prior to frontend development:
1. **Production Hardening Profile:** In production, no insecure defaults are permitted. If `JWT_SECRET` is unset or below 256 bits, startup terminates immediately. Public Swagger/OpenAPI documentation is disabled, Actuator exposes only health status, and HikariCP connection pools are bounded (maximum 20 connections, 5-second acquisition timeout).
2. **Security Headers & Information Leakage:** Every API response attaches defensive headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`). Error responses never contain stack traces or raw SQL exceptions; internal connection timeouts map to `503 SERVICE_UNAVAILABLE` and lock deadlocks map to `409 CONFLICT`.
3. **Defense Against IP Spoofing:** Rate limiters on sensitive auth endpoints ignore `X-Forwarded-For` unless explicit proxy trust is enabled (`corebank.security.trust-proxy=true`), thwarting rate limit bypass attacks.
4. **Demo Data Generation & Financial Invariants:** A specialized runner (`DemoDataRunner`) seeds realistic test accounts and balanced transactions through the actual domain service layer, verifying that global bank reconciliation remains `OK`.
5. **Contract Freezing:** The OpenAPI specification is permanently committed (`docs/openapi.json`), freezing all request and response contracts before frontend development begins.

---

## 13. Module M8a — Design System, Shared Components & App Shells

Module M8a establishes the frontend architectural foundation, design tokens, shared reusable components, and responsive app shells:
1. **Design System & Token Alignment:** Rather than relying on generic Material defaults, CoreBank adopts a calm, nocturnal fintech visual language (Mercury `DESIGN.md`). CSS custom properties define brand colors, surface tones (night canvas vs light product surfaces), typography levels, spacing scales, and border radii. Angular Material components (buttons, cards, chips, dialogs, sidenavs) are custom-themed to these exact variables.
2. **Structure of App Shells:** The user experience is separated into two primary shells:
   - **Customer Shell (`/app`):** Tailored for banking customers with access to Dashboard, Accounts, Payments, History, Statements, and Profile.
   - **Admin Shell (`/admin`):** Tailored for bank operators with access to Dashboard, Customers, Accounts, Transactions, Interest, Audit, and Reconciliation.
   Both shells share a common architectural pattern: a top bar for institutional branding and account profile controls, and a responsive navigation sidebar that functions as a permanent drawer on desktop (≥900px) and smoothly transitions into a collapsible touch-friendly drawer on mobile viewports (≤900px and 390px). Semantic HTML landmarks (`<nav>`, `<header>`, `<main id="main-content">`) and skip-to-content links ensure full keyboard navigation and screen reader accessibility.
3. **Shared Components & Accessibility (WCAG AA):**
   - `MoneyComponent` and `MoneyPipe`: Format monetary values in Indian Rupees (INR) using `Intl.NumberFormat` with Indian numbering grouping (lakhs/crores), always 2 decimal places, and tabular numerals (`font-variant-numeric: tabular-nums`) so numbers align vertically in tables.
   - `MaskedAccountPipe`: Protects customer privacy by masking account numbers except the terminal 4 digits (`••••••••8012`).
   - `StatusChipComponent`: Accessible color-coded chips for account states (`ACTIVE`, `FROZEN`, `CLOSED`, `PENDING`) with high-contrast text and dot indicators that don't rely solely on color.
   - `StatCardComponent`, `EmptyStateComponent`, `LoadingSkeletonComponent`, `ErrorStateComponent`, and `ConfirmDialogComponent`: Provide unified states across the application with focus trapping, retry outputs, and reduced-motion animation respect.
4. **Why Lazy Loading Matters in Banking:** In an enterprise banking application, loading all administrative inspection tools, charts, and customer payment workflows in a single monolithic initial JavaScript bundle drastically degrades performance on low-end devices and slow mobile connections. By organizing routes with Angular's `loadComponent` dynamic imports, CoreBank keeps the initial bundle under 390 kB raw (87 kB transfer), deferring heavy feature modules until the user actually navigates to them.

---

## 14. Module M8b — Customer Authentication, In-Memory Security & Route Protection

Module M8b builds the authentication plumbing, in-memory credential storage, HTTP interception pipelines, and route guards for CoreBank:
1. **In-Memory Access Tokens vs LocalStorage Vulnerabilities:** Storing JWT tokens in `localStorage` or `sessionStorage` exposes financial applications to Cross-Site Scripting (XSS) attacks, as any rogue script can extract persistent tokens. CoreBank maintains short-lived access tokens exclusively in memory (`signal<string | null>`). Session continuity is maintained via an `HttpOnly`, `SameSite=Lax` refresh cookie managed directly by the browser with `withCredentials: true`.
2. **Silent Session Bootstrapping & Branded Splash:** On application launch, an `APP_INITIALIZER` silently dispatches `POST /api/v1/auth/refresh`. If a valid refresh cookie exists, the user's access token and profile are restored into memory before route guards evaluate. During this check, a high-performance branded CSS splash screen displays seamlessly.
3. **Single-Flight 401 Queue Deduplication:** When multiple parallel requests (e.g., account summaries, recent transactions, notifications) encounter a 401 Unauthorized simultaneously, firing multiple refresh requests causes race conditions and refresh token rotation invalidations. CoreBank uses a single-flight mutex (`BehaviorSubject` queue): only the first 401 triggers `POST /api/v1/auth/refresh`, while concurrent calls queue and automatically replay once the new token is acquired.
4. **Defensive Route Guards:**
   - `authGuard`: Redirects unauthenticated users to `/login?returnUrl=...`.
   - `guestGuard`: Prevents already logged-in users from accessing `/login` or `/register`, routing them directly to their appropriate dashboard.
   - `roleGuard('ADMIN')`: Protects backoffice consoles, directing non-admin users to a dedicated 403 Forbidden page.
   - `customerGuard`: Ensures admin users visiting `/app` are redirected to `/admin/dashboard`.
5. **Form Ergonomics & Live Policy Feedback:** The registration workflow provides live visual feedback for bank password requirements (minimum 10 characters, mixed case, and numeric digits) and enforces 18+ age restrictions client-side while mapping backend validation envelopes to individual form controls.

---

## 15. Module M9a — Customer Dashboard, Accounts & Frontend API Data Flow

Module M9a connects the customer-facing Angular frontend to the verified CoreBank backend via a strongly typed API client layer:
1. **Frontend Architecture & Data Flow (`Component -> Service -> Interceptor -> API`):**
   - **Component Layer:** Standalone components (`CustomerDashboardComponent`, `CustomerAccountsComponent`, `AccountDetailComponent`, `OpenAccountDialogComponent`) consume fine-grained reactive Angular signals (`signal`, `computed`). They contain no hardcoded mock or sample data and render deterministic UI states: loading skeletons, empty states with clear calls-to-action ("Open your first account"), and error states with automatic retry hooks.
   - **Service Layer (`src/app/core/api`):** `AccountsService` and `CustomersService` encapsulate all REST interactions against `/api/v1/accounts` and `/api/v1/customers/me`. State signals (`accounts`, `profile`, `loading`, `error`) and domain computations—such as `totalBalance`, which strictly filters out `CLOSED` accounts (`acc.status !== 'CLOSED'`)—reside entirely within typed services.
   - **Interceptor Layer:** Outgoing HTTP calls pass through `tokenInterceptor`, which injects the in-memory Bearer token, attaches credentials for refresh cookies, and queues 401s for silent refresh; and `errorInterceptor`, which unwraps backend error envelopes into structured `ApiError` objects.
   - **API & Backend Layer:** The backend handles requests via `@RestController` endpoints (`AccountController`, `CustomerController`, `StatementController`), enforcing transactional boundaries, authorization, and domain constraints (e.g. max 5 non-closed accounts, active status requirements).
2. **Accessible Financial Visualizations:**
   - Account balances display using `MoneyComponent` with Indian Rupees tabular typography (`tnum`), preventing numeral jitter.
   - Recent activity merges latest items across mini-statements, sorted chronologically descending. Debits and credits are distinguished by both accessible color and explicit directional signs (`+` and `−`), text badges (`CR` / `DR`), and ARIA labels so status and transaction type are never conveyed by color alone.
   - Frozen and closed accounts render explicit, accessible warning banners (Frozen: "Contact support"; Closed: "Read-only").
3. **Graceful Domain Error Propagation (HTTP 422):**
   - When a user attempts to open a 6th account or has a non-active status, the backend rejects with HTTP 422 Unprocessable Entity. `OpenAccountDialogComponent` catches the error and surfaces the backend explanation message directly inside an accessible in-dialog alert banner without crashing or dismissing the dialog.

---

## 16. Module M9b — Payments, Browser-Side Idempotency & Financial Certainty

Module M9b implements customer payment workflows (cash deposit simulation, withdrawal, and customer-to-customer transfer) with strict financial guarantees:

1. **Idempotency from the Browser:**
   - In distributed banking, network connections can drop after the backend has debited an account but before the browser receives the HTTP response. If a user clicks "Retry" or submits repeatedly, a naive system will execute multiple duplicate debits.
   - CoreBank's frontend generates an `Idempotency-Key` (UUIDv4) via `IdempotencyService` per logical form attempt.
   - When a request encounters a transient network failure (HTTP 409 Conflict, HTTP 503 Service Unavailable, or a connection timeout), the frontend **retains the exact same idempotency key** for the retry. The backend's idempotency engine recognizes the existing key and either replays the original transaction result or waits for the in-flight lock to release.
   - A new idempotency key is generated **only after a definitive result**: either a successful transaction (HTTP 201 Created or 200 OK with `Idempotent-Replay`) or a definitive domain rejection (HTTP 422 Unprocessable Entity, e.g. insufficient funds or frozen account).

2. **Why Financial Success Waits for the Backend (Zero Optimistic UI):**
   - In social media or task apps, "optimistic UI" updates the interface immediately before server confirmation. In core banking, **optimistic UI is strictly prohibited**.
   - A client cannot predict whether concurrent withdrawals reduced the account balance below the required amount, whether an account was concurrently frozen by an administrator, or whether daily transaction limits (₹100,000.00) were exceeded.
   - CoreBank presents no success receipt, balance changes, or transaction confirmations until the backend returns a definitive 2xx status. If a request times out, the UI explicitly warns: *"Status unknown, check your history before retrying"* with the idempotency key preserved to prevent duplicate execution upon retry.

3. **Decimal-Safe Monetary Arithmetic (No Float Maths):**
   - Monetary amounts entered in the UI are parsed and validated using integer paise representation (`Math.round(val * 100)`) in `money.utils.ts`.
   - String-based regex checks verify that values contain no more than 2 decimal places, are strictly positive, and do not exceed the per-transaction limit (₹200,000.00). Binary floating-point arithmetic is never used for balance or amount computations.

4. **Counterparty Privacy & Client-Side Luhn UX Validation:**
   - To provide immediate form feedback without extraneous network hops, the transfer form validates the 12th digit of the destination account using the standard **Luhn checksum algorithm** matching the backend `LuhnUtils`.
   - The UI enforces that source and destination accounts differ. In strict compliance with Indian banking privacy standards, there is no unauthenticated counterparty lookup endpoint, and recipient personal names or identities are never exposed in the client UI.

---

## 17. Module M9c — Transaction History, Statements & Profile Architecture

Module M9c completes the Customer Portal with auditable history reporting, periodic statements, and profile management:

1. **Server-Side Pagination & URL State Synchronization:**
   - Bank transaction volumes can reach millions of rows. Client-side array slicing degrades memory and performance.
   - CoreBank executes pagination server-side (`/api/v1/accounts/{id}/transactions?page=&size=&sort=&from=&to=&type=`).
   - All filter parameters (account ID, dates, transaction type, sort direction, page) are mirrored into the browser URL query string using `router.navigate([], { queryParams, replaceUrl: true })`. This enables users to share links, refresh their view, and use browser back/forward buttons without losing filter context.

2. **Why Running Balances Come Strictly from the API (No Client Recomputation):**
   - In double-entry accounting, calculating running balances on the client is fundamentally flawed when statements are paginated. A client looking at page 2 cannot know the running balance without reading the entire historical journal from account opening.
   - The CoreBank backend calculates running balances inside PostgreSQL using SQL window functions (`SUM(...) OVER (PARTITION BY account_id ORDER BY posted_at, entry_id)`) across the complete ledger history before slicing by date or page.
   - The frontend renders `entry.runningBalance` directly as supplied by the API, guaranteeing exact mathematical parity between the displayed statement and immutable ledger entries.

3. **Statement Date Constraints & Native Print Styling:**
   - Regulations and performance boundaries require bounding periodic statements (enforced max 366 days in the UI and backend).
   - Rather than bundling heavy PDF rendering libraries, CoreBank implements an accessible `@media print` stylesheet. When the user clicks "Print / Save as PDF", UI controls, navigation drawers, and pagination controls are stripped out, rendering an official, high-resolution bank statement layout ready for PDF generation or physical printing.

4. **Profile Form Security & 409 Conflict Handling:**
   - Profile updates (`PUT /api/v1/customers/me`) manage identity details while preserving immutable fields (such as login email, customer ID, and creation timestamp).
   - If a phone number is already registered by another customer, the backend responds with HTTP 409 Conflict. The UI catches this conflict and associates the error directly with the phone input control (`phoneConflict`) while presenting an inline alert banner. Success feedback is only displayed after HTTP 200 confirmation.

---

## 18. Module M10a — Admin Dashboard, Customer & Account Lifecycle Management

Module M10a establishes the CoreBank Admin Portal, designed for bank operators, compliance officers, and system administrators:

1. **Dense, Data-Forward Operational UI Design:**
   - While the customer portal prioritizes generous spacing, onboarding guides, and consumer simplicity, the admin portal requires higher data density, fast tabular scanning, and prominent status flags.
   - CoreBank adheres to Mercury design tokens with compact tables, monospace tabular numbers (`.cb-tabular`), immediate search debounce filtering, and high-visibility status chips (`ACTIVE`, `FROZEN`, `CLOSED`).

2. **Real Operational Telemetry & Lightweight In-House Charts:**
   - The admin dashboard aggregates real-time bank health via `/api/v1/admin/reports/stats`, displaying active vs. frozen accounts, total customer liabilities, and daily transaction throughput.
   - To visualize monthly deposit vs. withdrawal volumes without importing bloated charting dependencies (e.g., Chart.js or D3 which add hundreds of kilobytes to initial bundles), CoreBank uses an in-house accessible inline SVG/CSS bar chart. This provides zero-dependency, responsive, and keyboard-accessible visual summaries well within Angular bundle budgets.

3. **Input Debouncing & URL State Preservation:**
   - Admin queries often scan thousands of records. Firing HTTP queries on every single keystroke floods the API and database.
   - The admin search inputs utilize an RxJS Subject debounced by 300ms (`debounceTime(300)`). Searching updates the browser URL query params (`q`, `status`, `type`, `page`) so that administrators can refresh or share exact search links without resetting their active investigation.

4. **Mandatory Audit Reasons for Administrative Overrides:**
   - In banking systems, an administrator cannot arbitrarily freeze or close an account without accountability. Every administrative lifecycle action (`POST /api/v1/admin/accounts/{id}/freeze|unfreeze|close`) requires a non-empty `reason` payload (minimum 5 characters) that is recorded in immutable audit logs.
   - The `AccountActionDialogComponent` enforces this requirement client-side and surfaces backend validation messages directly in the dialog.

5. **Why Account Closure Requires Zero Balance & Is Irreversible:**
   - In double-entry banking, closing an account with a non-zero balance would cause an un-backed disappearance or orphan liability in the general ledger. The backend rejects closure attempts on funded accounts with HTTP 422: `"Cannot close account with non-zero balance"`.
   - Once closed, an account's state machine reaches a terminal state: no further deposits, withdrawals, or interest accruals can ever occur. The UI explicitly alerts administrators to this irreversibility with a high-contrast warning banner before the action can be confirmed.

---

## 19. Module M10b — Admin Reporting, Interest Engine, Audit Trail & Reconciliation

Module M10b completes the CoreBank Admin Portal with audit reporting, interest calculations, and system-wide double-entry reconciliation:

1. **System-Wide Transaction Inspection:**
   - Bank operators need global visibility into all monetary movement across accounts without impersonating customers.
   - The `/admin/transactions` view provides server-side pagination with real-time filtering across account numbers, dates, and transaction types. To safeguard privacy, counterparty accounts retain masking in tabular displays while revealing exact transaction references and directional credit/debit indicators.

2. **Average Daily Balance (ADB) Interest Engine & Safe Re-Runs:**
   - Computing monthly savings interest naively on the month-end closing balance incentivizes balance manipulation (depositing right before month-end and withdrawing immediately after).
   - CoreBank applies the industry-standard **Average Daily Balance (ADB)** method: summing end-of-day balances for every day in the month, dividing by the month's days, applying the annualized rate ($\text{ADB} \times \frac{\text{rate}}{100} \times \frac{1}{12}$), and rounding once to 2 decimal places.
   - Accrual runs are **idempotent**: running interest for a past month skips accounts already credited for that period (`skippedCount`), making scheduled batch runs and manual reruns entirely safe without risking duplicate payouts.

3. **Append-Only Audit Logging with Multi-Template Row Expansion:**
   - Regulatory frameworks require complete traceability of administrative operations (account freezes, closures, rate updates, batch interest executions).
   - The `/admin/audit` view provides chronological inspection with correlation tracking. Detailed payload state transitions are rendered using Angular Material CDK multi-template data rows (`[multiTemplateDataRows]="true"`), dynamically rendering expandable JSON regions with accessible ARIA state flags (`aria-expanded`).

4. **Automated Ledger Reconciliation — Proving Mathematical Invariants:**
   - In double-entry banking, ledger integrity is proven through three continuous invariants:
     1. **Per-Account Invariant:** The stored `balance` of each account strictly matches the sum of all historical debit and credit ledger entries recorded for that account.
     2. **Per-Transaction Invariant:** Every financial transaction has at least two ledger legs where $\sum \text{Debits} = \sum \text{Credits}$ (net zero per transaction).
     3. **System-Wide Invariant:** The aggregate sum of all account balances across asset, liability, and equity accounts equals zero ($\sum \text{Balances} = 0$).
   - The `/admin/reconciliation` module provides an on-demand verification runner that scans all accounts and transactions, displaying an immediate high-visibility validation banner and itemizing any discrepancies if detected.











---

## 20. Module M11 — End-to-End Integration, Security Invariants & Gate G2 Closure

Module M11 establishes comprehensive integration verification across the full core banking application stack, closing Gate G2:

1. **Holistic Banking Lifecycle Verification:**
   - In distributed systems, unit testing isolated modules is necessary but insufficient. True financial confidence requires walking complete customer and administrative workflows end-to-end:
     1. A customer logs in and views their balance.
     2. Cash deposit is simulated and immediately credits the ledger.
     3. A transfer is initiated to a destination account; balances debit and credit synchronously.
     4. The statement period is fetched; the calculated closing balance matches the live account balance.
     5. An administrator intervenes, placing an administrative hold (freeze) on the account with a mandatory audit reason.
     6. Subsequent transfer attempts by the customer are rejected by domain guards.
     7. The administrator unfreezes the account upon audit clearance.
     8. System-wide ledger reconciliation executes, proving net-zero balance across all accounts and zero transaction imbalances.

2. **Defense-in-Depth Token Security (In-Memory Access Tokens):**
   - Web storage (`localStorage` and `sessionStorage`) is accessible to any script executing on the domain. Storing sensitive JWTs in browser storage creates severe XSS token-theft vulnerabilities.
   - CoreBank adheres to banking security standards by storing access tokens strictly in memory within Angular's `AuthService` signal. Refresh tokens are secured via HTTP-only, `SameSite=Strict` cookies restricted to the `/api/v1/auth` path. Upon browser refresh, silent refresh token rotation transparently re-authenticates the user without exposing tokens to JavaScript storage APIs.

3. **Database Connection Governance in Integration Testing:**
   - When running large integration test suites against PostgreSQL, each `@SpringBootTest` context creates its own Hikari connection pool. Without explicit limits, dozens of test contexts quickly exhaust database connection slots, causing intermittent `FATAL: remaining connection slots are reserved for roles with the SUPERUSER attribute` failures.
   - CoreBank configures conservative test pool sizes (`maximum-pool-size: 3`) in `application-test.yml`, ensuring stable, deterministic test execution within default PostgreSQL connection thresholds.

4. **Accessibility & Viewport Resilience (390px Mobile & Desktop):**
   - Financial applications must remain usable across all form factors. Tables containing dense financial data are wrapped in responsive horizontal overflow containers (`.cb-table-wrapper`) to prevent viewport breaking on mobile screens.
   - Transaction indicators pair directional colors with accessible signs (`+`/`−`) and text chips (`CR`/`DR`) to satisfy WCAG AA contrast and ensure information is never conveyed by color alone. Confirmation dialogs enforce keyboard focus trapping and aria-live status regions announce asynchronous updates to assistive technologies.


---

## 21. Module M12a — Containerisation, Non-Root Hardening, and CI/CD Quality Gates

Module M12a packages the backend and frontend into production-grade container images and establishes automated GitHub Actions quality gates:

1. **Multi-Stage Docker Builds & Image Size Optimization:**
   - Single-stage container images inadvertently package compilers, package managers, local caches, and build tools into the production runtime, inflating image size by gigabytes and dramatically expanding the attack surface.
   - CoreBank employs multi-stage Docker builds:
     - **Backend:** A heavy Eclipse Temurin JDK 21 build stage compiles the Spring Boot application using the Maven wrapper and caches dependencies (`.m2`). The resulting executable JAR is extracted into a minimal, stripped-down Eclipse Temurin JRE 21 runtime image.
     - **Frontend:** A Node 22 Alpine build stage runs `npm ci` and generates optimized production static assets (`dist/corebank-frontend/browser`). The runtime stage transfers only the compiled HTML/JS/CSS bundles into an ultra-lightweight unprivileged NGINX Alpine image.

2. **Least Privilege & Non-Root Container Execution:**
   - Running container processes as `root` (UID 0) presents a severe privilege escalation risk; if a vulnerability allows container escape, the attacker inherits root capabilities on the host kernel.
   - CoreBank strictly enforces non-root execution across all runtime containers:
     - The Spring Boot runtime creates an unprivileged group and user `corebank` (UID/GID 10001) and executes via `USER corebank:corebank`.
     - The frontend runtime utilizes `nginxinc/nginx-unprivileged:alpine`, which executes natively under the unprivileged `nginx` user (UID 101) and binds to unprivileged port 8080.
     - Filesystem permissions are locked down so that only designated temporary and PID directories are writable by the container users.

3. **Dynamic Reverse Proxy Configuration via Environment Substitution:**
   - In modern twelve-factor applications, container images must remain environment-agnostic; baking hardcoded hostnames into frontend assets or NGINX configurations violates portability.
   - CoreBank's frontend utilizes an NGINX template (`nginx.conf.template`) containing the `${BACKEND_URL}` variable. The unprivileged NGINX image natively runs `envsubst` at startup, dynamically writing `/etc/nginx/conf.d/default.conf` to proxy `/api/` and `/actuator/` requests to whichever backend host or internal service mesh is specified in the container's environment.

4. **Container Healthchecks & Memory Governance:**
   - Cloud orchestrators (Kubernetes, ECS) and Docker Compose require native container health checks to determine traffic readiness and initiate automated container recycling when deadlocks occur.
   - The backend image defines a container `HEALTHCHECK` probing `curl -f http://localhost:8080/actuator/health`.
   - To prevent premature Out-Of-Memory (OOM) termination in memory-constrained environments, `JAVA_OPTS` configures `-XX:MaxRAMPercentage=70.0` and `-XX:+UseG1GC`, allowing the JVM to dynamically detect container cgroup memory limits and scale its heap accordingly.

5. **Multi-Layered CI/CD Quality Gates:**
   - High-assurance banking systems require automated, reproducible quality gates executed on every pull request and push to `main`:
     - **Backend CI (`ci-backend.yml`):** Runs the comprehensive integration and unit test suite against an ephemeral PostgreSQL 17 service container with Maven caching.
     - **Frontend CI (`ci-frontend.yml`):** Validates Node 22 builds, TypeScript compilation, and executes Zoneless Vitest unit tests in single-run mode.
     - **Security Pipeline (`security.yml`):** Continuously scans codebases for vulnerabilities using Aqua Trivy (filesystem CVE scanner), OWASP Dependency-Check (known CVEs in Maven dependencies), GitHub Dependency Review (PR dependency drift), and CodeQL static analysis.
     - **Docker Pipeline (`docker.yml`):** Validates that backend and frontend multi-stage container builds succeed across build contexts without pushing artifacts prematurely.


---

## 22. Module M12b — Cloud Infrastructure, Edge Routing, and Defense-in-Depth Provisioning

Module M12b establishes the operational runbook and automation scripts for deploying CoreBank to AWS in a cost-effective, highly secure topology:

1. **Unified Edge Routing & Origin Access Control (OAC):**
   - Traditional cloud deployments often deploy frontend web applications and backend APIs on separate hostnames (e.g., `app.example.com` and `api.example.com`), creating Cross-Origin Resource Sharing (CORS) friction and requiring relaxed cookie attributes (`SameSite=None`), which heightens CSRF vulnerabilities.
   - CoreBank resolves this by routing all ingress through a single CloudFront distribution. Static requests (`/*`) route to a private S3 bucket via Origin Access Control (OAC), while API requests (`/api/*` and `/actuator/*`) route to the backend compute origin. Because the SPA and API share the exact same domain, cookies maintain the strictest security posture (`SameSite=Strict`, `HttpOnly`), and CORS preflight latency is eliminated entirely.

2. **Managed Prefix List Ingress Protection:**
   - Deploying backend compute directly into a private subnet with a standard AWS NAT Gateway adds ~$33/month in baseline operational expenses.
   - To achieve enterprise-grade security within a lean budget (~$33/month total), CoreBank places the backend EC2 instance in a public subnet with an auto-assigned public IP, but restricts inbound port 8080 strictly to the AWS CloudFront Origin-Facing Managed Prefix List (`com.amazonaws.global.cloudfront.origin-facing`). Any direct request from the internet attempting to reach port 8080 directly is dropped by the AWS hypervisor before reaching the operating system.

3. **Multi-Subnet Private Database Architecture:**
   - The relational database (Amazon RDS PostgreSQL) is placed in private subnets across two distinct Availability Zones with public accessibility disabled (`--no-publicly-accessible`).
   - The RDS Security Group strictly restricts port 5432 ingress to the backend EC2 Security Group. No external connections can reach the database directly; all access is mediated through the application layer or an authorized bastion session.

4. **KMS-Encrypted Secrets Management & IAM Least Privilege:**
   - In production environments, credentials, API keys, and signing tokens must never be persisted in version control or baked into machine images (AMIs).
   - CoreBank uses AWS Secrets Manager encrypted with AWS KMS. The EC2 instance assumes an IAM Instance Profile granting read-only access strictly to `arn:aws:secretsmanager:ap-south-1:*:secret:corebank/prod/*`. Passwords are dynamically fetched into volatile memory at application boot and injected into Spring Boot properties.

5. **Operational Safeguards in Infrastructure-as-Code:**
   - Infrastructure automation scripts in `infrastructure/aws/` enforce fail-safe governance:
     - Every script supports `-WhatIf` / dry-run execution to inspect planned changes without spending money or altering state.
     - Destructive operations require explicit, typed confirmation strings (`DESTROY-COREBANK-AWS` for teardown, `CONFIRM` for resource provisioning), preventing accidental cloud resource deletion or unexpected billing charges.

---

## 23. Module 1 (v2) — Banking Workflows, Onboarding & Security

Module 1 (v2) upgrades CoreBank from a basic ledger prototype into realistic retail banking workflows:

1. **Why Tellers Handle Cash, Not Customers Directly:** In real banks, customers cannot credit themselves with arbitrary cash via an API. Removing `POST /accounts/{id}/deposits` and `/withdrawals` and routing counter cash/cheque/DD through `TELLER`-accessible branch endpoints ensures an employee (`performed_by`) and a unique `receiptReference` are tied to every cash movement, while keeping `transactions` and `ledger_entries` immutable by storing counter metadata in `branch_operations`.
2. **Defense Against Account Enumeration:** If `/transfers/verify-recipient` returned "Account frozen" vs "Not found" vs "Your own account", an attacker could probe account numbers to map customer statuses. Returning the exact same `422 RECIPIENT_UNAVAILABLE` body with symmetric database work, per-user/IP rate limits, and a 20-failure lockout prevents enumeration while still letting legitimate senders verify the recipient's name before sending money.
3. **Why Security Counters Use `REQUIRES_NEW` Transactions:** When a transfer fails because of a wrong MPIN, the outer `@Transactional` method rolls back (so no ledger entries or balances change). If the MPIN failure counter lived in the same transaction, it would roll back too, allowing infinite brute-force attempts! Using `Propagation.REQUIRES_NEW` commits the failed attempt counter and rejection audit log independently.
4. **Atomic Notifications:** By writing rows to `notifications` inside the same transaction (`Propagation.MANDATORY` or `REQUIRED`) as KYC decisions, branch operations, and transfers, a failed or rolled-back operation never sends a false "Money Sent" notification.

