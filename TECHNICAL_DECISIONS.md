# CoreBank — Architectural Decision Records (ADRs)

This document records the foundational architectural decisions, rationale, context, and evaluated alternatives governing the CoreBank platform.

---

## ADR-001: Architecture Pattern — Modular Monolith

- **Status:** Accepted
- **Context:** CoreBank is an enterprise banking platform requiring strict ACID transactional integrity across customer accounts, double-entry ledger journals, and interest accruals, while operating within modest developer hardware constraints (8 GB RAM, Core i3).
- **Decision:** Build CoreBank as a strictly structured **Modular Monolith** within a single Spring Boot application. Domain boundaries (`identity`, `customer`, `account`, `ledger`, `statement`, `interest`, `admin`, `audit`) are enforced at the Java package level and interface boundaries.
- **Rationale:** Microservices introduce distributed transaction complexity (2PC/Saga), network latency, serialization overhead, eventual consistency risks, and prohibitive local memory requirements. A modular monolith provides compile-time boundary enforcement, direct in-process method calls, ACID transaction boundaries, and single-process observability.
- **Alternatives Considered:**
  - *Microservices Architecture:* Rejected due to operational complexity, distributed transaction anomalies, and excessive memory footprint (>6 GB across containers).
  - *Layered (Anemic) Monolith:* Rejected due to lack of domain boundary isolation and high risk of circular spaghetti dependencies.

---

## ADR-002: Backend Platform — Java 21 LTS and Spring Boot 3.4

- **Status:** Accepted
- **Context:** Core banking demands maximum type safety, proven concurrency primitives, modern records/pattern matching, and robust enterprise ecosystem support.
- **Decision:** Standardize on **Java 21 LTS** and **Spring Boot 3.4.x**.
- **Rationale:** Java 21 introduces virtual threads, pattern matching for records, and sequenced collections, running on the rock-solid HotSpot JVM. Spring Boot 3.4 provides first-class Jakarta EE 10 integration, native GraalVM compatibility options, and mature Spring Data JPA / Security integrations.
- **Alternatives Considered:**
  - *Java 17:* Viable, but lacks latest virtual thread stability and modern language ergonomics.
  - *Node.js / TypeScript Backend:* Rejected due to inferior Decimal/money precision handling and lack of battle-tested enterprise financial transaction managers.
  - *Go:* Rejected due to limited ORM/migration mature tooling and absence of declarative transaction boundaries equivalent to Spring `@Transactional`.

---

## ADR-003: Database Architecture — Native Local PostgreSQL 18

- **Status:** Accepted
- **Context:** Financial applications require strict ACID compliance, serializable/read-committed isolation levels, check constraints, row-level locking, and exact numeric precision.
- **Decision:** Use **Native PostgreSQL (v18.x)** running locally as a host service on port 5432.
- **Rationale:** PostgreSQL is the gold standard for relational financial storage, offering exact `NUMERIC(19, 2)` representations, transactional DDL, row-level locking (`FOR UPDATE`), and robust role privilege hierarchies. Running natively avoids Docker virtualization overhead, saving ~1.5 GB of host memory on 8 GB RAM machines.
- **Alternatives Considered:**
  - *MySQL 8:* Rejected due to non-transactional DDL and less robust default privilege controls.
  - *H2 / In-Memory DB:* Rejected for financial tests because subtle locking, SQL syntax, and permission semantics differ drastically from real production PostgreSQL.

---

## ADR-004: Integration Testing Strategy — Native PostgreSQL over Testcontainers

- **Status:** Accepted
- **Context:** Automated tests must run against real PostgreSQL to validate Flyway migrations, PostgreSQL-specific dialect features, row locking, and role permissions.
- **Decision:** Execute integration tests against a dedicated local database (`corebank_test`) on the native PostgreSQL instance, configured sequentially. CI workflows utilize a standard native GitHub Actions PostgreSQL service container.
- **Rationale:** Testcontainers requires Docker Desktop running locally, which consumes 2.5–3.5 GB of RAM and significant CPU—untenable on an 8 GB i3 machine. Using a dedicated local database (`corebank_test`) provides zero container overhead, sub-second test bootstrap, and 100% dialect fidelity.
- **Alternatives Considered:**
  - *Testcontainers:* Standard in high-RAM environments, but rejected locally due to Docker memory overhead.
  - *H2 In-Memory Database:* Strictly prohibited for banking integration tests due to mismatched dialect and locking semantics.

---

## ADR-005: Job Scheduling & Concurrency — Database Constraints over Distributed Lock

- **Status:** Accepted
- **Context:** Periodic batch operations (such as end-of-day interest accrual) must never run multiple times for the same business date.
- **Decision:** Utilize **Spring `@Scheduled`** guarded by strict **PostgreSQL unique constraints** (`UNIQUE(account_id, calculation_date)`) and transaction rollback logic, dropping third-party distributed locking libraries (like ShedLock).
- **Rationale:** Since CoreBank runs as a single modular monolith instance, a database-level unique constraint provides an unbreakable, zero-dependency guarantee against duplicate interest postings without external distributed locking infrastructure.
- **Alternatives Considered:**
  - *ShedLock / Redis Lock:* Adds unnecessary external dependencies, configuration complexity, and potential failure modes for a single-instance monolith.

---

## ADR-006: Least-Privilege Role Model — Dual-Role Owner & App Hierarchy

- **Status:** Accepted
- **Context:** Runtime application compromised credentials must not have permission to alter database schemas or delete financial audit records.
- **Decision:** Establish two distinct PostgreSQL database roles:
  1. `corebank_owner`: Owns tables, sequences, and views. Used exclusively by Flyway during migration phases.
  2. `corebank_app`: Runtime application user. Has `CONNECT`, `USAGE`, and `SELECT, INSERT, UPDATE` on application tables and sequences, with `DELETE` strictly revoked on financial ledger and baseline entities.
- **Rationale:** Enforces defense-in-depth at the storage engine level. Even if an attacker achieves SQL injection through the application, PostgreSQL rejects `DROP TABLE`, `ALTER TABLE`, or `DELETE FROM ledger_entries`.
- **Alternatives Considered:**
  - *Single Superuser Role (`postgres`):* High operational and security hazard in production.
  - *Single Application Role with DDL:* Exposes database structure to runtime vulnerabilities.

---

## ADR-007: Accounting Domain Model — Double-Entry Immutable Ledger

- **Status:** Accepted
- **Context:** Banking regulations require an immutable, fully reconcilable audit trail of every monetary movement.
- **Decision:** Implement a canonical **Double-Entry Bookkeeping Ledger**:
  - Every financial transaction consists of a `JournalEntry` containing balanced `LedgerEntry` debit and credit legs.
  - Sum of Debits must equal Sum of Credits for every journal entry (`Σ Debits == Σ Credits`).
  - Account balances are materialized snapshots derived from and verified against the sum of ledger entries.
  - Ledger entries are strictly append-only. Reversals are made via compensating entries.
- **Rationale:** Eliminates phantom money creation, guarantees accounting reconciliation, and complies with standard banking audit requirements.
- **Alternatives Considered:**
  - *Single-Entry Account Balance Column Only:* Susceptible to race conditions, untraceable errors, and impossible forensic audit trails.

---

## ADR-008: Concurrency & Isolation — Pessimistic Write Locking with Ascending ID Order

- **Status:** Accepted
- **Context:** Simultaneous transfers between accounts (e.g., Account A to B, and B to A) can cause database deadlocks under concurrent execution.
- **Decision:** Enforce pessimistic write locking (`SELECT ... FOR UPDATE`) with locks always acquired in **ascending account ID order** (`min(fromId, toId)` locked before `max(fromId, toId)`).
- **Rationale:** Establishing a global, deterministic lock acquisition sequence mathematically eliminates the possibility of circular wait conditions (Coffman conditions), preventing database deadlocks.
- **Alternatives Considered:**
  - *Optimistic Locking (`@Version`):* High retry rates and transactional churn under concurrent withdrawals on popular accounts.
  - *Arbitrary Order Pessimistic Locking:* Causes PostgreSQL deadlock exceptions (`deadlock detected`) under reciprocal concurrent transfers.

---

## ADR-009: Currency Scope — Strict Indian Rupee (INR) Domain

- **Status:** Accepted
- **Context:** Multi-currency systems require complex exchange rate tables, forex spreads, currency revaluation, and international clearing integrations.
- **Decision:** Lock the initial system currency strictly to **Indian Rupee (INR)**, ISO-4217 code `INR`, minor unit 2 (`paise`).
- **Rationale:** Focuses architectural rigor on core transactional integrity, double-entry consistency, and regulatory interest accrual without introducing forex fluctuation overhead.
- **Alternatives Considered:**
  - *Multi-Currency Dynamic Forex:* Deferred to post-MVP phase.

---

## ADR-010: Cash Deposit Simulation — Internal Transit Clearing Account

- **Status:** Accepted
- **Context:** In physical banking, cash deposits enter the bank from the physical world. In double-entry accounting, every credit must have a matching debit.
- **Decision:** Create a special internal clearing account `CASH_CLEARING` (Asset account) that acts as the debit counterparty for cash deposits and credit counterparty for cash withdrawals.
- **Rationale:** Preserves the inviolable double-entry invariant (`Debit CASH_CLEARING, Credit CustomerAccount`) without inventing arbitrary one-sided balance increments.
- **Alternatives Considered:**
  - *One-sided account credit:* Violates double-entry accounting rules and breaks balance reconciliation.

---

## ADR-011: Interest Accrual Mechanism — Average Daily Balance (ADB) Method

- **Status:** Accepted
- **Context:** Savings accounts accrue interest daily based on end-of-day balances and disburse monthly.
- **Decision:** Implement **Average Daily Balance (ADB)** interest calculation using daily closing balance snapshots taken at 23:59:59 `Asia/Kolkata`.
- **Rationale:** Matches Reserve Bank of India (RBI) and standard commercial banking regulations for retail savings deposit accounts.
- **Alternatives Considered:**
  - *Minimum Monthly Balance:* Outdated legacy practice, non-compliant with modern banking standards.

---

## ADR-012: Cloud Architecture & Deployment — AWS EC2 + RDS + S3/CloudFront (M3.5 Smoke Deploy)

- **Status:** Accepted
- **Context:** Cloud deployment must demonstrate real production capabilities early without accumulating prohibitive AWS bills.
- **Decision:** Target a low-cost, production-grade AWS architecture:
  - Backend: Single `t4g.small` or `t3.micro` EC2 instance running systemd.
  - Database: AWS RDS PostgreSQL `db.t4g.micro` with single-AZ in private subnet.
  - Frontend: S3 Static Website Hosting fronted by CloudFront CDN with TLS.
  - M3.5 Early Smoke Deploy: Provision baseline infrastructure early to validate cloud networking, RDS connectivity, and CI pipelines before heavy business logic modules.
- **Rationale:** Validates production readiness, environment parity, and security group isolation early while remaining within AWS Free Tier / low-cost bounds.
- **Alternatives Considered:**
  - *AWS ECS / EKS (Kubernetes):* Excessive cost and operational complexity for a modular monolith.

---

## ADR-013: Infrastructure as Code — AWS CLI / Shell Scripts with Optional Terraform

- **Status:** Accepted
- **Context:** Cloud infrastructure provisioning must be transparent, repeatable, and maintainable without forced vendor tool lock-in.
- **Decision:** Implement idempotent deployment scripts using **AWS CLI / PowerShell scripts**, with optional Terraform templates provided in `infrastructure/`.
- **Rationale:** Provides direct visibility into every created cloud resource, prevents silent state drift bugs, and allows non-Terraform environments to deploy seamlessly.
- **Alternatives Considered:**
  - *Terraform Mandatory:* Adds state file management overhead and remote backend locking complexities.

---

## ADR-014: Java Code Style & Data Modeling — Plain Java Records over Project Lombok

- **Status:** Accepted
- **Context:** Code readability, long-term maintainability, IDE stability, and annotation processor complexity.
- **Decision:** Use **Plain Java 21 Records**, standard POJOs, and constructor injection. Strictly forbid Project Lombok.
- **Rationale:** Java 21 records provide native, zero-dependency immutability, pattern matching, equals/hashCode, and toString out-of-the-box. Eliminates Lombok compiler plugins, IDE bytecode tampering, and annotation processing errors.
- **Alternatives Considered:**
  - *Project Lombok:* Rejected due to bytecode manipulation overhead and native Java records superiority.

---

## ADR-015: Adopted Agent Tooling — Context7, Playwright CLI, CodeRabbit, and DESIGN.md

- **Status:** Accepted
- **Context:** Maximizing development velocity, code quality, and UI aesthetics while maintaining strict safety boundaries.
- **Decision:** Integrate four core tooling skills:
  1. *Context7 MCP:* Live documentation lookup to verify stable dependency versions and API signatures.
  2. *Playwright CLI:* Headless browser smoke verification for frontend pages.
  3. *CodeRabbit Persona:* Automated pull-request review simulation to detect security anomalies and code smells.
  4. *Mercury DESIGN.md:* Unified fintech design tokens (colors, typography, cards, pill buttons) ensuring cohesive aesthetic polish.
- **Rationale:** Provides autonomous engineering rigor, automated verification, and beautiful design compliance without manual overhead.

---

## ADR-016: JWT Library Selection — jjwt 0.12.6

- **Status:** Accepted
- **Decision:** Use **jjwt (0.12.6)** (`jjwt-api`, `jjwt-impl`, `jjwt-jackson`) for stateless HS256 JWT access token creation and parsing.
- **Rationale:** Chosen for its lightweight footprint, fluent API, active maintenance, and absence of transitive dependency bloat compared to Nimbus / `spring-security-oauth2-resource-server` for a pure HS256 stateless architecture.

---

## ADR-017: Deterministic Ascending Account Row Locking

- **Status:** Accepted
- **Decision:** Acquire row-level locks on accounts using `SELECT ... FOR UPDATE` in strict ascending ID order (`min(id1, id2)` then `max(id1, id2)`) with a 5-second `lock_timeout` to eliminate deadlock cycles across concurrent transactions.

---

## ADR-018: Monthly Interest Convention & Single-Instance Scheduler

- **Status:** Accepted
- **Decision:**
  1. Calculate interest on retail savings accounts using Average Daily Balance (ADB) over calendar months in business zone `Asia/Kolkata`.
  2. End-of-day balances are derived from immutable `ledger_entries` (carried forward on quiescent days; days prior to mid-month account creation count as 0).
  3. Daily interest accumulates at $\frac{\text{balance} \times \text{rate}}{36500}$ without per-day rounding; the monthly sum is rounded once to scale 2 using `HALF_EVEN`.
  4. Each account is accrued and posted in its own isolated transaction (`REQUIRES_NEW`). Deterministic transaction references (`INT-<accountId>-<yyyyMM>`) and unique accrual constraints guarantee idempotency across duplicate runs.
  5. Schedule runs via Spring `@Scheduled` (`0 0 2 1 * *`, zone `Asia/Kolkata`). Given a single primary instance deployment at this phase, ShedLock is deliberately omitted to minimize dependencies while ensuring operational simplicity.

---

## ADR-019: Frontend Design System & Angular Material Alignment

- **Status:** Accepted
- **Decision:** Align Angular Material M2 light theme and global CSS variables with Mercury fintech tokens from `DESIGN.md` (colors, typography, spacing, radius, elevation), ensuring WCAG AA contrast, focus-visible states, reduced-motion overrides, and tabular numerals.

---

## ADR-020: In-Memory Access Token, HttpOnly Cookie Refresh & Single-Flight Queue

- **Status:** Accepted
- **Decision:** Store access tokens strictly in memory signals (never in `localStorage`/`sessionStorage`); manage session persistence via browser-managed HttpOnly refresh cookies with `withCredentials: true`; deduplicate concurrent 401 errors using a single-flight refresh queue before replaying failed requests.

---

## ADR-021: TELLER Role & Dual Enforcement (URL + Method Security)

- **Status:** Accepted
- **Decision:** Introduce a `TELLER` role (`roles.id = 3`) granted read access to customer/account/transaction/KYC queues and write access to branch counter deposits/withdrawals, while reserving KYC decisions, account lifecycle mutations (freeze/unfreeze/close), interest runs, audit logs, reports, and reconciliation strictly to `ADMIN`. Enforce both in `SecurityConfig` URL rules and `@PreAuthorize` annotations.

---

## ADR-022: Simulated Onboarding OTP & Simulated KYC State Machine

- **Status:** Accepted
- **Decision:** Model registration -> simulated email OTP (`PENDING_EMAIL` -> `EMAIL_VERIFIED`) -> profile completion (`PROFILE_COMPLETE`) -> simulated KYC (`KYC_PENDING` -> `KYC_APPROVED` | `KYC_REJECTED`) -> auto-opened first `SAVINGS` account. Abstract email dispatch behind `MailSender` so OTPs are logged/exposed only under `dev`/`demo` profiles. Store optional KYC documents (<= 1 MB, PNG/JPG/PDF magic-byte verified) in PostgreSQL `BYTEA` (`kyc_submissions`) to preserve transactional atomicity and avoid local filesystem state drift.

---

## ADR-023: Branch Operations Without Pending Ledger State

- **Status:** Accepted
- **Decision:** Replace customer self-service deposit/withdrawal endpoints with employee branch operations (`POST /api/v1/admin/accounts/{id}/branch-deposits` and `/branch-withdrawals`) posting directly to `CASH_CLEARING` as `POSTED` transactions without introducing a `PENDING` ledger state. Store instrument metadata (`paymentMethod`, `receiptReference`, `remarks`) in `branch_operations` linked to `transactions(id)` so `transactions` and `ledger_entries` remain immutable and reconciliation invariants remain unchanged.

---

## ADR-024: Anti-Enumeration Recipient Verification & Independent-Transaction Failure Tracking

- **Status:** Accepted
- **Decision:** Require a 5-minute single-use caller-bound `verificationToken` (SHA-256 hashed in `recipient_verification_tokens`) and a 6-digit BCrypt-hashed MPIN for transfers. Return uniform `422 RECIPIENT_UNAVAILABLE` responses with symmetric DB work across all unavailable account states. Persist MPIN failure counters, OTP attempt increments, and rejected transfer audit logs via `Propagation.REQUIRES_NEW` so security lockouts and audit trails cannot be bypassed by outer transaction rollbacks.

---

## ADR-025: v2 Customer Portal Design System, Self-Hosted Typography & Additive Read Endpoints

- **Status:** Accepted
- **Context:** Module 2 (v2) replaces the generic dark-rail + indigo Material look with a restrained institutional-editorial banking design system (`docs/design/DESIGN_DIRECTION.md`) and completes the v2 customer flows (MPIN status check after KYC approval and quick-send from saved beneficiaries).
- **Decision:**
  1. Adopt a warm alabaster/stone surface hierarchy (`#F7F5F0` canvas, `#EFECE5` subtle rail/wells, `#FFFFFF` bordered cards with 1px `#E2DDD3` hairlines), deep charcoal ink (`#181A1B`), and one restrained primary accent (`#1C3D5A` Oxford Slate Navy), strictly separated from semantic success (`#136F46`), warning (`#9A5B00`), and danger (`#B42318`) with zero gradients, glassmorphism, or glows.
  2. Add `@fontsource-variable/source-serif-4` (self-hosted open-source SIL OFL display serif for balances and editorial headings, paired with already-bundled `@fontsource-variable/inter` for UI/tables and `material-symbols` outlined icons).
  3. Add two non-breaking owner-scoped backend endpoints to resolve genuine v2 Customer Portal integration gaps: `GET /api/v1/security/mpin/status` (`{"mpinSet": boolean}`) and `POST /api/v1/beneficiaries/{id}/prepare-transfer` (reusing `RecipientVerificationService` to issue a fresh 5-minute `verificationToken` for quick-send without exposing full account numbers in list endpoints).

---

## ADR-026: Real Gmail SMTP Delivery, Indian KYC Requirements & Live SSE Notifications

- **Status:** Accepted
- **Context:** Customer registration OTP and KYC approval/rejection emails must be dispatched over real Gmail SMTP using environment credentials (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM`) without ever exposing OTPs or credentials. Onboarding must enforce Indian KYC norms (PAN or Form 60 + one RBI-accepted OVD) and push live KYC submission alerts to signed-in Admins.
- **Decision:**
  1. Add `spring-boot-starter-mail` to `backend/pom.xml` and replace simulated/logging OTP senders (`DevSimulatedMailSender`, `SilentMailSender`) with `SmtpMailSender` (`@Profile("!test & !demo")`), removing `devOtp` and `X-Dev-Otp` from API responses.
  2. Add forward-only Flyway migration `V6__kyc_indian_requirements.sql` adding `customers.onboarding_acknowledged`, extended Indian KYC demographic/PAN/Form 60/OVD fields on `kyc_submissions`, and expanded `document_type` check constraints (`VOTER_ID`, `NPR_LETTER`, `NREGA_JOB_CARD`).
  3. Stream real-time in-app notifications via Spring MVC `SseEmitter` (`GET /api/v1/notifications/stream`) triggered in `TransactionSynchronization.afterCommit()` and consumed via authenticated `fetch()` stream on the frontend.







