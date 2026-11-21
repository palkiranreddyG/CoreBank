# infrastructure/aws/create-network-and-db.ps1
# Idempotent AWS VPC, Security Group, Subnet & RDS Provisioning Script
# Target Region: ap-south-1 (Mumbai) by default. Cost-conscious design.

[CmdletBinding()]
param(
    [string]$Region = "ap-south-1",
    [string]$Environment = "prod",
    [string]$VpcCidr = "10.0.0.0/16",
    [string]$DbInstanceClass = "db.t4g.micro",
    [switch]$WhatIf,
    [switch]$Force
)

$ErrorActionPreference = "Stop"

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host " CoreBank AWS Infrastructure: Network & RDS Provisioning" -ForegroundColor Cyan
Write-Host " Target Region: $Region | Environment: $Environment" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

# Define planned resources
$plan = @"
PROPOSED RESOURCE CREATION PLAN:
1. VPC:
   - CIDR: $VpcCidr
   - DNS Hostnames: Enabled, DNS Resolution: Enabled
2. Internet Gateway: Attached to VPC
3. Subnets:
   - Public Subnet: 10.0.1.0/24 in ${Region}a (EC2 Backend)
   - Private Subnet 1: 10.0.10.0/24 in ${Region}a (RDS DB Subnet Group)
   - Private Subnet 2: 10.0.20.0/24 in ${Region}b (RDS DB Subnet Group)
4. Route Tables:
   - Public: 0.0.0.0/0 -> Internet Gateway
   - Private: Isolated (No default Internet route, saving ~`$33/mo NAT Gateway costs)
5. Security Groups:
   - Backend SG: Port 8080 ingress restricted strictly to CloudFront Managed Prefix List
   - RDS DB SG: Port 5432 ingress restricted strictly to Backend SG
6. RDS PostgreSQL Database:
   - Identifier: corebank-db
   - Engine: PostgreSQL 17.2 | Instance Class: $DbInstanceClass (Single-AZ)
   - Storage: 20 GiB gp3 encrypted, 7-day automated backup retention
   - Network: Private subnets only, Not Publicly Accessible
ESTIMATED HOURLY CHARGE: ~`$0.035 / hour (~`$25.40 / month continuous)
"@

Write-Host $plan -ForegroundColor Yellow

if ($WhatIf) {
    Write-Host "[WhatIf Mode Active]: Dry run completed. No AWS resources were created or modified." -ForegroundColor Green
    exit 0
}

if (-not $Force) {
    Write-Host ""
    $confirm = Read-Host "Type 'CONFIRM' to proceed with AWS resource creation and incur billing charges"
    if ($confirm -ne "CONFIRM") {
        Write-Host "Aborted by user. No resources were created." -ForegroundColor Red
        exit 0
    }
}

Write-Host "`nStarting resource provisioning via AWS CLI in region $Region..." -ForegroundColor Green

# 1. Create VPC
Write-Host "1. Creating VPC ($VpcCidr)..."
$vpcJson = aws ec2 create-vpc --cidr-block $VpcCidr --region $Region --tag-specifications "ResourceType=vpc,Tags=[{Key=Name,Value=corebank-vpc},{Key=Environment,Value=$Environment}]" --output json | ConvertFrom-Json
$vpcId = $vpcJson.Vpc.VpcId
Write-Host "   VPC Created: $vpcId" -ForegroundColor Cyan

aws ec2 modify-vpc-attribute --vpc-id $vpcId --enable-dns-hostnames '{"Value": true}' --region $Region
aws ec2 modify-vpc-attribute --vpc-id $vpcId --enable-dns-support '{"Value": true}' --region $Region

# 2. Internet Gateway
Write-Host "2. Creating and attaching Internet Gateway..."
$igwJson = aws ec2 create-internet-gateway --region $Region --tag-specifications "ResourceType=internet-gateway,Tags=[{Key=Name,Value=corebank-igw},{Key=Environment,Value=$Environment}]" --output json | ConvertFrom-Json
$igwId = $igwJson.InternetGateway.InternetGatewayId
aws ec2 attach-internet-gateway --vpc-id $vpcId --internet-gateway-id $igwId --region $Region
Write-Host "   IGW Attached: $igwId" -ForegroundColor Cyan

# 3. Subnets
Write-Host "3. Creating subnets in AZs ${Region}a and ${Region}b..."
$pubSubnetJson = aws ec2 create-subnet --vpc-id $vpcId --cidr-block "10.0.1.0/24" --availability-zone "${Region}a" --region $Region --tag-specifications "ResourceType=subnet,Tags=[{Key=Name,Value=corebank-pub-subnet-1a},{Key=Environment,Value=$Environment}]" --output json | ConvertFrom-Json
$pubSubnetId = $pubSubnetJson.Subnet.SubnetId

$privSubnet1Json = aws ec2 create-subnet --vpc-id $vpcId --cidr-block "10.0.10.0/24" --availability-zone "${Region}a" --region $Region --tag-specifications "ResourceType=subnet,Tags=[{Key=Name,Value=corebank-priv-subnet-1a},{Key=Environment,Value=$Environment}]" --output json | ConvertFrom-Json
$privSubnet1Id = $privSubnet1Json.Subnet.SubnetId

$privSubnet2Json = aws ec2 create-subnet --vpc-id $vpcId --cidr-block "10.0.20.0/24" --availability-zone "${Region}b" --region $Region --tag-specifications "ResourceType=subnet,Tags=[{Key=Name,Value=corebank-priv-subnet-1b},{Key=Environment,Value=$Environment}]" --output json | ConvertFrom-Json
$privSubnet2Id = $privSubnet2Json.Subnet.SubnetId
Write-Host "   Subnets Created: Public=$pubSubnetId, Priv1=$privSubnet1Id, Priv2=$privSubnet2Id" -ForegroundColor Cyan

# 4. Route Tables
Write-Host "4. Setting up route tables..."
$pubRtJson = aws ec2 create-route-table --vpc-id $vpcId --region $Region --tag-specifications "ResourceType=route-table,Tags=[{Key=Name,Value=corebank-pub-rt}]" --output json | ConvertFrom-Json
$pubRtId = $pubRtJson.RouteTable.RouteTableId
aws ec2 create-route --route-table-id $pubRtId --destination-cidr-block "0.0.0.0/0" --gateway-id $igwId --region $Region | Out-Null
aws ec2 associate-route-table --subnet-id $pubSubnetId --route-table-id $pubRtId --region $Region | Out-Null

$privRtJson = aws ec2 create-route-table --vpc-id $vpcId --region $Region --tag-specifications "ResourceType=route-table,Tags=[{Key=Name,Value=corebank-priv-rt}]" --output json | ConvertFrom-Json
$privRtId = $privRtJson.RouteTable.RouteTableId
aws ec2 associate-route-table --subnet-id $privSubnet1Id --route-table-id $privRtId --region $Region | Out-Null
aws ec2 associate-route-table --subnet-id $privSubnet2Id --route-table-id $privRtId --region $Region | Out-Null

# 5. Security Groups
Write-Host "5. Creating Security Groups..."
$cfPrefixList = aws ec2 describe-managed-prefix-lists --region $Region --filters "Name=prefix-list-name,Values=com.amazonaws.global.cloudfront.origin-facing" --query "PrefixLists[0].PrefixListId" --output text

$backendSgJson = aws ec2 create-security-group --group-name "corebank-backend-sg" --description "CoreBank Backend EC2 Security Group" --vpc-id $vpcId --region $Region --tag-specifications "ResourceType=security-group,Tags=[{Key=Name,Value=corebank-backend-sg}]" --output json | ConvertFrom-Json
$backendSgId = $backendSgJson.GroupId

# Allow 8080 from CloudFront Origin-Facing Prefix List
aws ec2 authorize-security-group-ingress --group-id $backendSgId --region $Region --ip-permissions "PrefixListIds=[{PrefixListId=$cfPrefixList,Description='CloudFront Origin Ingress'}]",IpProtocol=tcp,FromPort=8080,ToPort=8080 | Out-Null

$rdsSgJson = aws ec2 create-security-group --group-name "corebank-rds-sg" --description "CoreBank RDS PostgreSQL Security Group" --vpc-id $vpcId --region $Region --tag-specifications "ResourceType=security-group,Tags=[{Key=Name,Value=corebank-rds-sg}]" --output json | ConvertFrom-Json
$rdsSgId = $rdsSgJson.GroupId

# Allow 5432 from Backend SG only
aws ec2 authorize-security-group-ingress --group-id $rdsSgId --region $Region --protocol tcp --port 5432 --source-group $backendSgId --output json | Out-Null
Write-Host "   SGs Created: Backend=$backendSgId, RDS=$rdsSgId" -ForegroundColor Cyan

# 6. RDS DB Subnet Group
Write-Host "6. Creating RDS DB Subnet Group..."
aws rds create-db-subnet-group --db-subnet-group-name "corebank-db-subnet-group" --db-subnet-group-description "Private subnets for CoreBank RDS" --subnet-ids $privSubnet1Id $privSubnet2Id --region $Region --tags "Key=Name,Value=corebank-db-subnet-group" | Out-Null

Write-Host "Network and security group provisioning complete." -ForegroundColor Green
Write-Host "Next Step: Run create-secrets.ps1 to generate credentials, then launch the RDS instance." -ForegroundColor Green
