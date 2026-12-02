# CoreBank

A production-grade, highly resilient core banking modular monolith built with Java 21, Spring Boot 3.x, PostgreSQL, and Angular.

## Overview

CoreBank implements double-entry immutable ledger accounting, multi-currency isolation (primary INR), strict ACID transactions with pessimistic locking, and least-privilege security controls designed for mission-critical financial workloads.

## Project Structure

```text
CoreBank/
├── backend/                  # Spring Boot 3.x backend application
├── frontend/                 # Angular standalone frontend application
├── database/                 # Migrations and database schema management
├── infrastructure/           # Cloud and local environment provisioning
├── scripts/                  # Automation scripts for database setup, test, and run
├── docs/                     # Architectural guides and playbooks
└── .github/workflows/        # Continuous integration workflows
```

## Documentation Index

- [AGENT_RULES.md](AGENT_RULES.md): Engineering standards, architectural rules, safety boundaries, and workflow protocols.
- [PROJECT_STATUS.md](PROJECT_STATUS.md): Milestone tracker (M0 through M13), verification records, and known issues.
- [ARCHITECTURE.md](ARCHITECTURE.md): System architecture, modular monolith design, transaction flows, and sequence diagrams.
- [TECHNICAL_DECISIONS.md](TECHNICAL_DECISIONS.md): Architectural Decision Records (ADRs) detailing technology choices and rationales.
- [API_DOCUMENTATION.md](API_DOCUMENTATION.md): OpenAPI specification, endpoint contracts, and status endpoints.
- [DATABASE_DESIGN.md](DATABASE_DESIGN.md): PostgreSQL role architecture, database schema, and permission boundaries.
- [SECURITY_DOCUMENTATION.md](SECURITY_DOCUMENTATION.md): Security model, secrets management, CORS, and role privileges.
- [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md): Local environment setup, database provisioning, and run instructions.
- [LEARNING_GUIDE.md](LEARNING_GUIDE.md): Educational breakdown of banking concepts, flows, and implementation details.
- [DESIGN.md](DESIGN.md): Mercury fintech design system tokens, typography, and color palette.

## Getting Started

Refer to [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md) for full instructions on provisioning PostgreSQL, setting up the backend, and running the frontend.

## Demo Environment & Seed Data

> [!CAUTION]
> **DEMO-ONLY CREDENTIALS:** The accounts below are strictly for local development and demonstration testing. Never use these credentials in a staging or production deployment.

### Running Demo Seed
To populate the database with realistic test customers, accounts, balanced double-entry transactions, and a frozen account:

```powershell
.\scripts\seed-demo.ps1
```

### Pre-Configured Demo Credentials (Local Dev / Demo Only)

| Role | Name | Email | Password | Demo MPIN | Details |
|------|------|-------|----------|-----------|---------|
| **Admin** | Administrator | `admin@corebank.local` | *(from `.env` `ADMIN_PASSWORD`)* | — | Full backoffice search, KYC approve/reject, reports, reconciliation |
| **Teller** | Branch Teller | `teller@demo.corebank.local` | `DemoTeller@2024` | — | Branch deposits/withdrawals, customer/account/KYC queue view |
| **Customer** | Alice Sharma | `alice@demo.corebank.local` | `DemoAlice@2024` | `482916` | `KYC_APPROVED`, 1 Savings + 1 Current account |
| **Customer** | Bob Mehta | `bob@demo.corebank.local` | `DemoBob@2024` | `739284` | `KYC_APPROVED`, 1 Savings account |
| **Customer** | Carol Nair | `carol@demo.corebank.local` | `DemoCarol@2024` | `258369` | `KYC_APPROVED`, 1 Savings account |
| **Customer** | Dave Patel | `dave@demo.corebank.local` | `DemoDave@2024` | `619473` | `KYC_APPROVED`, 1 Savings + 1 Frozen Current account |
| **Customer** | Eve Verma | `eve@demo.corebank.local` | `DemoEve@2024` | — | `KYC_PENDING` (awaiting admin approval) |
| **Customer** | Frank Rao | `frank@demo.corebank.local` | `DemoFrank@2024` | — | `KYC_REJECTED` (eligible for resubmission) |

### Automated Negative Security Tests
To run client-side negative tests against a running backend with demo data:

```powershell
.\scripts\negative-tests.ps1
```

## Testing Guide

### 1. Backend Automated Tests (JUnit 5 & Integration Tests)
Backend tests execute against the local PostgreSQL test database `corebank_test` loading credentials from `.env`:

```powershell
.\scripts\test-backend.ps1
```
Or directly from the backend directory:
```powershell
cd backend
.\mvnw.cmd test
```

### 2. Frontend Automated Tests (Vitest)
Single-run unit and component tests verifying services, components, guards, pipes, and forms:

```powershell
cd frontend
$env:NODE_OPTIONS = "--max-old-space-size=2048"
npm test
```

To build the production bundle with strict asset budgets and no leaking sourcemaps:
```powershell
cd frontend
$env:NODE_OPTIONS = "--max-old-space-size=2048"
npm run build
```

### 3. End-to-End Tests (Playwright)
End-to-end integration specifications located in `frontend/e2e/banking-flow.spec.ts` covering complete user and admin lifecycle flows (customer deposit, transfer, history, statement verification, admin account freeze/unfreeze, and double-entry reconciliation):

```powershell
cd frontend
npx playwright test --config=e2e/playwright.config.ts
```



