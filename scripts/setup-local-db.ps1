# scripts/setup-local-db.ps1
# Idempotent PostgreSQL initialization script for CoreBank
# Sets up roles corebank_owner, corebank_app and databases corebank_dev, corebank_test.

$ErrorActionPreference = "Stop"

if ([string]::IsNullOrWhiteSpace($env:PGADMIN_PASSWORD)) {
    Write-Error "STOP: PGADMIN_PASSWORD environment variable is not set."
    exit 1
}

$WorkspaceRoot = Resolve-Path "$PSScriptRoot\.."
$EnvPath = Join-Path $WorkspaceRoot ".env"

# Function to generate secure random password
function Generate-SecurePassword([int]$length = 24) {
    $bytes = New-Object byte[] $length
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $rng.GetBytes($bytes)
    $chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
    $result = ""
    for ($i = 0; $i -lt $length; $i++) {
        $result += $chars[$bytes[$i] % $chars.Length]
    }
    return $result
}

function Generate-HexSecret([int]$bytesCount = 32) {
    $bytes = New-Object byte[] $bytesCount
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $rng.GetBytes($bytes)
    return -join ($bytes | ForEach-Object { "{0:x2}" -f $_ })
}

# Read existing .env if present to keep passwords idempotent
$appPassword = $null
$ownerPassword = $null
$jwtSecret = $null
$adminPassword = $null

if (Test-Path $EnvPath) {
    Get-Content $EnvPath | ForEach-Object {
        $line = $_.Trim()
        if ($line -match "^DB_PASSWORD=(.*)$") { $appPassword = $matches[1] }
        if ($line -match "^DB_OWNER_PASSWORD=(.*)$") { $ownerPassword = $matches[1] }
        if ($line -match "^JWT_SECRET=(.*)$") { $jwtSecret = $matches[1] }
        if ($line -match "^ADMIN_PASSWORD=(.*)$") { $adminPassword = $matches[1] }
    }
}

if ([string]::IsNullOrWhiteSpace($appPassword)) {
    $appPassword = Generate-SecurePassword 24
}
if ([string]::IsNullOrWhiteSpace($ownerPassword)) {
    $ownerPassword = Generate-SecurePassword 24
}
if ([string]::IsNullOrWhiteSpace($jwtSecret)) {
    $jwtSecret = Generate-HexSecret 32
}
if ([string]::IsNullOrWhiteSpace($adminPassword)) {
    $adminPassword = Generate-SecurePassword 24
}

# Write or rewrite .env safely
$envContent = @"
# PostgreSQL Database Configuration
DB_HOST=localhost
DB_PORT=5432
DB_NAME=corebank_dev
DB_USER=corebank_app
DB_PASSWORD=$appPassword
DB_OWNER_USER=corebank_owner
DB_OWNER_PASSWORD=$ownerPassword

# Authentication & Security
JWT_SECRET=$jwtSecret
ADMIN_EMAIL=admin@corebank.local
ADMIN_PASSWORD=$adminPassword

# CORS Settings
CORS_ALLOWED_ORIGINS=http://localhost:4200

# Spring Profiles
SPRING_PROFILES_ACTIVE=dev
"@

[System.IO.File]::WriteAllText($EnvPath, $envContent, [System.Text.Encoding]::UTF8)

# Execute psql command as superuser postgres via pipeline
function Invoke-SuperuserPsql([string]$query, [string]$dbname = "postgres") {
    $env:PGPASSWORD = $env:PGADMIN_PASSWORD
    $out = $query | & psql -U postgres -h localhost -p 5432 -d $dbname -v ON_ERROR_STOP=1 -q -t -A
    if ($LASTEXITCODE -ne 0) {
        throw "psql failed with exit code $LASTEXITCODE executing query on database $dbname"
    }
    return $out
}

Write-Host "Configuring PostgreSQL roles..."
# Check and create/update corebank_owner
$ownerCount = (Invoke-SuperuserPsql "SELECT count(*) FROM pg_catalog.pg_roles WHERE rolname = 'corebank_owner';").Trim()
if ($ownerCount -eq "0") {
    Invoke-SuperuserPsql "CREATE ROLE corebank_owner WITH LOGIN PASSWORD '$ownerPassword';"
} else {
    Invoke-SuperuserPsql "ALTER ROLE corebank_owner WITH LOGIN PASSWORD '$ownerPassword';"
}

# Check and create/update corebank_app
$appCount = (Invoke-SuperuserPsql "SELECT count(*) FROM pg_catalog.pg_roles WHERE rolname = 'corebank_app';").Trim()
if ($appCount -eq "0") {
    Invoke-SuperuserPsql "CREATE ROLE corebank_app WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT PASSWORD '$appPassword';"
} else {
    Invoke-SuperuserPsql "ALTER ROLE corebank_app WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT PASSWORD '$appPassword';"
}

# Create databases corebank_dev and corebank_test if not existing
$databases = @("corebank_dev", "corebank_test")
foreach ($db in $databases) {
    Write-Host "Ensuring database $db exists with owner corebank_owner..."
    $dbExists = (Invoke-SuperuserPsql "SELECT count(*) FROM pg_database WHERE datname = '$db';").Trim()
    if ($dbExists -eq "0") {
        Invoke-SuperuserPsql "CREATE DATABASE $db OWNER corebank_owner;"
    } else {
        Invoke-SuperuserPsql "ALTER DATABASE $db OWNER TO corebank_owner;"
    }

    # Setup permissions inside $db
    Write-Host "Configuring privileges in $db..."
    $privSql = @"
GRANT CONNECT ON DATABASE $db TO corebank_app;
GRANT USAGE, CREATE ON SCHEMA public TO corebank_owner;
GRANT USAGE ON SCHEMA public TO corebank_app;

ALTER DEFAULT PRIVILEGES FOR ROLE corebank_owner IN SCHEMA public
    GRANT SELECT, INSERT, UPDATE ON TABLES TO corebank_app;

ALTER DEFAULT PRIVILEGES FOR ROLE corebank_owner IN SCHEMA public
    GRANT USAGE, SELECT ON SEQUENCES TO corebank_app;

GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA public TO corebank_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO corebank_app;
REVOKE DELETE ON ALL TABLES IN SCHEMA public FROM corebank_app;
"@
    Invoke-SuperuserPsql $privSql $db
}

# Verify connections for both roles on both DBs
Write-Host "Verifying connections for corebank_owner and corebank_app on both databases..."

foreach ($db in $databases) {
    # Verify owner
    $env:PGPASSWORD = $ownerPassword
    $ownerTest = "SELECT 'owner_connected_ok';" | & psql -U corebank_owner -h localhost -p 5432 -d $db -v ON_ERROR_STOP=1 -q -t -A
    if ($LASTEXITCODE -ne 0 -or $ownerTest.Trim() -ne "owner_connected_ok") {
        throw "Verification failed: corebank_owner cannot connect to $db"
    }

    # Verify app
    $env:PGPASSWORD = $appPassword
    $appTest = "SELECT 'app_connected_ok';" | & psql -U corebank_app -h localhost -p 5432 -d $db -v ON_ERROR_STOP=1 -q -t -A
    if ($LASTEXITCODE -ne 0 -or $appTest.Trim() -ne "app_connected_ok") {
        throw "Verification failed: corebank_app cannot connect to $db"
    }
}

# Clear PGPASSWORD
$env:PGPASSWORD = $null

Write-Host "PostgreSQL setup completed and verified successfully for both databases."
