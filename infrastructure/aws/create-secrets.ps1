# infrastructure/aws/create-secrets.ps1
# Creates database and application secrets in AWS Secrets Manager with zero cleartext in git.
# Target Region: ap-south-1 (Mumbai)

[CmdletBinding()]
param(
    [string]$Region = "ap-south-1",
    [string]$Environment = "prod",
    [string]$DbHost = "corebank-db.change-me.rds.amazonaws.com",
    [switch]$WhatIf,
    [switch]$Force
)

$ErrorActionPreference = "Stop"

function New-SecureStringSecret([int]$length = 32) {
    $bytes = New-Object byte[] $length
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $rng.GetBytes($bytes)
    $chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
    $sb = New-Object System.Text.StringBuilder
    for ($i = 0; $i -lt $length; $i++) {
        $null = $sb.Append($chars[$bytes[$i] % $chars.Length])
    }
    return $sb.ToString()
}

function New-HexSecret([int]$bytesCount = 32) {
    $bytes = New-Object byte[] $bytesCount
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $rng.GetBytes($bytes)
    return -join ($bytes | ForEach-Object { "{0:x2}" -f $_ })
}

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host " CoreBank AWS Secrets Provisioning (AWS Secrets Manager)" -ForegroundColor Cyan
Write-Host " Target Region: $Region | Environment: $Environment" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

$plan = @"
PROPOSED SECRETS CREATION PLAN:
1. Secret 'corebank/$Environment/db-credentials':
   - db_host: $DbHost
   - db_port: 5432
   - db_name: corebank_prod
   - owner_user: corebank_owner
   - owner_password: <Dynamically generated 32-character high-entropy secret>
   - app_user: corebank_app
   - app_password: <Dynamically generated 32-character high-entropy secret>

2. Secret 'corebank/$Environment/app-secrets':
   - jwt_secret: <Dynamically generated 256-bit cryptographically secure hex secret>
   - admin_email: admin@corebank.internal
   - admin_password: <Dynamically generated 24-character high-entropy secret>

ESTIMATED COST: `$0.40 / secret / month (~`$0.80 / month total)
"@

Write-Host $plan -ForegroundColor Yellow

if ($WhatIf) {
    Write-Host "[WhatIf Mode Active]: Dry run completed. No secrets were written to AWS Secrets Manager." -ForegroundColor Green
    exit 0
}

if (-not $Force) {
    Write-Host ""
    $confirm = Read-Host "Type 'CONFIRM' to generate cryptographically strong credentials and write to AWS Secrets Manager"
    if ($confirm -ne "CONFIRM") {
        Write-Host "Aborted by user. No secrets were created." -ForegroundColor Red
        exit 0
    }
}

Write-Host "`nGenerating cryptographically strong secrets in volatile memory..." -ForegroundColor Green
$ownerPassword = New-SecureStringSecret 32
$appPassword = New-SecureStringSecret 32
$adminPassword = New-SecureStringSecret 24
$jwtSecret = New-HexSecret 32

$dbSecretObj = @{
    db_host = $DbHost
    db_port = 5432
    db_name = "corebank_prod"
    owner_user = "corebank_owner"
    owner_password = $ownerPassword
    app_user = "corebank_app"
    app_password = $appPassword
}
$dbSecretString = $dbSecretObj | ConvertTo-Json -Compress

$appSecretObj = @{
    jwt_secret = $jwtSecret
    admin_email = "admin@corebank.internal"
    admin_password = $adminPassword
}
$appSecretString = $appSecretObj | ConvertTo-Json -Compress

Write-Host "Creating secret 'corebank/$Environment/db-credentials'..."
$dbSecretArn = aws secretsmanager create-secret `
    --name "corebank/$Environment/db-credentials" `
    --description "CoreBank database owner and application runtime credentials" `
    --secret-string $dbSecretString `
    --region $Region `
    --query "ARN" `
    --output text

Write-Host "   Created DB Secret ARN: $dbSecretArn" -ForegroundColor Cyan

Write-Host "Creating secret 'corebank/$Environment/app-secrets'..."
$appSecretArn = aws secretsmanager create-secret `
    --name "corebank/$Environment/app-secrets" `
    --description "CoreBank JWT signing secret and admin bootstrap credentials" `
    --secret-string $appSecretString `
    --region $Region `
    --query "ARN" `
    --output text

Write-Host "   Created App Secret ARN: $appSecretArn" -ForegroundColor Cyan

# Clear sensitive strings from PowerShell memory
$ownerPassword = $null
$appPassword = $null
$adminPassword = $null
$jwtSecret = $null
$dbSecretString = $null
$appSecretString = $null

Write-Host "`nSecrets successfully created in AWS Secrets Manager. Secrets were never printed or logged." -ForegroundColor Green
