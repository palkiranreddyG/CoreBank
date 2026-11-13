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
