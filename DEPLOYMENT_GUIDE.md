# CoreBank — Local Deployment Guide

This guide details the exact, tested procedures for provisioning the local development environment, database roles, backend service, and frontend client on Windows.

---

## 1. Prerequisites

Ensure the following tools are installed and available on your system:

| Tool | Required Version | Verification Command |
|------|------------------|----------------------|
| **Java JDK** | 21 LTS (Temurin / Adoptium) | `java -version` |
| **Node.js** | LTS (v22.x) | `node -v` |
| **npm** | 10.x+ | `npm -v` |
| **Git** | 2.40+ | `git --version` |
| **PostgreSQL** | 16+ (tested on 18.7) | `psql --version` |

Set the PostgreSQL superuser password in your environment before database provisioning:
```powershell
$env:PGADMIN_PASSWORD = "YourPostgresSuperuserPassword"
```

---

## 2. Database Provisioning

Run the idempotent database initialization script from the workspace root:

```powershell
& ".\scripts\setup-local-db.ps1"
```

This script will:
1. Verify `$env:PGADMIN_PASSWORD`.
2. Generate cryptographically strong random passwords for `corebank_owner` and `corebank_app`.
3. Create or update roles `corebank_owner` and `corebank_app`.
4. Create or configure databases `corebank_dev` and `corebank_test`.
5. Apply least-privilege default grants (SELECT, INSERT, UPDATE on tables; USAGE, SELECT on sequences; DELETE revoked).
6. Write connection credentials to the gitignored `.env` file.
7. Verify successful connectivity for both roles to both databases.

Verify that `.env` is ignored by Git:
```powershell
git check-ignore .env
```

---

## 3. Running Backend Tests

Execute the automated integration test suite against `corebank_test`:

```powershell
& ".\scripts\test-backend.ps1"
```

This loads `.env`, sets `DB_NAME=corebank_test`, sets `SPRING_PROFILES_ACTIVE=test`, sets `MAVEN_OPTS=-Xmx768m`, and runs Maven tests sequentially.

---

## 4. Running the Backend Service

To start the Spring Boot backend service on port 8080:

```powershell
& ".\scripts\run-backend.ps1"
```

Verify service availability:
- **Ping Check:**
  ```powershell
  curl http://localhost:8080/api/v1/ping
  ```
  Expected output: `{"status":"ok","service":"corebank"}`
- **Health Check:**
  ```powershell
  curl http://localhost:8080/actuator/health
  ```
  Expected output: `{"status":"UP"}`
- **Swagger Documentation:** `http://localhost:8080/swagger-ui.html`

---

## 5. Running the Frontend Application

1. Navigate to the frontend directory:
   ```powershell
   Set-Location ".\frontend"
   ```
2. Build the production bundle:
   ```powershell
   npm run build
   ```
3. Run the unit tests (Vitest):
   ```powershell
   npm test
   ```
4. Start the development server with the backend proxy enabled:
   ```powershell
   npm start
   ```
5. Open your browser at `http://localhost:4200`. The frontend will call `/api/v1/ping` through the Angular dev server proxy to `http://localhost:8080` and display the live status card with the service name and correlation ID.

---

## 6. Cleanup & Stopping Services

When finished testing or developing:
- Stop the backend process: press `Ctrl + C` in the backend terminal window.
- Stop the frontend process: press `Ctrl + C` in the frontend terminal window.
- Ensure no orphaned Java or Node processes remain bound to ports 8080 or 4200.

