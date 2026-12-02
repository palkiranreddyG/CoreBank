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


---

## 6. Identity & Token Lifecycle (Module M2)

### 6.1 JWT Access Tokens
- **Algorithm:** HMAC-SHA256 (HS256) using JWT_SECRET (minimum 32 bytes / 256 bits, validated at startup).
- **Lifespan:** 15 minutes (900 seconds).
- **Claims:** sub (User ID), email, 
oles (e.g. CUSTOMER, ADMIN), jti (unique UUID), iat, and exp.
- **Validation:** Stateless verification in JwtAuthenticationFilter. Extracts user and checks active, unlocked account status.

### 6.2 Refresh Token Rotation & Family Revocation
- **Storage:** Stored exclusively as SHA-256 hashes in 
efresh_tokens. Cleartext tokens are never persisted in the database.
- **Cookie Security:** Delivered as HttpOnly, SameSite=Strict, Path=/api/v1/auth, Secure (in production).
- **Rotation:** Every /api/v1/auth/refresh request issues a new refresh token and invalidates the previous one (
evoked_at = now(), 
eplaced_by = <new_id>).
- **Reuse Detection:** If an already-revoked refresh token is re-presented, CoreBank detects token theft, immediately revokes all tokens sharing the same amily_id, and logs a TOKEN_REUSE_DETECTED audit event.

### 6.3 Account Lockout Policy
- **Threshold:** 5 consecutive failed login attempts locks the user account for 15 minutes (users.locked_until = now() + interval '15 minutes').
- **Reset:** Successful authentication resets ailed_login_count to 0 and clears locked_until.
- **Timing Attack Mitigation:** Authentication verifies password hash against a dummy BCrypt hash when an unknown email is supplied, preventing username enumeration through response latency analysis.

### 6.4 Rate Limiting
- **Policy:** In-memory sliding window limiter restricting requests to 10 requests per minute per client IP address on authentication pathways (`/api/v1/auth/login`, `/api/v1/auth/register`, `/api/v1/auth/refresh`).
- **Proxy Trust:** `X-Forwarded-For` header is only trusted when `corebank.security.trust-proxy=true` (default: `false`) to prevent IP spoofing attacks.
- **Response:** HTTP 429 Too Many Requests with standard error envelope code `RATE_LIMIT_EXCEEDED`.

---

## 7. Production Hardening (Module M7)

### 7.1 Production Profile (`application-prod.yml`)
- **JWT_SECRET:** Mandatory environment variable without default; application fails fast at startup if missing or shorter than 32 bytes (256 bits).
- **Swagger / OpenAPI:** Disabled completely (`springdoc.api-docs.enabled: false`, `springdoc.swagger-ui.enabled: false`).
- **Actuator Exposure:** Exposes only the health check endpoint (`/actuator/health`) with internal details hidden (`show-details: never`).
- **Connection Pool:** HikariCP configured with `maximum-pool-size: 20` and `connection-timeout: 5000` (5 seconds).
- **Cookies & Transport:** Secure flag strictly enforced on refresh token cookies; strict CORS whitelist via `CORS_ALLOWED_ORIGINS`.

### 7.2 Security Response Headers (`SecurityHeadersFilter.java`)
All API responses (`/api/**`) include defensive HTTP headers:
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: no-referrer`
- `Cache-Control: no-store, no-cache, must-revalidate`

### 7.3 Error Envelope & Information Leakage Prevention
- **Pool Exhaustion / Lock Timeout:** Connection pool timeouts map to `503 SERVICE_UNAVAILABLE`; lock timeouts and deadlocks map to `409 CONFLICT`. Internal JDBC exception details and stack traces are never exposed.
- **Uniform Error Envelopes:** All error responses adhere strictly to the `ErrorResponse` schema with correlation tracking.
- **Logging Hygiene:** Passwords, hashes, JWT secrets, and bearer tokens are never logged.

### 7.4 Residual Risks & Production Recommendations
1. **Distributed Rate Limiting:** The current rate limiter is an in-memory sliding window per JVM. In a multi-node horizontal deployment, an external distributed token bucket (e.g., Redis or Cloud WAF) should be placed in front of authentication endpoints.
2. **Reverse Proxy Configuration:** When deploying behind an ALB or reverse proxy, set `TRUST_PROXY=true` and configure the proxy to strip client-supplied `X-Forwarded-For` headers.
3. **Database Credentials:** In cloud environments (e.g., AWS ECS/EKS, GCP Cloud Run), secrets should be mounted via secret managers (AWS Secrets Manager / HashiCorp Vault) rather than static environment files.


---

## 8. AWS Cloud Infrastructure Security Controls (Module M12b)

The cloud deployment topology on AWS implements multi-layered perimeter defense and least-privilege identity access management:

### 8.1 Network Perimeter & Access Control
- **Unified Edge & Origin Access Control (OAC):**
  - Static frontend assets reside in a private S3 bucket with all public access blocked (`BlockPublicAcls`, `IgnorePublicAcls`, `BlockPublicPolicy`, `RestrictPublicBuckets`).
  - Access is granted exclusively to Amazon CloudFront using Origin Access Control (OAC) with condition `AWS:SourceArn` matching the CloudFront distribution ARN.
  - SPA and backend API endpoints (`/api/*`, `/actuator/*`) share the CloudFront edge domain, eliminating CORS attack surfaces and ensuring cookies remain first-party (`SameSite=Strict`).
- **CloudFront Managed Prefix List Restriction:**
  - The EC2 backend instance resides in a public subnet to avoid high-cost NAT Gateways, but its Security Group drops all direct ingress on port 8080 from the public internet.
  - Ingress on port 8080 is restricted strictly to the AWS CloudFront Origin-Facing Managed Prefix List (`com.amazonaws.global.cloudfront.origin-facing`). Requests bypassing CloudFront are dropped at the packet filter level.
- **RDS Isolation & Private Subnets:**
  - The Amazon RDS PostgreSQL database resides in private subnets across two Availability Zones (`ap-south-1a`, `ap-south-1b`) with `--no-publicly-accessible`.
  - The RDS Security Group allows inbound port 5432 exclusively from the backend EC2 Security Group.

### 8.2 Identity, Secrets & Privilege Boundaries
- **AWS Secrets Manager Integration:**
  - Database credentials (`corebank/prod/db-credentials`) and application secrets (`corebank/prod/app-secrets`) are stored in AWS Secrets Manager, encrypted with AWS KMS.
  - Secrets are retrieved at EC2 boot time by an IAM Instance Profile restricted to `secretsmanager:GetSecretValue` on `arn:aws:secretsmanager:ap-south-1:*:secret:corebank/prod/*`.
  - Zero credentials or API keys exist in git or disk-persisted configuration files.
- **Dual-Credential Database Access:**
  - In RDS, schema migrations are executed by `corebank_owner` (possessing DDL privileges).
  - Runtime application queries operate exclusively under `corebank_app` (possessing DML `SELECT`, `INSERT`, `UPDATE`; `DELETE` revoked).

### 8.3 Residual Risks & Production Hardening Roadmap
1. **CloudFront-to-EC2 Hop Encryption (Transport Security):**
   - *Current Implementation:* CloudFront terminates client TLS using the default `*.cloudfront.net` certificate and forwards requests to EC2 over HTTP port 8080, protected by the CloudFront managed prefix list.
   - *Production Roadmap:* Provision a custom domain (e.g., `bank.example.com`), attach an ACM certificate in `us-east-1` for CloudFront, place an Application Load Balancer (ALB) with an ACM certificate in front of EC2, and configure origin protocol policy to `HTTPS Only`.
2. **Single-AZ vs Multi-AZ Database Redundancy:**
   - *Current Implementation:* Single-AZ `db.t4g.micro` with automated 7-day backups and Point-In-Time Recovery (PITR) to maintain minimal development expenditure.
   - *Production Roadmap:* Enable RDS Multi-AZ replication with synchronous standby failover for zero-downtime availability.
3. **Web Application Firewall (WAF) & Rate Limiting:**
   - *Current Implementation:* Built-in in-memory sliding window rate limiter on auth routes (10 req/min/IP).
   - *Production Roadmap:* Attach AWS WAF to CloudFront with AWS Managed Rules (Core Rule Set, SQL Injection, Known Bad Inputs) and edge rate-based throttling rules.

---

## 9. Module 1 (v2) Security Controls & Residual Risks

### 9.1 Role Authorization Matrix (`CUSTOMER`, `TELLER`, `ADMIN`)
Enforced via both Spring Security URL rules (`SecurityConfig`) and `@PreAuthorize` method security:

| Capability / Endpoint Group | `CUSTOMER` | `TELLER` | `ADMIN` |
|---|---|---|---|
| Customer profile, accounts, transfers, MPIN, KYC submit, beneficiaries | Owner-only (`404` other) | `403` | `403` |
| Notifications (`GET`, `read`, `read-all`) | Owner-only (`404` other) | Owner-only | Owner-only |
| Transaction receipt (`GET /transactions/{ref}`) | Sender/Recipient only (`404` other) | Allowed | Allowed |
| Customer/Account/Transaction search (`GET /admin/...`) | `403` | Allowed | Allowed |
| KYC queue & document view (`GET /admin/kyc/submissions...`) | `403` | Allowed (`nosniff`, `attachment`) | Allowed |
| Branch deposits & withdrawals (`POST /admin/accounts/{id}/branch-*`) | `403` | Allowed | Allowed |
| KYC approve / reject (`POST /admin/kyc/{id}/approve\|reject`) | `403` | `403` | Allowed |
| Account freeze / unfreeze / close (`POST /admin/accounts/{id}/freeze\|unfreeze\|close`) | `403` | `403` | Allowed |
| Interest config/run, Audit logs, Reports, Reconciliation | `403` | `403` | Allowed |

### 9.2 Simulated Email OTP & MPIN Hardening
- **Simulated Email OTP:** 6-digit codes are BCrypt-hashed at rest (`email_otps`), expire in 10 minutes, lock verification after 5 wrong attempts, and limit resends to 3/hour. Only `DevSimulatedMailSender` (`dev`/`demo` profiles) logs or returns `devOtp`; `SilentMailSender` (`prod`) never logs OTP values. Login is blocked with generic `401` while `PENDING_EMAIL`.
- **Transaction MPIN:** 6-digit BCrypt-hashed in `user_mpins`, never logged and never included in idempotency request hashes. Weak/trivial patterns (`000000`, `123456`, repeated/sequential digits) are rejected. Three consecutive failures lock MPIN usage for 30 minutes (`429 MPIN_LOCKED`); a successful verification resets the counter.
- **Password Rotation:** `POST /api/v1/security/change-password` validates current password, enforces password policy, revokes all active refresh token families, and writes audit + notification records.

### 9.3 Recipient Verification Anti-Enumeration & Residual Privacy Risk
- **Controls:** `POST /api/v1/transfers/verify-recipient` validates 12-digit Luhn syntax, performs symmetric DB/crypto work with a 20 ms timing floor, returns identical `422 RECIPIENT_UNAVAILABLE` responses across all unavailable cases (unknown, frozen, closed, system, self, unapproved), enforces per-user (10/min, 60/hr) and per-IP (30/min) rate limits, and blocks lookups for 30 minutes at 20 failed lookups/hr. Verified lookups issue a 5-min, single-use, caller-bound, SHA-256-hashed token.
- **Residual Privacy Risk:** To prevent misdirected transfers, a verified lookup for an eligible recipient deliberately discloses `registeredName` and `maskedAccountNumber` (`****1234`) to an authenticated, KYC-approved customer who already possesses the exact 12-digit Luhn account number. Within the configured rate limits (10/min, 60/hr), an authenticated attacker with valid account numbers can resolve account holder names. Mitigation in production relies on distributed rate limiting (Redis/WAF) and anomaly monitoring on `RECIPIENT_LOOKUP_SUCCESS` / `RECIPIENT_LOOKUP_FAILED` audit events.

