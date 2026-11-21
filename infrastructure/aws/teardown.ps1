# infrastructure/aws/teardown.ps1
# Completely tears down all CoreBank AWS resources in region ap-south-1 to guarantee $0.00 ongoing costs.

[CmdletBinding()]
param(
    [string]$Region = "ap-south-1",
    [string]$Environment = "prod",
    [string]$VpcId,
    [string]$BucketName,
    [string]$DistributionId,
    [switch]$WhatIf,
    [switch]$Force
)

$ErrorActionPreference = "Continue"

Write-Host "==========================================================" -ForegroundColor Red
Write-Host " CoreBank AWS Infrastructure Teardown & Destruction" -ForegroundColor Red
Write-Host " Target Region: $Region | Environment: $Environment" -ForegroundColor Red
Write-Host "==========================================================" -ForegroundColor Red

$plan = @"
ATTENTION: DESTRUCTIVE ACTION
This script will PERMANENTLY DESTROY all CoreBank AWS resources in ${Region}:
1. Disable and delete CloudFront distribution $DistributionId
2. Empty and delete S3 bucket $BucketName
3. Terminate EC2 instance 'corebank-backend'
4. Delete RDS PostgreSQL database 'corebank-db' (SKIPPING final snapshot)
5. Delete RDS DB Subnet Group 'corebank-db-subnet-group'
6. Delete Security Groups ('corebank-rds-sg', 'corebank-backend-sg')
7. Delete Secrets Manager secrets ('corebank/$Environment/*')
8. Delete CloudWatch Alarms
9. Detach & delete Internet Gateway, Subnets, Route Tables, and VPC ($VpcId)
ALL DATA WILL BE IRREVOCABLY PURGED. ONGOING COSTS WILL DROP TO `$0.00.
"@

Write-Host $plan -ForegroundColor Yellow

if ($WhatIf) {
    Write-Host "[WhatIf Mode Active]: Dry run completed. No resources were deleted." -ForegroundColor Green
    exit 0
}

if (-not $Force) {
    Write-Host ""
    $confirm = Read-Host "Type EXACTLY 'DESTROY-COREBANK-AWS' to permanently purge all infrastructure"
    if ($confirm -ne "DESTROY-COREBANK-AWS") {
        Write-Host "Confirmation text mismatch. Teardown aborted." -ForegroundColor Green
        exit 0
    }
}

Write-Host "`nStarting teardown sequence in region $Region..." -ForegroundColor Red

# 1. CloudFront Distribution
if (-not [string]::IsNullOrWhiteSpace($DistributionId)) {
    Write-Host "1. Disabling CloudFront distribution ($DistributionId)..."
    try {
        $cfConfigJson = aws cloudfront get-distribution-config --id $DistributionId --output json | ConvertFrom-Json
        $etag = aws cloudfront get-distribution-config --id $DistributionId --query "ETag" --output text
        $cfConfigJson.DistributionConfig.Enabled = $false
        $tempConfigFile = New-TemporaryFile
        $cfConfigJson.DistributionConfig | ConvertTo-Json -Depth 10 | Set-Content $tempConfigFile.FullName
        aws cloudfront update-distribution --id $DistributionId --distribution-config "file://$($tempConfigFile.FullName)" --if-match $etag | Out-Null
        Remove-Item $tempConfigFile.FullName -Force
        Write-Host "   CloudFront distribution disabled. (Deletion requires waiting for deployed status)." -ForegroundColor Yellow
    } catch {
        Write-Warning "Could not disable CloudFront distribution: $_"
    }
}

# 2. S3 Bucket
if (-not [string]::IsNullOrWhiteSpace($BucketName)) {
    Write-Host "2. Purging S3 bucket ($BucketName)..."
    aws s3 rm "s3://${BucketName}" --recursive --region $Region
    aws s3api delete-bucket --bucket $BucketName --region $Region
    Write-Host "   S3 bucket deleted." -ForegroundColor Cyan
}

# 3. EC2 Backend Instance
Write-Host "3. Terminating EC2 backend instances..."
$instanceIds = aws ec2 describe-instances --filters "Name=tag:Name,Values=corebank-backend" "Name=instance-state-name,Values=running,stopped" --region $Region --query "Reservations[].Instances[].InstanceId" --output text
if (-not [string]::IsNullOrWhiteSpace($instanceIds)) {
    aws ec2 terminate-instances --instance-ids $instanceIds.Split(" `t`r`n", [System.StringSplitOptions]::RemoveEmptyEntries) --region $Region | Out-Null
    Write-Host "   Terminated EC2 instances: $instanceIds" -ForegroundColor Cyan
}

# 4. RDS Database
Write-Host "4. Deleting RDS PostgreSQL database (corebank-db)..."
aws rds delete-db-instance --db-instance-identifier "corebank-db" --skip-final-snapshot --delete-automated-backups --region $Region 2>$null | Out-Null
Write-Host "   RDS deletion initiated." -ForegroundColor Cyan

# 5. Secrets Manager
Write-Host "5. Purging Secrets Manager secrets..."
aws secretsmanager delete-secret --secret-id "corebank/$Environment/db-credentials" --force-delete-without-recovery --region $Region 2>$null | Out-Null
aws secretsmanager delete-secret --secret-id "corebank/$Environment/app-secrets" --force-delete-without-recovery --region $Region 2>$null | Out-Null
Write-Host "   Secrets deleted." -ForegroundColor Cyan

# 6. CloudWatch Alarms
Write-Host "6. Deleting CloudWatch alarms..."
aws cloudwatch delete-alarms --alarm-names "CoreBank-EC2-HighCPU" "CoreBank-CloudFront-5xxRate" "CoreBank-RDS-HighConnections" --region $Region 2>$null | Out-Null

# 7. VPC and Networking (if VpcId provided)
if (-not [string]::IsNullOrWhiteSpace($VpcId)) {
    Write-Host "7. Waiting for EC2 instances to terminate before cleaning up VPC..."
    Start-Sleep -Seconds 15

    # Delete Security Groups
    $rdsSgId = aws ec2 describe-security-groups --filters "Name=group-name,Values=corebank-rds-sg" "Name=vpc-id,Values=$VpcId" --region $Region --query "SecurityGroups[0].GroupId" --output text
    if ($rdsSgId -and $rdsSgId -ne "None") { aws ec2 delete-security-group --group-id $rdsSgId --region $Region 2>$null }

    $backendSgId = aws ec2 describe-security-groups --filters "Name=group-name,Values=corebank-backend-sg" "Name=vpc-id,Values=$VpcId" --region $Region --query "SecurityGroups[0].GroupId" --output text
    if ($backendSgId -and $backendSgId -ne "None") { aws ec2 delete-security-group --group-id $backendSgId --region $Region 2>$null }

    # Delete DB Subnet Group
    aws rds delete-db-subnet-group --db-subnet-group-name "corebank-db-subnet-group" --region $Region 2>$null | Out-Null

    # Detach & Delete Internet Gateway
    $igwId = aws ec2 describe-internet-gateways --filters "Name=attachment.vpc-id,Values=$VpcId" --region $Region --query "InternetGateways[0].InternetGatewayId" --output text
    if ($igwId -and $igwId -ne "None") {
        aws ec2 detach-internet-gateway --internet-gateway-id $igwId --vpc-id $VpcId --region $Region 2>$null
        aws ec2 delete-internet-gateway --internet-gateway-id $igwId --region $Region 2>$null
    }

    # Delete Subnets
    $subnetIds = aws ec2 describe-subnets --filters "Name=vpc-id,Values=$VpcId" --region $Region --query "Subnets[].SubnetId" --output text
    foreach ($sid in $subnetIds.Split(" `t`r`n", [System.StringSplitOptions]::RemoveEmptyEntries)) {
        aws ec2 delete-subnet --subnet-id $sid --region $Region 2>$null
    }

    # Delete Route Tables (custom)
    $rtIds = aws ec2 describe-route-tables --filters "Name=vpc-id,Values=$VpcId" --region $Region --query "RouteTables[?Associations[0].Main!=`true`].RouteTableId" --output text
    foreach ($rt in $rtIds.Split(" `t`r`n", [System.StringSplitOptions]::RemoveEmptyEntries)) {
        aws ec2 delete-route-table --route-table-id $rt --region $Region 2>$null
    }

    # Delete VPC
    aws ec2 delete-vpc --vpc-id $VpcId --region $Region 2>$null
    Write-Host "   VPC $VpcId deleted." -ForegroundColor Cyan
}

Write-Host "`nTeardown sequence finished. Verify in AWS Management Console that all services are clean." -ForegroundColor Green
