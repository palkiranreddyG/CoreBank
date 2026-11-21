# infrastructure/aws/deploy-frontend.ps1
# Compiles Angular 21 production build, syncs to private S3 with granular cache headers, and invalidates CloudFront.
# Target Region: ap-south-1 (Mumbai)

[CmdletBinding()]
param(
    [string]$Region = "ap-south-1",
    [string]$BucketName,
    [string]$DistributionId,
    [switch]$BuildOnly,
    [switch]$WhatIf,
    [switch]$Force
)

$ErrorActionPreference = "Stop"

$WorkspaceRoot = Resolve-Path "$PSScriptRoot\..\.."
$FrontendDir = Join-Path $WorkspaceRoot "frontend"
$DistDir = Join-Path $FrontendDir "dist\corebank-frontend\browser"

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host " CoreBank Frontend Deployment (Angular 21 / S3 / CloudFront)" -ForegroundColor Cyan
Write-Host " Workspace: $FrontendDir" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

$plan = @"
PROPOSED FRONTEND DEPLOYMENT PLAN:
1. Local Build:
   - Command: npm run build (in frontend/)
   - Target Output: $DistDir
2. S3 Deployment (Bucket: s3://$BucketName):
   - Sync all fingerprinted assets (*.js, *.css, media) with Cache-Control: 'public, max-age=31536000, immutable'
   - Upload index.html with Cache-Control: 'no-cache, no-store, must-revalidate'
   - Delete stale remote assets (--delete)
3. CloudFront Edge Invalidation:
   - Invalidate distribution $DistributionId paths: '/*'
ESTIMATED CLOUDFRONT CHARGE: Free under first 1,000 invalidation paths/month
"@

Write-Host $plan -ForegroundColor Yellow

if ($WhatIf) {
    Write-Host "[WhatIf Mode Active]: Dry run completed. No assets were built or uploaded." -ForegroundColor Green
    exit 0
}

if (-not $BuildOnly -and ([string]::IsNullOrWhiteSpace($BucketName) -or [string]::IsNullOrWhiteSpace($DistributionId))) {
    Write-Error "Bucket name (-BucketName) and CloudFront Distribution ID (-DistributionId) are required. Use -BuildOnly to test compilation only."
    exit 1
}

if (-not $Force -and -not $BuildOnly) {
    Write-Host ""
    $confirm = Read-Host "Type 'CONFIRM' to deploy the frontend bundle to S3 and invalidate CloudFront"
    if ($confirm -ne "CONFIRM") {
        Write-Host "Aborted by user. Deployment canceled." -ForegroundColor Red
        exit 0
    }
}

# 1. Build Angular Bundle
Write-Host "`n1. Building Angular production bundle..." -ForegroundColor Green
Push-Location $FrontendDir
try {
    npm run build
    if ($LASTEXITCODE -ne 0) {
        Write-Error "Angular build failed with exit code $LASTEXITCODE."
        exit $LASTEXITCODE
    }
} finally {
    Pop-Location
}

if (-not (Test-Path $DistDir)) {
    Write-Error "Build output directory not found at $DistDir."
    exit 1
}
Write-Host "   Frontend build successful at $DistDir." -ForegroundColor Cyan

if ($BuildOnly) {
    Write-Host "BuildOnly flag set. S3 sync and CloudFront invalidation skipped." -ForegroundColor Green
    exit 0
}

# 2. S3 Sync
Write-Host "`n2. Synchronizing static assets to private S3 bucket ($BucketName)..." -ForegroundColor Green

# First sync fingerprinted immutable assets (exclude index.html)
Write-Host "   Uploading immutable fingerprinted bundles (JS, CSS, SVGs, Fonts)..."
aws s3 sync "$DistDir" "s3://${BucketName}/" `
    --exclude "index.html" `
    --cache-control "public, max-age=31536000, immutable" `
    --delete `
    --region $Region

# Then upload index.html with no-cache headers to ensure immediate SPA updates
Write-Host "   Uploading index.html with no-cache directives..."
$indexPath = Join-Path $DistDir "index.html"
aws s3 cp "$indexPath" "s3://${BucketName}/index.html" `
    --cache-control "no-cache, no-store, must-revalidate" `
    --content-type "text/html" `
    --region $Region

# 3. CloudFront Invalidation
Write-Host "`n3. Creating CloudFront invalidation for distribution $DistributionId..." -ForegroundColor Green
$invalidationId = aws cloudfront create-invalidation `
    --distribution-id "$DistributionId" `
    --paths "/*" `
    --query "Invalidation.Id" `
    --output text

Write-Host "   CloudFront Invalidation created: $invalidationId" -ForegroundColor Cyan
Write-Host "`nFrontend deployment completed successfully." -ForegroundColor Green
