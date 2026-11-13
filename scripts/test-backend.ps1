# scripts/test-backend.ps1
# Loads .env, targets corebank_test database, and runs Maven integration tests sequentially

$ErrorActionPreference = "Stop"

$WorkspaceRoot = Resolve-Path "$PSScriptRoot\.."
$EnvPath = Join-Path $WorkspaceRoot ".env"

if (-not (Test-Path $EnvPath)) {
    Write-Error "STOP: .env file not found at $EnvPath. Run setup-local-db.ps1 first."
    exit 1
}

Write-Host "Loading environment configuration from .env for test execution..."
Get-Content $EnvPath | ForEach-Object {
    $line = $_.Trim()
    if ($line -and -not $line.StartsWith("#") -and $line.Contains("=")) {
        $idx = $line.IndexOf("=")
        $key = $line.Substring(0, $idx).Trim()
        $val = $line.Substring($idx + 1).Trim()
        [System.Environment]::SetEnvironmentVariable($key, $val, [System.EnvironmentVariableTarget]::Process)
    }
}

# Override target database and active profile for test execution
$env:DB_NAME = "corebank_test"
$env:SPRING_PROFILES_ACTIVE = "test"
$env:MAVEN_OPTS = "-Xmx768m"

Set-Location (Join-Path $WorkspaceRoot "backend")
Write-Host "Executing backend tests against PostgreSQL corebank_test..."
$prevEAP = $ErrorActionPreference
$ErrorActionPreference = "Continue"
& .\mvnw.cmd test
$exitCode = $LASTEXITCODE
$ErrorActionPreference = $prevEAP

if ($exitCode -eq 0) {
    Write-Host "All backend tests passed successfully against corebank_test."
} else {
    Write-Error "Backend test execution failed with exit code $exitCode."
}

exit $exitCode

