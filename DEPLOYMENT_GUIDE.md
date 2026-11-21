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

---

## 7. Containerized Deployment (Docker Compose — Optional)

> [!NOTE]
> Standard local development uses native PostgreSQL on `localhost:5432`. Docker Compose is provided as an optional, self-contained deployment topology for verification and containerized testing.

CoreBank includes production-ready, multi-stage Dockerfiles for both services:
- **Backend (`backend/Dockerfile`):** Multi-stage build on Eclipse Temurin JDK 21 (Jammy), runtime on Temurin JRE 21, non-root user (`corebank` UID 10001), memory governance (`-XX:MaxRAMPercentage=70.0`), and Actuator healthchecks.
- **Frontend (`frontend/Dockerfile`):** Multi-stage build on Node 22 LTS, runtime on unprivileged non-root NGINX (`nginxinc/nginx-unprivileged:alpine`), SPA fallback routing, Gzip compression, strict security headers (CSP, X-Content-Type-Options, Referrer-Policy, frame-ancestors none), and `/api/` reverse proxy via template environment substitution (`BACKEND_URL`).

### Starting the Container Stack

1. Ensure your `.env` file is populated with required credentials (or use `.env.example` as a template).
2. Start the full application stack in detached mode:
   ```bash
   docker compose up -d --build
   ```
3. Verify container health status:
   ```bash
   docker compose ps
   ```
   All three services (`postgres`, `backend`, `frontend`) must report `healthy`.

4. Access the applications:
   - **Customer & Admin Portal:** `http://localhost:4200` or `http://localhost:80`
   - **Backend API Direct:** `http://localhost:8080/api/v1/ping`
   - **Backend Health Check:** `http://localhost:8080/actuator/health`

5. Stop and tear down the container stack:
   ```bash
   docker compose down -v
   ```

---

## 8. Continuous Integration Overview (GitHub Actions)

CoreBank enforces quality and security gates on every push and pull request to `main` via automated GitHub Actions workflows in `.github/workflows/`:

| Workflow | File | Trigger | Scope & Checks |
|----------|------|---------|----------------|
| **Backend CI** | `ci-backend.yml` | Push & PR (`backend/**`) | JDK 21, PostgreSQL 17 service container, role/schema bootstrap, full Maven test execution (`mvnw test`) with Maven cache. |
| **Frontend CI** | `ci-frontend.yml` | Push & PR (`frontend/**`) | Node 22 LTS, npm caching, reproducible install (`npm ci`), production bundle build (`npm run build`), and Vitest single-run test suite (`npm test`). |
| **Security Analysis** | `security.yml` | Push, PR & Weekly cron | Non-blocking security scans: Aqua Trivy filesystem scan, OWASP Dependency-Check, GitHub Dependency Review, and CodeQL static analysis. |
| **Docker Build** | `docker.yml` | Push & PR (`Dockerfile`, compose, source) | Validates multi-stage Docker builds for backend and frontend using Buildx without pushing images. |


