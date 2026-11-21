#!/bin/bash
set -e

# ==============================================================================
# CoreBank — PostgreSQL Initialization Script for Docker Container
# Idempotently provisions corebank_owner, corebank_app roles and databases
# ==============================================================================

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL
    DO \$\$
    BEGIN
        IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${DB_OWNER_USER:-corebank_owner}') THEN
            CREATE ROLE ${DB_OWNER_USER:-corebank_owner} WITH LOGIN PASSWORD '${DB_OWNER_PASSWORD:-owner_dev_password_123}';
        ELSE
            ALTER ROLE ${DB_OWNER_USER:-corebank_owner} WITH LOGIN PASSWORD '${DB_OWNER_PASSWORD:-owner_dev_password_123}';
        END IF;

        IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${DB_USER:-corebank_app}') THEN
            CREATE ROLE ${DB_USER:-corebank_app} WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT PASSWORD '${DB_PASSWORD:-app_dev_password_123}';
        ELSE
            ALTER ROLE ${DB_USER:-corebank_app} WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT PASSWORD '${DB_PASSWORD:-app_dev_password_123}';
        END IF;
    END
    \$\$;
EOSQL

for db in "${DB_NAME:-corebank_dev}" "corebank_test"; do
    psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL
        SELECT 'CREATE DATABASE $db OWNER ${DB_OWNER_USER:-corebank_owner}'
        WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = '$db')\gexec
EOSQL

    psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$db" <<-EOSQL
        GRANT CONNECT ON DATABASE $db TO ${DB_USER:-corebank_app};
        GRANT USAGE, CREATE ON SCHEMA public TO ${DB_OWNER_USER:-corebank_owner};
        GRANT USAGE ON SCHEMA public TO ${DB_USER:-corebank_app};

        ALTER DEFAULT PRIVILEGES FOR ROLE ${DB_OWNER_USER:-corebank_owner} IN SCHEMA public
            GRANT SELECT, INSERT, UPDATE ON TABLES TO ${DB_USER:-corebank_app};

        ALTER DEFAULT PRIVILEGES FOR ROLE ${DB_OWNER_USER:-corebank_owner} IN SCHEMA public
            GRANT USAGE, SELECT ON SEQUENCES TO ${DB_USER:-corebank_app};

        GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA public TO ${DB_USER:-corebank_app};
        GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${DB_USER:-corebank_app};
        REVOKE DELETE ON ALL TABLES IN SCHEMA public FROM ${DB_USER:-corebank_app};
EOSQL
done
