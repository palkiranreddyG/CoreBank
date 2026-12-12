# seed-demo.ps1
# Loads .env from project root and runs the backend in demo profile to seed demo data.
# The app exits automatically after seeding.
#
# Usage: .\scripts\seed-demo.ps1

$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $PSScriptRoot

$EnvFile = Join-Path $RootDir ".env"
if (Test-Path $EnvFile) {
    Write-Host "[seed-demo] Loading .env from $EnvFile"
    Get-Content $EnvFile | ForEach-Object {
        if ($_ -match '^\s*([^#][^=]*)=(.*)$') {
            $key = $matches[1].Trim()
            $val = $matches[2].Trim()
            if (($val.StartsWith('"') -and $val.EndsWith('"') -and $val.Length -ge 2) -or
                ($val.StartsWith("'") -and $val.EndsWith("'") -and $val.Length -ge 2)) {
                $val = $val.Substring(1, $val.Length - 2)
            }
            [System.Environment]::SetEnvironmentVariable($key, $val, "Process")
        }
    }
} else {
    Write-Warning "[seed-demo] No .env file found at $EnvFile - using environment variables as-is."
}

$env:MAVEN_OPTS = "-Xmx768m"
if ([string]::IsNullOrWhiteSpace($env:DB_NAME)) {
    $env:DB_NAME = "corebank_dev"
}
if ($env:DB_NAME -eq "corebank_test") {
    Write-Error "[seed-demo] Refusing to seed test database '$($env:DB_NAME)'. Demo seed targets the dev DB only."
    exit 1
}
$env:SPRING_PROFILES_ACTIVE = "demo"

$BackendDir = Join-Path $RootDir "backend"
Write-Host "[seed-demo] Starting backend in 'demo' profile..."
Write-Host "[seed-demo] DB: $env:DB_NAME on $env:DB_HOST"

Push-Location $BackendDir
try {
    & ".\mvnw.cmd" spring-boot:run "-Dspring-boot.run.profiles=demo"
    if ($LASTEXITCODE -ne 0) {
        exit $LASTEXITCODE
    }
} finally {
    Pop-Location
}

Write-Host "[seed-demo] Done."

