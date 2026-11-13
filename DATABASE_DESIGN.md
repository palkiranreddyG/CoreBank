# CoreBank — Database Architecture and Schema Design

This document details the PostgreSQL storage architecture, role-based privilege model, database catalogs, and baseline schema definition for CoreBank.

---

## 1. PostgreSQL Catalogs

CoreBank provisions two isolated database catalogs on the local PostgreSQL instance:

| Database Name | Purpose | Managed By | Access Roles |
|---------------|---------|------------|--------------|
| `corebank_dev` | Local development and interactive runtime | `corebank_owner` | `corebank_owner`, `corebank_app` |
| `corebank_test` | Integration test execution (automated test suites) | `corebank_owner` | `corebank_owner`, `corebank_app` |

---

## 2. Role-Based Privilege Architecture

In accordance with least-privilege security principles, application runtime processes are strictly separated from schema-altering migration processes:

```mermaid
classDiagram
    class Superuser_postgres {
        +LOGIN
        +SUPERUSER
        +CREATEROLE
        +CREATEDB
    }
    class Migration_corebank_owner {
        +LOGIN
        +Database Owner
        +Flyway Migrations
        +DDL execution (CREATE/ALTER)
    }
    class Runtime_corebank_app {
        +LOGIN
        +NOSUPERUSER
        +NOCREATEDB
        +SELECT, INSERT, UPDATE on Tables
        +USAGE, SELECT on Sequences
        -NO DELETE on audit/baseline tables
    }

    Superuser_postgres --> Migration_corebank_owner : Provisions
    Superuser_postgres --> Runtime_corebank_app : Provisions
    Migration_corebank_owner --> Runtime_corebank_app : Grants Default Privileges
```

### Privilege Matrix

| Role | DDL (CREATE/ALTER/DROP) | SELECT | INSERT | UPDATE | DELETE | CONNECT |
|------|-------------------------|--------|--------|--------|--------|---------|
| `postgres` | Superuser | Yes | Yes | Yes | Yes | Yes |
| `corebank_owner` | Full (Owns DB & Schema) | Yes | Yes | Yes | Yes | Yes |
| `corebank_app` | None (Forbidden) | Yes | Yes | Yes | Revoked / Module-restricted | Yes |

### Default Privileges

Executed inside each database catalog for objects created by `corebank_owner`:

```sql
GRANT CONNECT ON DATABASE corebank_dev TO corebank_app;
GRANT USAGE, CREATE ON SCHEMA public TO corebank_owner;
GRANT USAGE ON SCHEMA public TO corebank_app;

ALTER DEFAULT PRIVILEGES FOR ROLE corebank_owner IN SCHEMA public
    GRANT SELECT, INSERT, UPDATE ON TABLES TO corebank_app;

ALTER DEFAULT PRIVILEGES FOR ROLE corebank_owner IN SCHEMA public
    GRANT USAGE, SELECT ON SEQUENCES TO corebank_app;

GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA public TO corebank_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO corebank_app;
REVOKE DELETE ON ALL TABLES IN SCHEMA public FROM corebank_app;
```

---

## 3. Baseline Schema: `V0__baseline.sql`

The initial Flyway baseline migration provisions the `app_info` table to verify database connectivity, migration execution, and least-privilege runtime restrictions:

```sql
CREATE TABLE IF NOT EXISTS app_info (
    id VARCHAR(64) PRIMARY KEY,
    app_name VARCHAR(64) NOT NULL,
    version VARCHAR(32) NOT NULL,
    environment VARCHAR(32) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO app_info (id, app_name, version, environment)
VALUES ('corebank-root', 'CoreBank Modular Monolith', '0.0.1-SNAPSHOT', 'dev')
ON CONFLICT (id) DO NOTHING;
```

---

## 4. Migration Guidelines

1. **Forward-Only:** All database modifications must be performed through sequentially numbered Flyway migrations (`V1__...sql`, `V2__...sql`).
2. **Never Edit Verified Migrations:** Once a migration has been applied and tagged in a milestone, its SQL file is immutable.
3. **Data Types:** Monetary values must use `NUMERIC(19, 2)`. Identifiers use `UUID` or `BIGSERIAL`. Timestamps use `TIMESTAMP WITH TIME ZONE` stored in UTC.

