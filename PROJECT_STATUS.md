# CoreBank — Project Status Report

**Project Name:** CoreBank  
**Workspace Location:** `C:\Incedo Project\CoreBank`  
**Current Date:** 2026-11-13  
**Active Milestone:** Module M1a — Core Schema Verified (M1b Pending)  

---

## 1. Milestone Tracking Matrix

| Module ID | Module Name | Scope Summary | Status | Verified Date |
|-----------|-------------|---------------|--------|---------------|
| **M0** | **Foundation** | Repo skeleton, Postgres roles/DBs, Spring Boot 3.4, Angular standalone, M0 tests, Docs | **VERIFIED** | 2026-11-13 |
| **M1a**| **Core Schema** | Core schema: roles, users, user_roles, customers, accounts, refresh_tokens, audit_logs (V1) | **VERIFIED** | 2026-11-13 |
| **M1b**| Customer Domain | Customer profile, KYC, verification lifecycle, address domain APIs & entities | Pending | — |
| **M2** | Identity & Security | Stateless JWT, RBAC, refresh tokens, password hashing | Not Started | — |
| **M3** | Account Management | Bank accounts, status lifecycle (ACTIVE, FROZEN, CLOSED), limits | Not Started | — |
| **M3.5**| AWS Cloud Smoke Deploy | EC2 + RDS + S3/CloudFront early infrastructure validation | Not Started | — |
| **M4** | Immutable Ledger | Double-entry journal entries, balanced debit/credit legs, snapshots | Not Started | — |
| **M5** | Transaction Engine | Deposits, withdrawals, transfers, ordered locking, idempotency | Not Started | — |
| **M6** | Interest Calculation | Daily balance snapshot, Average Daily Balance (ADB), monthly posting | Not Started | — |
| **M7** | Statements & Reports | Periodic account statements, transaction search, exports | Not Started | — |
| **M8** | Frontend Banking UI | Full Angular Material / Mercury fintech interface per DESIGN.md | Not Started | — |
| **M9** | Admin Backoffice | Operational controls, reconciliation inspector, parameter tuning | Not Started | — |
| **M10**| Audit & Compliance | Security audit logging, administrative override tracking | Not Started | — |
| **M11**| Resiliency & Invariants | Randomized concurrency tests, deadlock stress, financial invariants | Not Started | — |
| **M12a**| Cloud Hardening | Production AWS hardening, security groups, backups, alerts | Not Started | — |
| **M12b**| Cutover & DR Simulation| Disaster recovery drill, failover verification, backup restore | Not Started | — |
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

## 4. Known Issues

*None.* All M0 foundation components and M1a core schema migrations and tests pass with 100% success.

---

## 5. Change Requests

*None.* No modifications have been made to any prior module specifications.
