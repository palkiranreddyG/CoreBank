# CoreBank — Security Architecture & Guidelines

This document details the security principles, secrets management, privilege boundaries, and access control configurations governing CoreBank.

---

## 1. Secrets Management

- **Zero Cleartext Credentials in Code & Git:** Hardcoding passwords, JWT secrets, private keys, or API tokens in source code, configuration files, or commit history is strictly prohibited.
- **Environment Isolation (`.env`):** Local secrets are stored exclusively in the gitignored `.env` file in the workspace root.
- **Verification Rule:** The `.env` file is validated with `git check-ignore .env` to guarantee it is excluded from git tracking. An `.env.example` file provides sanitized template placeholders.
- **Script Logging Hygiene:** Automation scripts (`setup-local-db.ps1`, `run-backend.ps1`, `test-backend.ps1`) never print, display, or echo secret values to the terminal or logs.

---

## 2. Database Least-Privilege Separation

CoreBank enforces relational defense-in-depth:

1. **Owner Role (`corebank_owner`):**
   - Owns all database schemas, tables, and sequences.
   - Used exclusively by Flyway for schema migrations.
   - Denied to runtime application web requests.
2. **Runtime Application Role (`corebank_app`):**
   - Possesses `CONNECT` and `USAGE` privileges.
   - Granted `SELECT`, `INSERT`, `UPDATE` on application tables.
   - `DELETE` privilege is revoked on core financial and audit tables.
   - Has `NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`, and `NOINHERIT`.

---

## 3. Temporary M0 Security Configuration

> [!WARNING]
> **Temporary Milestone Configuration:** The security filter chain configured in Module M0 is a minimal bootstrap implementation. It permits `/actuator/health`, `/api/v1/ping`, and OpenAPI documentation, while denying all other endpoints with a sanitized JSON 401/403 error.
> **This configuration will be completely replaced in Module M2 (Identity & Access Management)** with stateless JWT authentication, password hashing (BCrypt/Argon2), refresh tokens, and granular Role-Based Access Control (RBAC).

### Active M0 Filter Chain (`SecurityConfig.java`):

- **Stateless Sessions:** `SessionCreationPolicy.STATELESS` ensures no server-side HTTP session state is stored.
- **CSRF Protection:** Disabled for stateless REST APIs.
- **Exception Sanitization:**
  - `AuthenticationEntryPoint` returns HTTP 401 JSON:
    `{"status": 401, "error": "Unauthorized", "message": "Authentication required to access requested resource"}`
  - `AccessDeniedHandler` returns HTTP 403 JSON:
    `{"status": 403, "error": "Forbidden", "message": "Access is denied for requested resource"}`
- **Information Leakage Prevention:** Stack traces and internal server exception classes are completely withheld from API responses (`server.error.include-stacktrace: never`).

---

## 4. Cross-Origin Resource Sharing (CORS)

- **Allowed Origins:** Configured via `CORS_ALLOWED_ORIGINS` (default `http://localhost:4200` for the Angular frontend).
- **Allowed Methods:** `GET`, `POST`, `PUT`, `DELETE`, `PATCH`, `OPTIONS`.
- **Allowed Headers:** Wildcard `*` to allow custom headers (e.g. `X-Correlation-Id`, `Authorization`).
- **Exposed Headers:** `X-Correlation-Id`, `Authorization`.
- **Credentials:** `allowCredentials(true)` enabled for secure authorization exchanges.

---

## 5. Request Tracing & Correlation

- Every request is tagged with an `X-Correlation-Id` header (either propagated from the client or generated as a UUID via `CorrelationIdFilter`).
- Bound to SLF4J `MDC` for correlation across all application logs.
- Cleared in a `finally` block to prevent thread pool contamination.

