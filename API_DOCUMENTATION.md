# CoreBank — API Documentation

This document describes the foundational REST endpoints exposed by the CoreBank backend service for Module M0.

---

## 1. Overview & Interactive Documentation

- **Base URL:** `http://localhost:8080`
- **OpenAPI Specification (JSON):** `http://localhost:8080/v3/api-docs`
- **Swagger UI Interactive Console:** `http://localhost:8080/swagger-ui.html`

All requests and responses use `application/json;charset=UTF-8` unless otherwise noted.

---

## 2. Global Headers

| Header | Type | Description |
|--------|------|-------------|
| `X-Correlation-Id` | Optional (Request) | Unique request trace UUID. If omitted by the client, the backend automatically generates one. |
| `X-Correlation-Id` | Always (Response) | Echoed or generated UUID for end-to-end distributed tracing across logs and client sessions. |

---

## 3. Endpoints

### 3.1 Ping Endpoint

Verifies service connectivity, readiness, and routing health through API gateways and frontend proxies.

- **URL:** `/api/v1/ping`
- **Method:** `GET`
- **Authentication:** Public (No credentials required)
- **Response Headers:**
  - `Content-Type: application/json`
  - `X-Correlation-Id: <uuid>`

#### Successful Response (HTTP 200 OK)

```json
{
  "status": "ok",
  "service": "corebank"
}
```

#### Example cURL

```bash
curl -i -X GET http://localhost:8080/api/v1/ping \
  -H "X-Correlation-Id: f47ac10b-58cc-4372-a567-0e02b2c3d479"
```

---

### 3.2 Health Check Endpoint

Exposes Spring Boot Actuator application health status. Configured strictly in minimal mode with no sensitive internal details exposed.

- **URL:** `/actuator/health`
- **Method:** `GET`
- **Authentication:** Public
- **Response Headers:**
  - `Content-Type: application/vnd.spring-boot.actuator.v3+json`
  - `X-Correlation-Id: <uuid>`

#### Successful Response (HTTP 200 OK)

```json
{
  "status": "UP"
}
```

#### Example cURL

```bash
curl -i -X GET http://localhost:8080/actuator/health
```

---

## 4. Standard Error Response Envelope

When an unauthenticated or unauthorized client attempts to access a protected or unmapped resource, CoreBank returns a sanitized JSON error envelope without stack traces:

#### Unauthorized Error (HTTP 401)

```json
{
  "status": 401,
  "error": "Unauthorized",
  "message": "Authentication required to access requested resource"
}
```

#### Forbidden Error (HTTP 403)

```json
{
  "status": 403,
  "error": "Forbidden",
  "message": "Access is denied for requested resource"
}
```


---

## 4. Authentication Endpoints (Module M2)

### 4.1 Register Customer
- **URL:** /api/v1/auth/register
- **Method:** POST
- **Authentication:** Public
- **Request Body:**
  `json
  {
    "email": "customer@example.com",
    "password": "Password123!",
    "fullName": "Jane Doe",
    "phone": "9876543210",
    "dateOfBirth": "1995-05-15",
    "address": "123 Financial Way"
  }
  `
- **Responses:**
  - 201 Created: User and customer profile created.
  - 400 Bad Request: Validation failure (underage, weak password).
  - 409 Conflict: Email or phone already registered (RESOURCE_ALREADY_EXISTS).

### 4.2 Login
- **URL:** /api/v1/auth/login
- **Method:** POST
- **Authentication:** Public
- **Request Body:**
  `json
  {
    "email": "customer@example.com",
    "password": "Password123!"
  }
  `
- **Responses:**
  - 200 OK: Returns { "accessToken": "...", "expiresIn": 900, "user": { ... } } and sets HttpOnly efreshToken cookie.
  - 401 Unauthorized: Generic error on invalid credentials or locked account.

### 4.3 Refresh Token Rotation
- **URL:** /api/v1/auth/refresh
- **Method:** POST
- **Authentication:** Public (requires efreshToken cookie)
- **Headers:** Origin must match allowed origins.
- **Responses:**
  - 200 OK: Returns new access token and issues rotated efreshToken cookie.
  - 401 Unauthorized: Expired, missing, or revoked token. If reuse is detected, all tokens in the family are revoked.

### 4.4 Logout
- **URL:** /api/v1/auth/logout
- **Method:** POST
- **Authentication:** Public
- **Responses:**
  - 200 OK: Revokes active refresh token family and clears the cookie (Max-Age=0).

### 4.5 Admin Health Ping
- **URL:** /api/v1/admin/ping
- **Method:** GET
- **Authentication:** Required (ROLE_ADMIN authority via Bearer JWT)
- **Responses:**
  - 200 OK: { "status": "ok", "role": "admin" }
  - 401 Unauthorized: Missing or invalid Bearer token.
  - 403 Forbidden: Authenticated user lacks ADMIN role.

---

## 5. Customers & Accounts Endpoints (Module M3a)

### 5.1 Customer Profile Inquiries
- **URL:** /api/v1/customers/me
- **Method:** GET
- **Authentication:** Bearer JWT required (caller's customer profile)
- **Response (200 OK):**
  `json
  {
    "id": 1,
    "userId": 1,
    "fullName": "Jane Doe",
    "phone": "9876543210",
    "dateOfBirth": "1994-06-20",
    "address": "100 MG Road, Bengaluru",
    "status": "ACTIVE",
    "createdAt": "2026-11-13T10:00:00Z",
    "updatedAt": "2026-11-13T10:00:00Z"
  }
  `

### 5.2 Update Customer Profile
- **URL:** /api/v1/customers/me
- **Method:** PUT
- **Authentication:** Bearer JWT required
- **Request Body:**
  `json
  {
    "fullName": "Jane Doe Jr",
    "phone": "9876543211",
    "address": "200 Indiranagar, Bengaluru"
  }
  `
- **Responses:**
  - 200 OK: Profile successfully updated.
  - 400 Bad Request: Validation failure on name, phone, or address.
  - 409 Conflict: Phone number already registered to another customer (RESOURCE_ALREADY_EXISTS).

### 5.3 Open Account
- **URL:** /api/v1/accounts
- **Method:** POST
- **Authentication:** Bearer JWT required
- **Request Body:**
  `json
  {
    "type": "SAVINGS"
  }
  `
- **Responses:**
  - 201 Created: Returns newly opened account with 12-digit Luhn account number and 0.00 balance.
  - 400 Bad Request: Invalid type (must be SAVINGS or CURRENT).
  - 422 Unprocessable Entity: Maximum 5 non-closed accounts exceeded (ACCOUNT_LIMIT_EXCEEDED) or customer suspended/closed (CUSTOMER_NOT_ACTIVE).

### 5.4 List Caller's Accounts
- **URL:** /api/v1/accounts
- **Method:** GET
- **Authentication:** Bearer JWT required
- **Response (200 OK):** List of accounts belonging to the authenticated customer.

### 5.5 Get Account By ID
- **URL:** /api/v1/accounts/{id}
- **Method:** GET
- **Authentication:** Bearer JWT required
- **Responses:**
  - 200 OK: Account details (unmasked account number for owner).
  - 404 Not Found: Account does not exist or belongs to another customer (never returns 403).

### 5.6 Admin Account Status Management
- **Endpoints:**
  - POST /api/v1/admin/accounts/{id}/freeze
  - POST /api/v1/admin/accounts/{id}/unfreeze
  - POST /api/v1/admin/accounts/{id}/close
- **Authentication:** ROLE_ADMIN required
- **Request Body:**
  `json
  {
    "reason": "Audit hold per compliance team"
  }
  `
- **Responses:**
  - 200 OK: Account transitioned with updated status.
  - 400 Bad Request: Reason missing or shorter than 5 characters.
  - 403 Forbidden: Caller lacks ADMIN role.
  - 422 Unprocessable Entity: Invalid transition, non-zero balance on close, or attempting to modify a SYSTEM account.

---

## 6. Deposits, Withdrawals & Idempotency (Module M4a)

### 6.1 Cash Deposit
- **URL:** /api/v1/accounts/{id}/deposits
- **Method:** POST
- **Authentication:** Bearer JWT required (customer must own account)
- **Headers:** Idempotency-Key: <UUID> (Required)
- **Request Body:**
  `json
  {
    "amount": 1500.00,
    "description": "Cash deposit"
  }
  `
- **Responses:**
  - 201 Created: Returns { "transactionId": 1, "reference": "TXN-20261113-ABC1234567", "type": "DEPOSIT", "amount": 1500.00, "balanceAfter": 1500.00, "createdAt": "..." }
  - 200 OK: Idempotent replay of previously completed request, accompanied by Idempotent-Replay: true response header.
  - 400 Bad Request: Missing/malformed Idempotency-Key or invalid amount (zero, negative, >2 decimals, >200,000.00 limit).
  - 404 Not Found: Account does not exist, belongs to another customer, or is a system account.
  - 409 Conflict: Concurrent request in progress for this key.
  - 422 Unprocessable Entity: Account inactive (ACCOUNT_INACTIVE) or key reused with different body (IDEMPOTENCY_KEY_REUSED).

### 6.2 Cash Withdrawal
- **URL:** /api/v1/accounts/{id}/withdrawals
- **Method:** POST
- **Authentication:** Bearer JWT required (customer must own account)
- **Headers:** Idempotency-Key: <UUID> (Required)
- **Request Body:**
  `json
  {
    "amount": 500.00,
    "description": "ATM cash withdrawal"
  }
  `
- **Responses:**
  - 201 Created: Transaction executed, balance deducted, double-entry ledger posted.
  - 200 OK: Idempotent replay with Idempotent-Replay: true header.
  - 400 Bad Request: Invalid amount or missing idempotency key.
  - 404 Not Found: Account not found or unauthorized.
  - 409 Conflict: Concurrent in-progress request.
  - 422 Unprocessable Entity: Insufficient funds (INSUFFICIENT_FUNDS), daily limit of 100,000.00 exceeded (DAILY_WITHDRAWAL_LIMIT_EXCEEDED), account inactive, or key parameter mismatch.

### 6.3 Idempotency Lifecycle
- Every mutating ledger operation requires a client-generated UUID in Idempotency-Key.
- Hashes method + path + normalized body using SHA-256.
- Cached responses expire after 24 hours.
- Failed operations (e.g. insufficient funds) roll back the uncommitted transaction including the idempotency record, allowing clean retries with the same key.

---

## 7. Account Transfers (Module M4b)

### 7.1 Customer-to-Customer Transfer
- **URL:** `/api/v1/transfers`
- **Method:** `POST`
- **Authentication:** Bearer JWT required (customer must own source account)
- **Headers:** `Idempotency-Key: <UUID>` (Required)
- **Request Body:**
  ```json
  {
    "fromAccountId": 10,
    "toAccountNumber": "100000000024",
    "amount": 2500.00,
    "description": "Monthly rent payment"
  }
  ```
- **Responses:**
  - 201 Created: `{ "transactionId": 12, "reference": "TXN-20261113-ABC1234567", "type": "TRANSFER", "amount": 2500.00, "fromAccountId": 10, "toMaskedAccount": "****0024", "balanceAfter": 7500.00, "createdAt": "..." }`
  - 200 OK: Idempotent replay of previously completed transfer (`Idempotent-Replay: true`).
  - 400 Bad Request: Missing/malformed idempotency key or invalid amount.
  - 404 Not Found: Source or destination account not found, or source account belongs to another customer.
  - 409 Conflict: Concurrent request in progress for idempotency key.
  - 422 Unprocessable Entity: Self-transfer rejection (`TRANSFER_TO_SELF`), insufficient funds (`INSUFFICIENT_FUNDS`), daily transfer limit exceeded (`DAILY_TRANSFER_LIMIT_EXCEEDED`), or account not active (`ACCOUNT_INACTIVE`).

---

## 8. Transaction History, Statements & Reconciliation (Module M5)

### 8.1 Transaction History
- **URL:** `/api/v1/accounts/{id}/transactions`
- **Method:** `GET`
- **Authentication:** Bearer JWT required (customer must own account; returns 404 otherwise)
- **Query Parameters:**
  - `page`: Page index (default: 0)
  - `size`: Page size, max 100 (default: 20)
  - `sort`: `desc` (default) or `asc` (sorted by `posted_at`, ties broken by `entry_id`)
  - `from`: Start date filter (`YYYY-MM-DD`, Asia/Kolkata timezone)
  - `to`: End date filter (`YYYY-MM-DD`, inclusive)
  - `type`: Optional transaction type filter (`DEPOSIT`, `WITHDRAWAL`, `TRANSFER`, `INTEREST`)
- **Responses:**
  - 200 OK: Paginated response with items containing `transactionId`, `reference`, `type`, `direction` (`DEBIT`/`CREDIT`), `amount`, `balanceAfter`, `description`, `counterparty` (masked to last 4 digits, e.g. `********0024`), and `postedAt`, alongside `page`, `size`, `totalElements`, and `totalPages`.
  - 404 Not Found: Account not found or caller is not owner.

### 8.2 Mini-Statement
- **URL:** `/api/v1/accounts/{id}/mini-statement`
- **Method:** `GET`
- **Authentication:** Bearer JWT required (customer must own account; returns 404 otherwise)
- **Responses:**
  - 200 OK: Array of last 10 posted ledger entries in descending order with the same item shape as transaction history.
  - 404 Not Found: Account not found or caller is not owner.

### 8.3 Account Statement
- **URL:** `/api/v1/accounts/{id}/statement`
- **Method:** `GET`
- **Authentication:** Bearer JWT required (customer must own account; returns 404 otherwise)
- **Query Parameters:**
  - `from`: Start date (`YYYY-MM-DD`, required for periodic statement)
  - `to`: End date (`YYYY-MM-DD`, required, max range 366 days)
  - `page`: Optional pagination page index
  - `size`: Optional pagination page size (max 100)
- **Responses:**
  - 200 OK: `{ "account": { "accountNumber": "********1234", "type": "SAVINGS" }, "from": "...", "to": "...", "openingBalance": 1000.00, "closingBalance": 1300.00, "totalDebits": 200.00, "totalCredits": 500.00, "entries": [{ "lineNumber": 1, "postedAt": "...", "reference": "...", "description": "...", "debit": 200.00, "credit": 0.00, "runningBalance": 800.00 }] }`
  - 400 Bad Request: Date range exceeds 366 days, or `from` date after `to` date.
  - 404 Not Found: Account not found or caller is not owner.

### 8.4 Administrative Reconciliation
- **URL:** `/api/v1/admin/reconciliation`
- **Method:** `GET`
- **Authentication:** Bearer JWT required with `ROLE_ADMIN` authority (returns 403 Forbidden for customers, 401 for unauthenticated)
- **Responses:**
  - 200 OK: `{ "status": "OK" | "MISMATCH", "accountsChecked": 91, "transactionsChecked": 255, "mismatches": [...] }`
  - 403 Forbidden: Caller lacks admin role.

---

## 9. Interest Configuration & Monthly Job Endpoints (Module M6a)

### 9.1 Trigger Monthly Interest Run
- **Method / Path:** `POST /api/v1/admin/interest/run`
- **Authentication:** Bearer JWT required with `ROLE_ADMIN` authority.
- **Request Body:**
  ```json
  {
    "month": "2024-05"
  }
  ```
- **Rules:** Only past calendar months in `Asia/Kolkata` are allowed. Current or future months return HTTP 422 `INVALID_PERIOD`. Deterministic transaction reference `INT-<accountId>-<yyyyMM>`. Idempotent: repeated runs skip already credited accounts.
- **Responses:**
  - 200 OK:
    ```json
    {
      "processed": 10,
      "credited": 7,
      "skipped": 3,
      "failed": 0,
      "totalInterest": 341.25
    }
    ```
  - 422 Unprocessable Entity: Current or future month requested.
  - 403 Forbidden: Caller lacks `ROLE_ADMIN`.

### 9.2 List Interest Configurations
- **Method / Path:** `GET /api/v1/admin/interest/config`
- **Authentication:** Bearer JWT required with `ROLE_ADMIN` authority.
- **Responses:**
  - 200 OK:
    ```json
    [
      {
        "id": 2,
        "annualRate": 5.5000,
        "effectiveFrom": "2024-04-01",
        "createdAt": "2024-03-15T10:00:00Z"
      },
      {
        "id": 1,
        "annualRate": 3.5000,
        "effectiveFrom": "2020-01-01",
        "createdAt": "2020-01-01T00:00:00Z"
      }
    ]
    ```

### 9.3 Create Interest Configuration
- **Method / Path:** `POST /api/v1/admin/interest/config`
- **Authentication:** Bearer JWT required with `ROLE_ADMIN` authority.
- **Request Body:**
  ```json
  {
    "annualRate": 4.5000,
    "effectiveFrom": "2025-01-01"
  }
  ```
- **Rules:** `annualRate` between 0 and 100. `effectiveFrom` must be today or in the future (past dates return 422 `INVALID_EFFECTIVE_DATE`). Duplicate effective date returns 422 `CONFIG_EXISTS`.
- **Responses:**
  - 201 Created: returns created configuration object with assigned ID.
  - 422 Unprocessable Entity: Past effective date or duplicate effective date.
  - 400 Bad Request: Missing or invalid rate/date format.
  - 403 Forbidden: Caller lacks `ROLE_ADMIN`.

---

## 10. Admin Search, Reports & Statistics (Module M6b)

All endpoints require `ROLE_ADMIN` authority via Bearer JWT, support parameterized SQL querying, and enforce pagination (default page=0, default size=20, max size=100).

### 10.1 Customer Search & Details
- **List / Search:** `GET /api/v1/admin/customers?q={search}&status={status}&page={page}&size={size}`
  - Partial, case-insensitive match on name, email, or phone.
  - Returns paginated list with masked email (`c***r@domain.com`), masked phone (`******3210`), status, created timestamp, and account count.
- **Customer Profile & Accounts:** `GET /api/v1/admin/customers/{id}`
  - Returns customer profile (masked email/phone) and list of associated accounts (full account numbers for admin).

### 10.2 Account Search
- **Method / Path:** `GET /api/v1/admin/accounts?q={search}&type={type}&status={status}&page={page}&size={size}`
  - Search by account number or customer name.
  - Excludes nothing; includes system accounts flagged with `kind=SYSTEM` and retail accounts with `kind=CUSTOMER`. Full account numbers visible.

### 10.3 Transaction Inspector
- **Method / Path:** `GET /api/v1/admin/transactions?from={from}&to={to}&type={type}&accountNumber={accountNumber}&page={page}&size={size}`
  - Filter by date range, transaction type, or account number.
  - Returns reference, type, amount, created timestamp, and masked source/destination accounts (`********1234`).

### 10.4 Monthly Financial Summary Report
- **Method / Path:** `GET /api/v1/admin/reports/monthly-summary?year={year}`
  - Returns 12 monthly summaries in business zone `Asia/Kolkata` with deposit count/total, withdrawal count/total, transfer count/total, and interest count/total.

### 10.5 Admin Dashboard Statistics
- **Method / Path:** `GET /api/v1/admin/reports/stats`
  - Returns: `totalCustomers`, `activeAccounts`, `frozenAccounts`, `closedAccounts`, `totalCustomerBalance` (customer accounts only), `transactionsToday`, `transactionsThisMonth`, and `depositsToday`/`withdrawalsToday` totals in `Asia/Kolkata`.

### 10.6 Top Accounts by Volume
- **Method / Path:** `GET /api/v1/admin/reports/top-accounts?n={n}&from={from}&to={to}`
  - Top N customer accounts (default 10, max 50) ranked by total transaction volume and entry count using SQL `RANK() OVER (ORDER BY volume DESC)`. Account numbers masked.

### 10.7 Monthly Interest Accruals Report
- **Method / Path:** `GET /api/v1/admin/reports/interest?month=yyyy-MM`
  - Accruals for specified calendar month: masked account number, average daily balance, annual rate, interest amount, status, failure reason.
  - Returns summary totals: `creditedCount`, `totalInterest`, `skipped`, `failed`.

### 10.8 Historical Audit Log Viewer
- **Method / Path:** `GET /api/v1/admin/audit?actor={actorUserId}&action={action}&from={from}&to={to}&page={page}&size={size}`
  - Append-only audit events ordered newest first with stored JSON details and correlation IDs.

---

## 11. Module 1 (v2) — Roles, Branch Operations, Onboarding, Security & Notifications

### 11.1 Removed Endpoints
- `POST /api/v1/accounts/{id}/deposits` — **Removed** (returns `404 Not Found`). Replaced by employee branch deposits.
- `POST /api/v1/accounts/{id}/withdrawals` — **Removed** (returns `404 Not Found`). Replaced by employee branch withdrawals.

### 11.2 Onboarding, Simulated Email OTP & Profile Completion
- `POST /api/v1/auth/register` — Public. Creates user and customer in `PENDING_EMAIL` status and dispatches a simulated 6-digit OTP (BCrypt-hashed, 10-min expiry). Login is blocked until verified. Under `dev`/`demo` profiles only, `devOtp` is returned in JSON and `X-Dev-Otp` header.
- `POST /api/v1/auth/verify-email` — Public. Body: `{email, otp}`. Max 5 attempts. Transitions user to `ACTIVE` and customer to `EMAIL_VERIFIED`.
- `POST /api/v1/auth/resend-otp` — Public. Body: `{email}`. Limited to 3 resends per hour (`429 RATE_LIMIT_EXCEEDED`).
- `PUT /api/v1/customers/me/profile-completion` — `ROLE_CUSTOMER`. Body: `{address, occupation, incomeBand}`. Transitions customer from `EMAIL_VERIFIED` to `PROFILE_COMPLETE`.

### 11.3 Simulated KYC Workflow
> **Simulated KYC Notice:** All KYC document types (`AADHAAR`, `PAN`, `PASSPORT`, `DRIVING_LICENCE`) and reviews are simulated locally. No external or government APIs are called.
- `POST /api/v1/kyc/submissions` — `ROLE_CUSTOMER`. Accepts `multipart/form-data` (`documentType`, `documentNumber`, optional `file` <= 1 MB validated by PNG/JPG/PDF magic bytes) or `application/json`. Stores masked document number + SHA-256 hash; transitions customer to `KYC_PENDING`.
- `GET /api/v1/kyc/status` — `ROLE_CUSTOMER`. Returns current customer KYC status and latest submission summary (`simulated: true`).
- `GET /api/v1/admin/kyc/submissions?status&page&size` — `ROLE_TELLER` or `ROLE_ADMIN`. View paginated KYC queue.
- `GET /api/v1/admin/kyc/submissions/{id}/document` — `ROLE_TELLER` or `ROLE_ADMIN`. Serves uploaded bytes with `X-Content-Type-Options: nosniff` and `Content-Disposition: attachment`.
- `POST /api/v1/admin/kyc/{id}/approve` — `ROLE_ADMIN` only. Sets `KYC_APPROVED`, auto-opens the customer's first `SAVINGS` account, audits, and notifies customer.
- `POST /api/v1/admin/kyc/{id}/reject` — `ROLE_ADMIN` only. Body: `{reason}` (>= 5 chars). Sets `KYC_REJECTED` (resubmission allowed), audits, and notifies customer.

### 11.4 Branch Counter Operations (`ROLE_TELLER` or `ROLE_ADMIN`)
- `POST /api/v1/admin/accounts/{id}/branch-deposits` — Requires `Idempotency-Key`. Body: `{amount, paymentMethod: CASH|CHEQUE|DD, receiptReference (3-40 chars, unique per operation type), remarks?}`. Account must be `ACTIVE` and belong to a `KYC_APPROVED` customer. Records metadata in `branch_operations`, posts immutable double-entry ledger entries against `CASH_CLEARING`, audits, and notifies customer.
- `POST /api/v1/admin/accounts/{id}/branch-withdrawals` — Same contract and rules as branch deposits, plus sufficient funds and daily withdrawal limit enforcement.

### 11.5 Recipient Verification, MPIN, Transfers & Beneficiaries (`ROLE_CUSTOMER`)
- `POST /api/v1/transfers/verify-recipient` — Body: `{accountNumber}`. Validates 12-digit format + Luhn (`422 INVALID_ACCOUNT_NUMBER`). Returns `{registeredName, maskedAccountNumber, verificationToken}` (5-min TTL, single-use, caller-bound) ONLY for an `ACTIVE` customer account of a `KYC_APPROVED` customer (not self). All unavailable cases return identical `422 RECIPIENT_UNAVAILABLE`. Rate limits: 10/min and 60/hr per user, 30/min per IP, and 20 failures/hr triggers a 30-min `429` block.
- `POST /api/v1/transfers` — Requires `Idempotency-Key`. Body: `{fromAccountId, toAccountNumber, amount, description?, verificationToken, mpin}`. Validates KYC approval, 6-digit MPIN, single-use recipient verification token, ascending row locks, balances, and daily limit; writes atomic sender/recipient notifications.
- `POST /api/v1/security/mpin` — Sets 6-digit BCrypt-hashed MPIN (requires `KYC_APPROVED` and no existing MPIN; rejects weak/trivial patterns).
- `PUT /api/v1/security/mpin` — Body: `{currentMpin, password, newMpin}`. 3 wrong MPINs lock MPIN use for 30 minutes (`429 MPIN_LOCKED`).
- `POST /api/v1/security/change-password` — Any authenticated user. Body: `{currentPassword, newPassword}`. Enforces password policy, revokes all refresh tokens, audits, and notifies user.
- `POST /api/v1/beneficiaries` — Body: `{verificationToken, nickname}`. Max 20 active beneficiaries per customer; no duplicates (`409`).
- `GET /api/v1/beneficiaries` — Returns masked account numbers (`****1234`), registered names, and nicknames.
- `DELETE /api/v1/beneficiaries/{id}` — Owner-only soft delete (`204 No Content`, `404` otherwise).

### 11.6 Notifications & Transaction Receipts
- `GET /api/v1/notifications?unread&page&size` — Owner-only paginated notifications written atomically inside event transactions.
- `GET /api/v1/notifications/unread-count` — Returns `{"unreadCount": N}`.
- `POST /api/v1/notifications/{id}/read` — Owner-only (`404` otherwise).
- `POST /api/v1/notifications/read-all` — Marks all caller notifications read.
- `GET /api/v1/transactions/{reference}` — Transaction receipt visible only to sender, recipient, or employee (`TELLER`/`ADMIN`); returns `404` otherwise.

