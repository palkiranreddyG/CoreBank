# CoreBank — Database Migration & Privilege Separation Architecture (AWS RDS)

This document explains how Flyway schema migrations execute securely on Amazon RDS PostgreSQL in compliance with CoreBank's defense-in-depth privilege boundaries.

---

## 1. Dual-Credential Architecture

In enterprise banking architectures, runtime application connections must never possess Data Definition Language (DDL) privileges such as `CREATE TABLE`, `ALTER TABLE`, or `DROP TABLE`. If a runtime connection is compromised via SQL injection or application exploit, an attacker must not be able to alter database structures or drop audit and financial ledgers.

CoreBank separates database operations across two distinct roles:

| Role Name | Purpose | Assigned Privileges |
| :--- | :--- | :--- |
| **`corebank_owner`** | Schema Definition & Flyway Migrations | `ALL PRIVILEGES` on schema `public`; table & sequence ownership; DDL permissions (`CREATE`, `ALTER`, `DROP`). |
| **`corebank_app`** | Runtime Web Application Queries | `CONNECT`, `USAGE`; `SELECT`, `INSERT`, `UPDATE` on tables; `USAGE`, `SELECT` on sequences. **`DELETE` is strictly revoked**. |

---

## 2. Bootstrapping RDS Master & Roles

When a fresh RDS PostgreSQL instance is provisioned:
1. The initial RDS master user is `postgres` (or an administrative user).
2. The administrative bootstrap script connects once using the master credentials to:
   - Create the target production database `corebank_prod`.
   - Create roles `corebank_owner` and `corebank_app` with high-entropy passwords generated directly in memory.
   - Configure schema ownership and default privileges (`ALTER DEFAULT PRIVILEGES FOR ROLE corebank_owner ...`).
3. Master user credentials are never used by the Spring Boot backend and should be stored securely in an emergency "break-glass" Secrets Manager secret or rotated after initialization.

---

## 3. Flyway Execution at Backend Startup

Spring Boot natively supports dual-datasource configuration for Flyway:

```yaml
# application-prod.yml
spring:
  # Runtime DataSource (HikariCP pool used by web requests)
  datasource:
    url: jdbc:postgresql://${DB_HOST}:${DB_PORT:5432}/${DB_NAME:corebank_prod}
    username: ${DB_APP_USER:corebank_app}
    password: ${DB_APP_PASSWORD}
    driver-class-name: org.postgresql.Driver
    hikari:
      maximum-pool-size: 20
      minimum-idle: 5
      connection-timeout: 5000

  # Migration DataSource (Dedicated connection used strictly during startup)
  flyway:
    enabled: true
    url: jdbc:postgresql://${DB_HOST}:${DB_PORT:5432}/${DB_NAME:corebank_prod}
    user: ${DB_OWNER_USER:corebank_owner}
    password: ${DB_OWNER_PASSWORD}
    locations: classpath:db/migration
    baseline-on-migrate: false
```

### Execution Lifecycle:
1. **EC2 Startup & Secret Injection:**
   - The EC2 instance starts. Its systemd unit launches `/opt/corebank/bootstrap.sh`.
   - Using the EC2 IAM Instance Profile, `bootstrap.sh` calls AWS Secrets Manager (`corebank/prod/db-credentials` and `corebank/prod/app-secrets`) to populate environment variables in memory:
     - `DB_OWNER_USER` & `DB_OWNER_PASSWORD`
     - `DB_APP_USER` & `DB_APP_PASSWORD`
     - `JWT_SECRET`
2. **Flyway Migration Execution:**
   - Spring Boot initializes Flyway *before* the application context accepts HTTP traffic.
   - Flyway opens a dedicated JDBC connection as `corebank_owner`.
   - It acquires an advisory lock on PostgreSQL to prevent race conditions in multi-node setups.
   - It applies pending SQL scripts (`V0__baseline.sql`, `V1__core_schema.sql`, `V2__ledger_schema.sql`).
   - All newly created tables and sequences automatically inherit default privileges granting `SELECT`, `INSERT`, `UPDATE` to `corebank_app`.
   - Flyway verifies checksums against `flyway_schema_history` and closes the owner connection.
3. **Application Runtime Pool Initialization:**
   - HikariCP initializes the application connection pool using `corebank_app`.
   - The Spring Boot web container binds to port 8080 and reports `{"status":"UP"}` on `/actuator/health`.

---

## 4. Failure Modes & Rollback Governance

- **Migration Failure at Boot:**
  If any Flyway migration encounters an error or checksum mismatch, Flyway throws a `FlywayException` and halts Spring Boot startup immediately. The EC2 instance will fail its `/actuator/health` check, preventing CloudFront from routing traffic to an inconsistent schema.
- **Rollback via Point-in-Time Recovery (PITR):**
  PostgreSQL DDL statements are transactional, but complex data transformations may require rollbacks. In AWS RDS, automated continuous WAL archiving enables restoring the database to any second within the 7-day retention period (`aws rds restore-db-instance-to-point-in-time`).
