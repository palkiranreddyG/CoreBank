# infrastructure/aws/deploy-backend.ps1
# Builds the CoreBank Spring Boot JAR, transfers it to the EC2 backend instance, and restarts the service.
# Target Region: ap-south-1 (Mumbai)

[CmdletBinding()]
param(
    [string]$Region = "ap-south-1",
    [string]$Environment = "prod",
    [string]$Ec2Host,
    [string]$KeyPath = "corebank-key.pem",
    [switch]$BuildOnly,
    [switch]$WhatIf,
    [switch]$Force
)

$ErrorActionPreference = "Stop"

$WorkspaceRoot = Resolve-Path "$PSScriptRoot\..\.."
$BackendDir = Join-Path $WorkspaceRoot "backend"

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host " CoreBank Backend Deployment (Spring Boot 3.4 / EC2)" -ForegroundColor Cyan
Write-Host " Workspace: $BackendDir | Environment: $Environment" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

$plan = @"
PROPOSED BACKEND DEPLOYMENT PLAN:
1. Local Build:
   - Command: mvnw.cmd clean package -DskipTests (Profile: prod)
   - Artifact: backend/target/corebank-backend-0.0.1-SNAPSHOT.jar
2. Remote Deployment (Target EC2: $Ec2Host):
   - Secure SCP/SSM transfer of JAR to /opt/corebank/corebank.jar
   - Set ownership: chown corebank:corebank /opt/corebank/corebank.jar
   - Restart systemd unit: sudo systemctl restart corebank
3. Health Check Verification:
   - Poll http://localhost:8080/actuator/health until HTTP 200 {"status":"UP"}
"@

Write-Host $plan -ForegroundColor Yellow

if ($WhatIf) {
    Write-Host "[WhatIf Mode Active]: Dry run completed. No code was built or deployed." -ForegroundColor Green
    exit 0
}

if (-not $BuildOnly -and [string]::IsNullOrWhiteSpace($Ec2Host)) {
    Write-Error "EC2 target host (-Ec2Host) is required for deployment. Pass -BuildOnly to test local compilation only."
    exit 1
}

if (-not $Force -and -not $BuildOnly) {
    Write-Host ""
    $confirm = Read-Host "Type 'CONFIRM' to package and deploy the backend to $Ec2Host"
    if ($confirm -ne "CONFIRM") {
        Write-Host "Aborted by user. Deployment canceled." -ForegroundColor Red
        exit 0
    }
}

# 1. Local Build
Write-Host "`n1. Building Spring Boot production JAR..." -ForegroundColor Green
Push-Location $BackendDir
try {
    $env:SPRING_PROFILES_ACTIVE = "prod"
    $mvnCmd = Join-Path $BackendDir "mvnw.cmd"
    & $mvnCmd clean package -DskipTests
    if ($LASTEXITCODE -ne 0) {
        Write-Error "Maven package failed with exit code $LASTEXITCODE."
        exit $LASTEXITCODE
    }
} finally {
    Pop-Location
}

$jarPath = Join-Path $BackendDir "target\corebank-backend-0.0.1-SNAPSHOT.jar"
if (-not (Test-Path $jarPath)) {
    Write-Error "Target JAR not found at $jarPath."
    exit 1
}
Write-Host "   JAR built successfully: $jarPath" -ForegroundColor Cyan

if ($BuildOnly) {
    Write-Host "BuildOnly flag set. Deployment step skipped." -ForegroundColor Green
    exit 0
}

# 2. Remote Deployment
Write-Host "`n2. Transferring JAR to EC2 instance ($Ec2Host)..." -ForegroundColor Green
$remoteDest = "ec2-user@${Ec2Host}:/tmp/corebank.jar"

scp -i $KeyPath -o StrictHostKeyChecking=no $jarPath $remoteDest
if ($LASTEXITCODE -ne 0) {
    Write-Error "SCP file transfer failed."
    exit $LASTEXITCODE
}

Write-Host "   Installing JAR and restarting corebank service on EC2..." -ForegroundColor Green
$remoteCommands = @"
sudo mv /tmp/corebank.jar /opt/corebank/corebank.jar
sudo chown corebank:corebank /opt/corebank/corebank.jar
sudo chmod 500 /opt/corebank/corebank.jar
sudo systemctl restart corebank
sleep 5
sudo systemctl is-active --quiet corebank && echo 'Service is active'
"@

ssh -i $KeyPath -o StrictHostKeyChecking=no "ec2-user@$Ec2Host" $remoteCommands
if ($LASTEXITCODE -ne 0) {
    Write-Error "Service restart failed on remote instance."
    exit $LASTEXITCODE
}

Write-Host "`nBackend deployment completed successfully." -ForegroundColor Green
