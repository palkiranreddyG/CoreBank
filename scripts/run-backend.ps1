# scripts/run-backend.ps1
# Loads environment variables from .env into process and runs Spring Boot backend

$ErrorActionPreference = "Stop"

$WorkspaceRoot = Resolve-Path "$PSScriptRoot\.."
$EnvPath = Join-Path $WorkspaceRoot ".env"

if (-not (Test-Path $EnvPath)) {
    Write-Error "STOP: .env file not found at $EnvPath. Run setup-local-db.ps1 first."
    exit 1
}

Write-Host "Loading environment configuration from .env..."
Get-Content $EnvPath | ForEach-Object {
    $line = $_.Trim()
    if ($line -and -not $line.StartsWith("#") -and $line.Contains("=")) {
        $idx = $line.IndexOf("=")
        $key = $line.Substring(0, $idx).Trim()
        $val = $line.Substring($idx + 1).Trim()
        if (($val.StartsWith('"') -and $val.EndsWith('"') -and $val.Length -ge 2) -or
            ($val.StartsWith("'") -and $val.EndsWith("'") -and $val.Length -ge 2)) {
            $val = $val.Substring(1, $val.Length - 2)
        }
        [System.Environment]::SetEnvironmentVariable($key, $val, [System.EnvironmentVariableTarget]::Process)
    }
}

$env:MAVEN_OPTS = "-Xmx768m"

Set-Location (Join-Path $WorkspaceRoot "backend")
Write-Host "Starting CoreBank backend application on port 8080..."
& .\mvnw.cmd spring-boot:run
exit $LASTEXITCODE

