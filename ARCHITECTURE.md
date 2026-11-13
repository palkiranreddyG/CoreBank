# CoreBank — Architecture Specification

This document details the architectural layout, package structure, data flows, and concurrency models for the CoreBank Modular Monolith.

---

## 1. System Overview

CoreBank is architected as an enterprise-grade **Modular Monolith** designed for high throughput, strict financial accuracy, and zero data corruption. All core banking functions run in a single deployable artifact while maintaining rigid package-level boundary isolation.

```mermaid
flowchart TD
    Client["Client (Web Browser / Angular App)"]
    
    subgraph Edge ["Edge & Infrastructure Layer"]
        ReverseProxy["Reverse Proxy / NGINX / CloudFront"]
        CorrelationFilter["CorrelationIdFilter (UUID in MDC & Header)"]
        SecurityChain["Spring Security Filter Chain (Stateless JWT / RBAC)"]
    end
    
    subgraph Monolith ["CoreBank Modular Monolith (Spring Boot 3.4)"]
        subgraph Domains ["Domain Modules"]
            Identity["Identity Module"]
            Customer["Customer Module"]
            Account["Account Module"]
            Ledger["Double-Entry Ledger Module"]
            Interest["Interest Calculation Module"]
            Statement["Statement Module"]
            Admin["Admin Module"]
            Audit["Audit Module"]
        end
        
        Common["Common (Config, Error Envelope, Security, Money Domain)"]
    end
    
    subgraph Database ["PostgreSQL Relational Storage (Port 5432)"]
        FlywayOwner["corebank_owner (Schema Owner & Flyway Migrations)"]
        AppRole["corebank_app (Runtime: SELECT, INSERT, UPDATE - No DELETE)"]
        DBDev[("corebank_dev / corebank_test")]
    end

    Client -->|HTTPS / REST| ReverseProxy
    ReverseProxy --> CorrelationFilter
    CorrelationFilter --> SecurityChain
    SecurityChain --> Domains
    Domains --> Common
    Domains -->|Runtime Queries (corebank_app)| AppRole
    AppRole --> DBDev
    FlywayOwner -.->|Migrations (V0...Vn)| DBDev
```

---

## 2. Modular Monolith Package Structure

The backend source code under `com.corebank` is partitioned into distinct bounded contexts:

```text
com.corebank
├── identity/       # User credentials, JWT token lifecycle, refresh tokens, role assignments
├── customer/       # Customer profile, KYC status, address, verification lifecycle
├── account/        # Bank accounts, account number generator, status (ACTIVE, FROZEN, CLOSED)
├── ledger/         # Double-entry journal entries, posting legs, balance snapshots, idempotency
├── statement/      # Periodic statement generation, transaction search, PDF/CSV export
├── interest/       # Daily balance snapshots, average daily balance (ADB) calculation, monthly posting
├── admin/          # Backoffice controls, system health, audit log inspection, fee overrides
├── audit/          # Security and financial action audit logs (immutable)
└── common/         # Cross-cutting concerns:
    ├── config/     # Spring configs, OpenAPI, CorrelationIdFilter, ZoneId Asia/Kolkata
    ├── error/      # GlobalExceptionHandler, ApiException, Standard Error Envelope
    ├── security/   # SecurityFilterChain, AuthenticationEntryPoint, AccessDeniedHandler, CORS
    └── money/      # CurrencyCode (INR), Money record, Half-Even rounding math utilities
```

---

## 3. End-to-End Request Flow

Every incoming HTTP request traverses a hardened pipeline before reaching domain business logic:

```mermaid
sequenceDiagram
    autonumber
    actor User as Client / Browser
    participant Filter as CorrelationIdFilter
    participant Sec as SecurityFilterChain
    participant Ctrl as REST Controller (PingController)
    participant Svc as Domain Service
    participant Repo as JPA Repository
    participant DB as PostgreSQL (corebank_app)

    User->>Filter: GET /api/v1/ping (Optional X-Correlation-Id)
    Note over Filter: Extract or generate UUID.<br/>Bind to SLF4J MDC and add to Response Header.
    Filter->>Sec: Forward Request
    Note over Sec: Evaluate path permissions.<br/>Permit /api/v1/ping, /actuator/health.<br/>Reject unauthorized secured paths with 401/403 JSON.
    Sec->>Ctrl: Dispatch to Controller
    Ctrl->>Svc: Invoke Service Method
    Svc->>Repo: Query Database within @Transactional
    Repo->>DB: Execute SQL as corebank_app
    DB-->>Repo: Return Result
    Repo-->>Svc: Map Entity/Record
    Svc-->>Ctrl: Return DTO
    Ctrl-->>Sec: 200 OK + JSON Payload
    Sec-->>Filter: Response + Headers
    Note over Filter: MDC.remove('correlationId')
    Filter-->>User: 200 OK (Payload + X-Correlation-Id header)
```

---

## 4. Financial Transaction & Concurrency Model

All financial operations adhere to strict transactional contracts:

1. **Transaction Boundary:** Encapsulated within `@Transactional(isolation = Isolation.READ_COMMITTED)`.
2. **Deterministic Locking Sequence:** When multiple accounts are involved (e.g. transfers), row-level locks (`SELECT ... FOR UPDATE`) are acquired strictly in **ascending account ID order**:
   ```sql
   SELECT * FROM accounts WHERE id IN (:fromId, :toId) ORDER BY id ASC FOR UPDATE;
   ```
   This prevents deadlocks under high-concurrency cross-transfers.
3. **Post-Lock Validation:** Account status (must be `ACTIVE`) and available balance (`balance >= amount`) are validated **only after** acquiring the write lock.
4. **Balanced Journal Entry:**
   - Debit Leg: Amount decreases asset account or increases expense account.
   - Credit Leg: Amount increases liability account or decreases asset account.
   - Invariant check: `debits.sum() == credits.sum()`.
5. **Idempotency Enforcement:** Every transaction checks `idempotency_key` uniqueness in the database. Duplicate requests return the original transaction receipt immediately without re-executing.

