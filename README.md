# CoreBank

CoreBank is a modular-monolith core banking application built with Spring Boot 3, Java 21, PostgreSQL, Flyway, and Angular. It implements double-entry immutable ledger accounting, strict ACID transactions with pessimistic locking, and role-based access controls.

## Demo Video

### **[Watch Full Project Demo](https://drive.google.com/drive/folders/1UtaqCv5qctJrPFNDrPOrI0t-AMFxrWYe?usp=sharing)**

> **Demonstration Environment:** CoreBank is a local demonstration application. KYC verification is simulated, and no real money or external payment rails are connected. Registration OTPs and KYC decision emails are sent through the SMTP account you configure in `.env`.

## Screenshots

### CoreBank Landing Page

![CoreBank Landing Page](docs/assets/home.png)

### Customer Dashboard

![Customer dashboard](docs/assets/customer-dashboard.png)

### Admin Dashboard

![Admin dashboard](docs/assets/admin-dashboard.png)

### Teller Branch Operations

![Teller branch operations](docs/assets/teller-branch-operations.png)

## Demo Video & Technical Documentation

### [Watch Full Project Demo](https://drive.google.com/drive/folders/1UtaqCv5qctJrPFNDrPOrI0t-AMFxrWYe?usp=sharing)

### [View Technical Architecture Documentation](https://drive.google.com/drive/folders/1UtaqCv5qctJrPFNDrPOrI0t-AMFxrWYe?usp=sharing)

## Key Features

- **Customer Onboarding & Email OTP:** Self-registration with 6-digit email OTP verification, profile completion, and simulated KYC document submission (including Indian KYC document types and PAN/Form 60 fields).
- **Admin KYC Review & Auto-Account Creation:** Admins review pending KYC submissions and approve or reject with reasons; KYC approval automatically opens the customer's first Savings account.
- **Branch Operations (Teller & Admin):** Teller and Admin users can post branch deposits and withdrawals (cash, cheque, or DD) with receipt tracking.
- **MPIN-Secured Transfers & Recipient Verification:** Customers set a 6-digit MPIN, verify recipient account details via rate-limited verification tokens, and execute idempotent double-entry transfers.
- **Beneficiaries, Notifications & Receipts:** Saved beneficiary management, in-app notifications (plus live updates), and printable/structured transaction receipts.
- **Statements, Interest, Audit & Reconciliation:** Paginated transaction history and account statements, configurable savings interest accrual/payout runs, immutable audit logging, and double-entry balance reconciliation.

## Tech Stack & Architecture

- **Backend:** Java 21, Spring Boot 3.4, Spring Security, Spring Data JPA / JDBC, Spring Mail, Springdoc OpenAPI
- **Database & Migrations:** PostgreSQL with least-privilege roles (`corebank_owner` for schema migrations, `corebank_app` for runtime) and Flyway migrations (`V0`-`V7`)
- **Frontend:** Angular 21 standalone components, Angular Material, SCSS design tokens, dev proxy to `/api` and `/actuator`
- **Authentication:** Stateless JWT access tokens (`Authorization: Bearer`) paired with `HttpOnly` rotating refresh token cookies (`/api/v1/auth/refresh`)

## Prerequisites

- Java JDK 21
- Node.js 22 LTS and npm 10+
- PostgreSQL 16+ (with `psql` available on `PATH`)
- Git

## Environment Setup (`.env`)

Copy `.env.example` to `.env` (or let `.\scripts\setup-local-db.ps1` generate database and JWT secrets) and configure values locally. Never commit real credentials.

Key variables defined in `.env.example`:

- **Database:** `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_OWNER_USER`, `DB_OWNER_PASSWORD`
- **Auth & Admin Seed:** `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`
- **CORS & Profile:** `CORS_ALLOWED_ORIGINS`, `SPRING_PROFILES_ACTIVE`
- **SMTP Email:** `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `MAIL_FROM`, `SMTP_AUTH`, `SMTP_STARTTLS`, `SMTP_STARTTLS_REQUIRED`

**Email setup (Gmail example):** use `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587` with STARTTLS, your Gmail address as `SMTP_USERNAME` and `MAIL_FROM`, and a Google App Password (16 characters, no spaces) as `SMTP_PASSWORD`. App Passwords require 2-Step Verification. Without SMTP settings, new-customer registration cannot send OTP emails; the seeded demo accounts below work without it.

## Running Locally

1. **Initialize PostgreSQL roles, databases (`corebank_dev`, `corebank_test`), and `.env`:**
   ```powershell
   $env:PGADMIN_PASSWORD = "your_postgres_superuser_password"
   .\scripts\setup-local-db.ps1
   ```

2. **Seed demo data (runs the `demo` profile and exits):**
   ```powershell
   .\scripts\seed-demo.ps1
   ```

3. **Start the backend API:**
   ```powershell
   .\scripts\run-backend.ps1
   ```

4. **Start the frontend dev server (in a separate terminal):**
   ```powershell
   cd frontend
   npm install
   npm start
   ```

5. **Local URLs:**
   - Frontend App: `http://localhost:4200`
   - Backend API: `http://localhost:8080`
   - Ping Endpoint: `http://localhost:8080/api/v1/ping`
   - Health Endpoint: `http://localhost:8080/actuator/health`
   - Swagger UI (`dev` profile): `http://localhost:8080/swagger-ui.html`

If port 8080 or 4200 is already in use, stop the old process and start again.

## Demo Logins & Roles

Demo credentials below are seeded by `.\scripts\seed-demo.ps1` (`DemoDataRunner`) for local testing only:

| Role | Name | Email | Password | MPIN | Notes |
|------|------|-------|----------|------|-------|
| `ADMIN` | Administrator | `admin@corebank.local` | *(from `.env` `ADMIN_PASSWORD`)* | - | Full backoffice access |
| `TELLER` | Branch Teller | `teller@demo.corebank.local` | `DemoTeller@2024` | - | Branch counter operations |
| `CUSTOMER` | Alice Sharma | `alice@demo.corebank.local` | `DemoAlice@2024` | `482916` | `KYC_APPROVED`, Savings + Current |
| `CUSTOMER` | Bob Mehta | `bob@demo.corebank.local` | `DemoBob@2024` | `739284` | `KYC_APPROVED`, Savings |
| `CUSTOMER` | Carol Nair | `carol@demo.corebank.local` | `DemoCarol@2024` | `258369` | `KYC_APPROVED`, Savings |
| `CUSTOMER` | Dave Patel | `dave@demo.corebank.local` | `DemoDave@2024` | `619473` | `KYC_APPROVED`, Savings + Frozen Current |
| `CUSTOMER` | Eve Verma | `eve@demo.corebank.local` | `DemoEve@2024` | - | `KYC_PENDING` |
| `CUSTOMER` | Frank Rao | `frank@demo.corebank.local` | `DemoFrank@2024` | - | `KYC_REJECTED` |

### Role Capabilities

- **`CUSTOMER`:** Register and verify email via OTP, complete profile and submit KYC, open accounts, set/change MPIN, verify recipients and make MPIN-secured transfers, manage beneficiaries, and view transaction history, receipts, statements, and notifications.
- **`TELLER`:** Post branch deposits and withdrawals, and view the KYC queue, customers, accounts, and transactions (read-only).
- **`ADMIN`:** All teller capabilities plus approve/reject KYC, freeze/unfreeze/close accounts, view admin dashboard metrics, configure and run interest payouts, inspect audit logs, and run double-entry reconciliation.

## Testing & Verification

- **Backend tests (against `corebank_test`):**
  ```powershell
  .\scripts\test-backend.ps1
  ```
- **Frontend unit tests (Vitest):**
  ```powershell
  cd frontend
  npm test
  ```
- **Frontend production build check:**
  ```powershell
  cd frontend
  npx ng build
  ```
- **Playwright E2E tests (requires running frontend and backend):**
  ```powershell
  cd frontend
  npx playwright test --config=e2e/playwright.config.ts
  ```
- **Negative API security checks (requires running backend on `:8080` with demo data):**
  ```powershell
  .\scripts\negative-tests.ps1
  ```

## Project Structure

```text
CoreBank/
├── backend/                  # Spring Boot 3 (Java 21) modular monolith & Flyway V0-V7
├── frontend/                 # Angular 21 standalone app, Vitest, and Playwright E2E specs
├── scripts/                  # Local setup, demo seed, and test runners
└── docs/                     # Screenshots and design references
```

## Documentation

- [ARCHITECTURE.md](ARCHITECTURE.md): System architecture, modular monolith design, and transaction flows.
- [API_DOCUMENTATION.md](API_DOCUMENTATION.md): REST API endpoint contracts and schemas.
- [DATABASE_DESIGN.md](DATABASE_DESIGN.md): PostgreSQL roles, schema design, and ledger constraints.
- [SECURITY_DOCUMENTATION.md](SECURITY_DOCUMENTATION.md): Authentication, JWT/cookie security, and role boundaries.
- [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md): Local environment setup, database provisioning, Docker and CI.
- [TECHNICAL_DECISIONS.md](TECHNICAL_DECISIONS.md): Architectural Decision Records (ADRs).
- [DESIGN.md](DESIGN.md): UI design system tokens, typography, and palette.
- [LEARNING_GUIDE.md](LEARNING_GUIDE.md): Walkthrough of core banking concepts and implementation details.
- [LICENSE](LICENSE): Project license.
