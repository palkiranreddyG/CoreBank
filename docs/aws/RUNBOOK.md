# CoreBank — AWS Deployment Runbook (ap-south-1 Mumbai)

> [!IMPORTANT]
> **GO-LIVE NOTICE & COST GOVERNANCE:**
> This runbook contains exact `aws` CLI commands for deploying CoreBank to AWS.
> **DO NOT run these commands without explicit cost approval and budget allocation.**
> All infrastructure costs must be reviewed. Every command below is designed to be executed manually by an authorized cloud engineer.

---

## 1. Architectural Architecture & Cost Estimation

### 1.1 Target Architecture
- **Single Public Domain / Origin Routing:**
  - Amazon CloudFront acts as the single edge domain (`https://dXXXXXXXXX.cloudfront.net` or custom domain).
  - **Static Frontend:** Default behavior (`/*`) routes to a private Amazon S3 bucket via Origin Access Control (OAC). 403 and 404 error responses are mapped to `/index.html` (HTTP 200) for Angular SPA routing.
  - **Dynamic Backend:** Pattern `/api/*` and `/actuator/*` routes to an Amazon EC2 origin (`t4g.small` or `t3.small` running Amazon Linux 2023 with Amazon Corretto 21).
  - **Cookie & Origin Parity:** Sharing a single origin domain ensures `SameSite=Strict` and `HttpOnly` refresh token cookies operate seamlessly without Cross-Origin Resource Sharing (CORS) complexity or third-party cookie blocking.
- **Backend Compute & Security Isolation:**
  - One EC2 instance (`t4g.small` ARM64 / Graviton2 in `ap-south-1a`).
  - Security Group `corebank-backend-sg` accepts HTTP traffic on port 8080 **strictly from the AWS CloudFront Origin-Facing Managed Prefix List** (`com.amazonaws.global.cloudfront.origin-facing`). Direct public internet access to port 8080 is blocked at the AWS network edge.
  - IAM Instance Profile grants least-privilege permissions: reading Secrets Manager secrets under `corebank/prod/*` and writing logs to Amazon CloudWatch.
- **Relational Database (RDS PostgreSQL):**
  - Amazon RDS PostgreSQL 17 (or 16), instance class `db.t4g.micro`, 20 GiB gp3 encrypted storage, 7-day automated backups.
  - Deployed in private subnets across two Availability Zones (`ap-south-1a`, `ap-south-1b`). Not publicly accessible (`--no-publicly-accessible`).
  - Security Group `corebank-rds-sg` permits inbound port 5432 **only** from `corebank-backend-sg`.
  - Roles `corebank_owner` (Flyway schema manager) and `corebank_app` (runtime application) configured with strict least privilege matching `scripts/setup-local-db.ps1`.
- **Secrets & Governance:**
  - AWS Secrets Manager stores database credentials, JWT secret (256-bit), and admin credentials.
  - Amazon CloudWatch manages log streams and operational alarms (5xx errors, high CPU, RDS connection pool spikes).

```
                      +---------------------------------------+
                      |          End User Browser             |
                      +-------------------+-------------------+
                                          |
                                          | HTTPS (Port 443)
                                          v
                      +-------------------+-------------------+
                      |         Amazon CloudFront             |
                      |  Default Cert: *.cloudfront.net       |
                      +---------+-------------------+---------+
                                |                   |
             Default (/*)       |                   | /api/* & /actuator/*
             S3 Origin (OAC)    |                   | EC2 Origin
                                v                   v
          +---------------------+----+     +--------+--------------------+
          | Amazon S3 Private Bucket |     | EC2 Instance (t4g.small)    |
          | Angular 21 SPA Assets    |     | Security Group:             |
          +--------------------------+     |  Port 8080 from CloudFront  |
                                           |  Managed Prefix List Only   |
                                           +--------+--------------------+
                                                    |
                                                    | Private Subnet (Port 5432)
                                                    v
                                           +--------+--------------------+
                                           | Amazon RDS PostgreSQL 17    |
                                           | Class: db.t4g.micro         |
                                           | Storage: 20 GiB gp3 (Enc.)  |
                                           | Security Group:             |
                                           |  Port 5432 from EC2 SG Only |
                                           +-----------------------------+
```

---

### 1.2 Monthly Cost Estimate (ap-south-1 Mumbai)

> [!NOTE]
> All figures below are **estimates based on AWS on-demand pricing in ap-south-1 (Mumbai)** as of late 2024 / 2025. They are provided for capacity planning and budget evaluation, not as contractual quotes.

| Service | Resource Specification | Pricing Model | Estimated Cost (USD/month) |
| :--- | :--- | :--- | :--- |
| **Amazon EC2** | 1 × `t4g.small` (2 vCPU, 2 GiB RAM, Graviton2) | On-Demand (~$0.0168/hr × 730 hrs) | ~$12.26 |
| **EBS Storage** | 30 GiB gp3 root volume | $0.088/GB-month | ~$2.64 |
| **Amazon RDS** | 1 × `db.t4g.micro` (Single-AZ, 2 vCPU, 1 GiB RAM) | On-Demand (~$0.018/hr × 730 hrs) | ~$13.14 |
| **RDS Storage** | 20 GiB gp3 encrypted storage + 7-day backups | $0.115/GB-month | ~$2.30 |
| **Amazon S3** | Standard Storage (< 1 GB) + GET/PUT requests | ~$0.025/GB-month | < $0.50 |
| **CloudFront** | Data Transfer Out (First 1 TB free under AWS Free Tier) | Free Tier eligible / ~$0.085/GB | ~$0.00 – $1.50 |
| **Secrets Manager**| 2 Secrets (`db-credentials`, `app-secrets`) | $0.40/secret/month + API calls | ~$0.90 |
| **CloudWatch** | Logs (1 GB ingestion) + 3 Alarms | $0.50/GB + $0.10/alarm | ~$0.80 |
| **VPC / Networking**| VPC, IGW, Route Tables (No NAT Gateway used to save cost) | Free | $0.00 |
| **TOTAL (Continuous 24/7)** | | | **~$32.50 – $34.00 / month** |
| **TOTAL (Stopped Nights/Weekends ~200 hrs/mo)** | (EC2 & RDS stopped when not testing) | Pay only for EBS/RDS storage | **~$12.00 – $15.00 / month** |

*Architectural Cost-Saving Note:* A standard AWS NAT Gateway costs ~$32.85/month ($0.045/hr) plus data processing. To keep development costs low, the EC2 instance resides in a public subnet with an auto-assigned public IP so it can directly pull OS security patches and communicate with AWS Secrets Manager endpoints without a NAT Gateway. Inbound security is preserved because the EC2 Security Group strictly limits ingress port 8080 to the CloudFront managed prefix list.

---

### 1.3 CloudFront-to-EC2 Hop Limitation & Custom Domain Roadmap

- **Current Architecture (Default Certificate):**
  - CloudFront terminates client TLS using `*.cloudfront.net`.
  - CloudFront connects to the EC2 origin via HTTP on port 8080.
  - *Risk Mitigation:* Public exposure is prevented by the AWS CloudFront Origin-Facing Managed Prefix List (`com.amazonaws.global.cloudfront.origin-facing`) on the EC2 security group. Any direct requests bypassing CloudFront are dropped at the packet filter level.
- **Production Roadmap (Custom Domain + ACM):**
  - To achieve full end-to-end encryption in transit:
    1. Register a domain in Amazon Route 53 (e.g. `bank.example.com`).
    2. Provision an AWS Certificate Manager (ACM) public certificate in `us-east-1` for CloudFront (`bank.example.com`).
    3. Provision an Application Load Balancer (ALB) or install NGINX with Let's Encrypt / ACM certificate on the EC2 origin.
    4. Configure CloudFront origin protocol policy to `HTTPS Only`.

---

## 2. Prerequisites & Preparation

1. **AWS CLI Installation & Configuration:**
   Ensure AWS CLI v2 is installed:
   ```bash
   aws --version
   ```
2. **Set Target Region:**
   ```bash
   export AWS_DEFAULT_REGION="ap-south-1"
   export AWS_REGION="ap-south-1"
   ```
3. **Verify Active IAM Identity:**
   ```bash
   aws sts get-caller-identity
   ```
   *Expected Output:* JSON displaying your `UserId`, `Account`, and `Arn`.
4. **Allocate SSH Key Pair (Optional for EC2 access):**
   ```bash
   aws ec2 create-key-pair \
     --key-name corebank-key \
     --query 'KeyMaterial' \
     --output text > corebank-key.pem
   chmod 400 corebank-key.pem
   ```

---

## 3. Step-by-Step Deployment Instructions

### Step 1: Network & VPC Provisioning

#### 1.1 Create VPC
```bash
VPC_ID=$(aws ec2 create-vpc \
  --cidr-block 10.0.0.0/16 \
  --tag-specifications 'ResourceType=vpc,Tags=[{Key=Name,Value=corebank-vpc},{Key=Environment,Value=prod}]' \
  --query 'Vpc.VpcId' \
  --output text)
echo "Created VPC: $VPC_ID"
```
*Expected Output:* `Created VPC: vpc-0a1b2c3d4e5f6g7h8`

Enable DNS hostnames and support:
```bash
aws ec2 modify-vpc-attribute --vpc-id "$VPC_ID" --enable-dns-hostnames '{"Value": true}'
aws ec2 modify-vpc-attribute --vpc-id "$VPC_ID" --enable-dns-support '{"Value": true}'
```

#### 1.2 Create Internet Gateway
```bash
IGW_ID=$(aws ec2 create-internet-gateway \
  --tag-specifications 'ResourceType=internet-gateway,Tags=[{Key=Name,Value=corebank-igw}]' \
  --query 'InternetGateway.InternetGatewayId' \
  --output text)
aws ec2 attach-internet-gateway --vpc-id "$VPC_ID" --internet-gateway-id "$IGW_ID"
echo "Attached IGW: $IGW_ID"
```

#### 1.3 Create Subnets
- **Public Subnet (EC2 Backend):** `ap-south-1a`, CIDR `10.0.1.0/24`
- **Private Subnet 1 (RDS DB):** `ap-south-1a`, CIDR `10.0.10.0/24`
- **Private Subnet 2 (RDS DB):** `ap-south-1b`, CIDR `10.0.20.0/24`

```bash
# Public Subnet
PUB_SUBNET_ID=$(aws ec2 create-subnet \
  --vpc-id "$VPC_ID" \
  --cidr-block 10.0.1.0/24 \
  --availability-zone ap-south-1a \
  --tag-specifications 'ResourceType=subnet,Tags=[{Key=Name,Value=corebank-pub-subnet-1a}]' \
  --query 'Subnet.SubnetId' \
  --output text)

# Private Subnets for RDS Subnet Group (RDS requires >= 2 AZs)
PRIV_SUBNET_1=$(aws ec2 create-subnet \
  --vpc-id "$VPC_ID" \
  --cidr-block 10.0.10.0/24 \
  --availability-zone ap-south-1a \
  --tag-specifications 'ResourceType=subnet,Tags=[{Key=Name,Value=corebank-priv-subnet-1a}]' \
  --query 'Subnet.SubnetId' \
  --output text)

PRIV_SUBNET_2=$(aws ec2 create-subnet \
  --vpc-id "$VPC_ID" \
  --cidr-block 10.0.20.0/24 \
  --availability-zone ap-south-1b \
  --tag-specifications 'ResourceType=subnet,Tags=[{Key=Name,Value=corebank-priv-subnet-1b}]' \
  --query 'Subnet.SubnetId' \
  --output text)

echo "Subnets: Pub=$PUB_SUBNET_ID, Priv1=$PRIV_SUBNET_1, Priv2=$PRIV_SUBNET_2"
```

#### 1.4 Route Tables
```bash
# Public Route Table
PUB_RT_ID=$(aws ec2 create-route-table \
  --vpc-id "$VPC_ID" \
  --tag-specifications 'ResourceType=route-table,Tags=[{Key=Name,Value=corebank-pub-rt}]' \
  --query 'RouteTable.RouteTableId' \
  --output text)

aws ec2 create-route \
  --route-table-id "$PUB_RT_ID" \
  --destination-cidr-block 0.0.0.0/0 \
  --gateway-id "$IGW_ID"

aws ec2 associate-route-table --subnet-id "$PUB_SUBNET_ID" --route-table-id "$PUB_RT_ID"

# Private Route Table (Isolated: no default Internet gateway route)
PRIV_RT_ID=$(aws ec2 create-route-table \
  --vpc-id "$VPC_ID" \
  --tag-specifications 'ResourceType=route-table,Tags=[{Key=Name,Value=corebank-priv-rt}]' \
  --query 'RouteTable.RouteTableId' \
  --output text)

aws ec2 associate-route-table --subnet-id "$PRIV_SUBNET_1" --route-table-id "$PRIV_RT_ID"
aws ec2 associate-route-table --subnet-id "$PRIV_SUBNET_2" --route-table-id "$PRIV_RT_ID"
```

---

### Step 2: Security Groups Configuration

#### 2.1 Retrieve CloudFront Origin-Facing Managed Prefix List ID
AWS manages a dynamic prefix list containing all CloudFront edge server CIDRs:
```bash
CF_PREFIX_LIST_ID=$(aws ec2 describe-managed-prefix-lists \
  --filters "Name=prefix-list-name,Values=com.amazonaws.global.cloudfront.origin-facing" \
  --query 'PrefixLists[0].PrefixListId' \
  --output text)
echo "CloudFront Prefix List: $CF_PREFIX_LIST_ID"
```
*Expected Output:* `CloudFront Prefix List: pl-b8a1c4d1`

#### 2.2 Create Backend Security Group
```bash
BACKEND_SG_ID=$(aws ec2 create-security-group \
  --group-name "corebank-backend-sg" \
  --description "Security group for CoreBank Spring Boot backend instance" \
  --vpc-id "$VPC_ID" \
  --tag-specifications 'ResourceType=security-group,Tags=[{Key=Name,Value=corebank-backend-sg}]' \
  --query 'GroupId' \
  --output text)

# Allow port 8080 ONLY from CloudFront edge nodes
aws ec2 authorize-security-group-ingress \
  --group-id "$BACKEND_SG_ID" \
  --ip-permissions "PrefixListIds=[{PrefixListId=$CF_PREFIX_LIST_ID,Description='CloudFront Origin Facing'}]",IpProtocol=tcp,FromPort=8080,ToPort=8080

# Optional: Allow SSH (Port 22) restricted strictly to your admin IP address
ADMIN_IP=$(curl -s https://checkip.amazonaws.com)
aws ec2 authorize-security-group-ingress \
  --group-id "$BACKEND_SG_ID" \
  --protocol tcp --port 22 --cidr "${ADMIN_IP}/32" \
  --description "Admin SSH access"

echo "Backend SG created: $BACKEND_SG_ID"
```

#### 2.3 Create RDS Database Security Group
```bash
RDS_SG_ID=$(aws ec2 create-security-group \
  --group-name "corebank-rds-sg" \
  --description "Security group for CoreBank RDS PostgreSQL instance" \
  --vpc-id "$VPC_ID" \
  --tag-specifications 'ResourceType=security-group,Tags=[{Key=Name,Value=corebank-rds-sg}]' \
  --query 'GroupId' \
  --output text)

# Allow PostgreSQL (Port 5432) strictly from Backend SG
aws ec2 authorize-security-group-ingress \
  --group-id "$RDS_SG_ID" \
  --protocol tcp --port 5432 \
  --source-group "$BACKEND_SG_ID" \
  --description "PostgreSQL traffic from CoreBank EC2 backend"

echo "RDS SG created: $RDS_SG_ID"
```

---

### Step 3: Secrets Generation in AWS Secrets Manager

Secrets are generated with high entropy and stored directly in Secrets Manager (never printed to logs):

```bash
# Generate random passwords (or use infrastructure/aws/create-secrets.ps1)
OWNER_PASS=$(openssl rand -base64 24 | tr -dc 'a-zA-Z0-9' | head -c 24)
APP_PASS=$(openssl rand -base64 24 | tr -dc 'a-zA-Z0-9' | head -c 24)
ADMIN_PASS=$(openssl rand -base64 24 | tr -dc 'a-zA-Z0-9' | head -c 24)
JWT_SECRET=$(openssl rand -hex 32)

# Secret 1: Database Credentials
DB_SECRET_ARN=$(aws secretsmanager create-secret \
  --name "corebank/prod/db-credentials" \
  --description "CoreBank PostgreSQL credentials for owner and runtime roles" \
  --secret-string "{\"db_name\":\"corebank_prod\",\"owner_user\":\"corebank_owner\",\"owner_password\":\"$OWNER_PASS\",\"app_user\":\"corebank_app\",\"app_password\":\"$APP_PASS\"}" \
  --query 'ARN' \
  --output text)

# Secret 2: Application Secrets
APP_SECRET_ARN=$(aws secretsmanager create-secret \
  --name "corebank/prod/app-secrets" \
  --description "CoreBank application security keys and bootstrap admin credentials" \
  --secret-string "{\"jwt_secret\":\"$JWT_SECRET\",\"admin_email\":\"admin@corebank.internal\",\"admin_password\":\"$ADMIN_PASS\"}" \
  --query 'ARN' \
  --output text)

echo "Secrets stored: $DB_SECRET_ARN, $APP_SECRET_ARN"
```

---

### Step 4: Amazon RDS PostgreSQL Provisioning

#### 4.1 Create DB Subnet Group
```bash
aws rds create-db-subnet-group \
  --db-subnet-group-name "corebank-db-subnet-group" \
  --db-subnet-group-description "Private subnets for CoreBank RDS instance" \
  --subnet-ids "$PRIV_SUBNET_1" "$PRIV_SUBNET_2" \
  --tags "Key=Name,Value=corebank-db-subnet-group"
```

#### 4.2 Create RDS PostgreSQL Instance
Generate an initial master password:
```bash
RDS_MASTER_PASS=$(openssl rand -base64 24 | tr -dc 'a-zA-Z0-9' | head -c 24)
```

Create the instance (`db.t4g.micro`, 20 GiB gp3, encrypted, 7-day backup retention, single-AZ for cost):
```bash
aws rds create-db-instance \
  --db-instance-identifier "corebank-db" \
  --db-instance-class "db.t4g.micro" \
  --engine "postgres" \
  --engine-version "17.2" \
  --allocated-storage 20 \
  --storage-type "gp3" \
  --master-username "postgres" \
  --master-user-password "$RDS_MASTER_PASS" \
  --db-name "postgres" \
  --vpc-security-group-ids "$RDS_SG_ID" \
  --db-subnet-group-name "corebank-db-subnet-group" \
  --no-publicly-accessible \
  --storage-encrypted \
  --backup-retention-period 7 \
  --auto-minor-version-upgrade \
  --tags "Key=Name,Value=corebank-db" "Key=Environment,Value=prod"
```

Wait until the database status becomes `available`:
```bash
aws rds wait db-instance-available --db-instance-identifier "corebank-db"
RDS_ENDPOINT=$(aws rds describe-db-instances \
  --db-instance-identifier "corebank-db" \
  --query 'DBInstances[0].Endpoint.Address' \
  --output text)
echo "RDS Endpoint: $RDS_ENDPOINT"
```

---

### Step 5: Database Role Bootstrap (Least Privilege)

The database roles must be created with identical privilege boundaries as `scripts/setup-local-db.ps1`:
1. Connect to the EC2 backend instance (or run a one-time bastion script):
```bash
psql -h "$RDS_ENDPOINT" -U postgres -d postgres
```
2. Execute role and database creation DDL:
```sql
CREATE DATABASE corebank_prod;
\c corebank_prod

-- Revoke public permissions
REVOKE ALL ON SCHEMA public FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;

-- Create corebank_owner (for Flyway schema migrations)
CREATE ROLE corebank_owner WITH LOGIN PASSWORD '<OWNER_PASS_FROM_SECRETS>';
GRANT CONNECT ON DATABASE corebank_prod TO corebank_owner;
GRANT ALL ON SCHEMA public TO corebank_owner;
ALTER SCHEMA public OWNER TO corebank_owner;

-- Create corebank_app (for runtime web requests)
CREATE ROLE corebank_app WITH LOGIN PASSWORD '<APP_PASS_FROM_SECRETS>' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
GRANT CONNECT ON DATABASE corebank_prod TO corebank_app;
GRANT USAGE ON SCHEMA public TO corebank_app;

-- Default privileges: app role gets SELECT, INSERT, UPDATE, sequence USAGE; DELETE is revoked
ALTER DEFAULT PRIVILEGES FOR ROLE corebank_owner IN SCHEMA public
    GRANT SELECT, INSERT, UPDATE ON TABLES TO corebank_app;

ALTER DEFAULT PRIVILEGES FOR ROLE corebank_owner IN SCHEMA public
    GRANT USAGE, SELECT ON SEQUENCES TO corebank_app;
```

---

### Step 6: IAM Instance Profile & EC2 Provisioning

#### 6.1 Create IAM Role for EC2
Create trust policy (`trust-policy.json`):
```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": { "Service": "ec2.amazonaws.com" },
      "Action": "sts:AssumeRole"
    }
  ]
}
```

Create role and policy:
```bash
aws iam create-role \
  --role-name CoreBankEC2Role \
  --assume-role-policy-document file://trust-policy.json

# Attach CloudWatch Agent Policy
aws iam attach-role-policy \
  --role-name CoreBankEC2Role \
  --policy-arn arn:aws:iam::aws:policy/CloudWatchAgentServerPolicy

# Attach SSM Managed Instance Policy (for SSH-less session management)
aws iam attach-role-policy \
  --role-name CoreBankEC2Role \
  --policy-arn arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore
```

Create least-privilege policy for Secrets Manager (`secrets-policy.json`):
```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "AllowReadCoreBankSecrets",
      "Effect": "Allow",
      "Action": [
        "secretsmanager:GetSecretValue",
        "secretsmanager:DescribeSecret"
      ],
      "Resource": "arn:aws:secretsmanager:ap-south-1:*:secret:corebank/prod/*"
    }
  ]
}
```

Attach to role and create instance profile:
```bash
aws iam put-role-policy \
  --role-name CoreBankEC2Role \
  --policy-name CoreBankSecretsRead \
  --policy-document file://secrets-policy.json

aws iam create-instance-profile --instance-profile-name CoreBankInstanceProfile
aws iam add-role-to-instance-profile \
  --instance-profile-name CoreBankInstanceProfile \
  --role-name CoreBankEC2Role
```

#### 6.2 Launch EC2 Instance
Retrieve latest Amazon Linux 2023 ARM64 AMI:
```bash
AMI_ID=$(aws ssm get-parameter \
  --name "/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-arm64" \
  --query 'Parameter.Value' \
  --output text)
echo "AL2023 ARM64 AMI: $AMI_ID"
```

Launch instance:
```bash
EC2_INSTANCE_ID=$(aws ec2 run-instances \
  --image-id "$AMI_ID" \
  --instance-type "t4g.small" \
  --key-name "corebank-key" \
  --security-group-ids "$BACKEND_SG_ID" \
  --subnet-id "$PUB_SUBNET_ID" \
  --associate-public-ip-address \
  --iam-instance-profile Name=CoreBankInstanceProfile \
  --block-device-mappings '[{"DeviceName":"/dev/xvda","Ebs":{"VolumeSize":30,"VolumeType":"gp3","Encrypted":true}}]' \
  --tag-specifications 'ResourceType=instance,Tags=[{Key=Name,Value=corebank-backend},{Key=Environment,Value=prod}]' \
  --query 'Instances[0].InstanceId' \
  --output text)

echo "EC2 Instance launched: $EC2_INSTANCE_ID"
aws ec2 wait instance-running --instance-ids "$EC2_INSTANCE_ID"

EC2_PUBLIC_DNS=$(aws ec2 describe-instances \
  --instance-ids "$EC2_INSTANCE_ID" \
  --query 'Reservations[0].Instances[0].PublicDnsName' \
  --output text)
echo "EC2 Public DNS: $EC2_PUBLIC_DNS"
```

---

### Step 7: S3 Bucket & CloudFront Origin Access Control (OAC)

#### 7.1 Create Private S3 Bucket for Frontend
```bash
ACCOUNT_ID=$(aws sts get-caller-identity --query 'Account' --output text)
BUCKET_NAME="corebank-frontend-prod-${ACCOUNT_ID}"

aws s3api create-bucket \
  --bucket "$BUCKET_NAME" \
  --region ap-south-1 \
  --create-bucket-configuration LocationConstraint=ap-south-1

# Enforce strict Public Access Block
aws s3api put-public-access-block \
  --bucket "$BUCKET_NAME" \
  --public-access-block-configuration "BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true"

# Enforce AES256 server-side encryption
aws s3api put-bucket-encryption \
  --bucket "$BUCKET_NAME" \
  --server-side-encryption-configuration '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"AES256"}}]}'
```

#### 7.2 Create CloudFront Origin Access Control (OAC)
```bash
OAC_ID=$(aws cloudfront create-origin-access-control \
  --origin-access-control-config '{
    "Name": "corebank-frontend-oac",
    "Description": "OAC for CoreBank S3 Frontend",
    "SigningProtocol": "sigv4",
    "SigningBehavior": "always",
    "OriginAccessControlOriginType": "s3"
  }' \
  --query 'OriginAccessControl.Id' \
  --output text)
echo "OAC ID: $OAC_ID"
```

#### 7.3 Create CloudFront Distribution
Generate distribution configuration with two origins:
1. S3 bucket (`/*`)
2. EC2 backend (`/api/*` and `/actuator/*`)
SPA error mappings: 403 & 404 -> `/index.html` (HTTP 200).

```bash
# Distribution creation CLI call using distribution-config.json (provided in infrastructure/aws/deploy-frontend.ps1)
DISTRIBUTION_ID=$(aws cloudfront create-distribution-with-tags \
  --distribution-config file://cf-config.json \
  --query 'Distribution.Id' \
  --output text)
echo "CloudFront Distribution: $DISTRIBUTION_ID"

CF_DOMAIN=$(aws cloudfront get-distribution \
  --id "$DISTRIBUTION_ID" \
  --query 'Distribution.DomainName' \
  --output text)
echo "CloudFront URL: https://$CF_DOMAIN"
```

#### 7.4 Apply S3 Bucket Policy (OAC Access Only)
```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "AllowCloudFrontServicePrincipalReadOnly",
      "Effect": "Allow",
      "Principal": { "Service": "cloudfront.amazonaws.com" },
      "Action": "s3:GetObject",
      "Resource": "arn:aws:s3:::<BUCKET_NAME>/*",
      "Condition": {
        "StringEquals": {
          "AWS:SourceArn": "arn:aws:cloudfront::<ACCOUNT_ID>:distribution/<DISTRIBUTION_ID>"
        }
      }
    }
  ]
}
```

---

### Step 8: CloudWatch Alarms & Monitoring

Create operational alarms to maintain system reliability:

```bash
# Alarm 1: Backend EC2 CPU Utilization > 80%
aws cloudwatch put-metric-alarm \
  --alarm-name "CoreBank-EC2-HighCPU" \
  --alarm-description "Triggers when EC2 backend CPU exceeds 80% for 5 minutes" \
  --metric-name CPUUtilization \
  --namespace AWS/EC2 \
  --statistic Average \
  --period 300 \
  --threshold 80.0 \
  --comparison-operator GreaterThanOrEqualToThreshold \
  --dimensions Name=InstanceId,Value="$EC2_INSTANCE_ID" \
  --evaluation-periods 1

# Alarm 2: CloudFront 5xx Error Rate > 5%
aws cloudwatch put-metric-alarm \
  --alarm-name "CoreBank-CloudFront-5xxRate" \
  --alarm-description "Triggers when CloudFront 5xx error rate exceeds 5%" \
  --metric-name 5xxErrorRate \
  --namespace AWS/CloudFront \
  --statistic Average \
  --period 300 \
  --threshold 5.0 \
  --comparison-operator GreaterThanOrEqualToThreshold \
  --dimensions Name=DistributionId,Value="$DISTRIBUTION_ID" Name=Region,Value=Global \
  --evaluation-periods 1

# Alarm 3: RDS Database Connections > 18 (near pool max 20)
aws cloudwatch put-metric-alarm \
  --alarm-name "CoreBank-RDS-HighConnections" \
  --alarm-description "Triggers when database connection count nears HikariCP limit" \
  --metric-name DatabaseConnections \
  --namespace AWS/RDS \
  --statistic Maximum \
  --period 300 \
  --threshold 18.0 \
  --comparison-operator GreaterThanOrEqualToThreshold \
  --dimensions Name=DBInstanceIdentifier,Value="corebank-db" \
  --evaluation-periods 1
```

---

### Step 9: Verification & Smoke Test

1. **Verify Backend Health via CloudFront:**
   ```bash
   curl -i "https://${CF_DOMAIN}/actuator/health"
   ```
   *Expected Output:* HTTP 200 `{"status":"UP"}`

2. **Verify Ping Endpoint:**
   ```bash
   curl -i "https://${CF_DOMAIN}/api/v1/ping"
   ```
   *Expected Output:* HTTP 200 `{"status":"ok","service":"corebank"}`

3. **Verify Frontend SPA Delivery:**
   ```bash
   curl -i "https://${CF_DOMAIN}/"
   ```
   *Expected Output:* HTTP 200 with HTML containing `<app-root></app-root>`

4. **Verify Deep Link SPA Fallback:**
   ```bash
   curl -i "https://${CF_DOMAIN}/app/payments"
   ```
   *Expected Output:* HTTP 200 serving `/index.html` (SPA router takes over on client)

5. **Verify Direct EC2 Ingress Block (Security Invariant):**
   Attempt to access the EC2 backend directly from your machine:
   ```bash
   curl --connect-timeout 5 "http://${EC2_PUBLIC_DNS}:8080/actuator/health"
   ```
   *Expected Output:* Connection times out (dropped by security group, confirming only CloudFront can reach port 8080).

---

## 4. Cost Optimization: Stopping Between Sessions

To minimize AWS expenditure during development breaks or weekends (reducing costs by up to 70%):

### 4.1 Stop EC2 and RDS
```bash
# Stop EC2 compute
aws ec2 stop-instances --instance-ids "$EC2_INSTANCE_ID"

# Stop RDS compute (RDS stops for up to 7 days)
aws rds stop-db-instance --db-instance-identifier "corebank-db"

echo "Instances stopped. Compute charges paused; storage charges remain."
```

### 4.2 Resume EC2 and RDS
```bash
# Start RDS first
aws rds start-db-instance --db-instance-identifier "corebank-db"
aws rds wait db-instance-available --db-instance-identifier "corebank-db"

# Start EC2
aws ec2 start-instances --instance-ids "$EC2_INSTANCE_ID"
aws ec2 wait instance-running --instance-ids "$EC2_INSTANCE_ID"

# If public IP/DNS changed, update CloudFront origin configuration
```

---

## 5. Rollback Procedures

If a deployment fails:
1. **Frontend Rollback:** Re-upload previous build artifact to S3 and execute invalidation:
   ```bash
   aws s3 sync dist/corebank-frontend-previous/ s3://"$BUCKET_NAME"/ --delete
   aws cloudfront create-invalidation --distribution-id "$DISTRIBUTION_ID" --paths "/*"
   ```
2. **Backend Rollback:** Restore previous JAR on EC2:
   ```bash
   ssh -i corebank-key.pem ec2-user@"$EC2_PUBLIC_DNS" "sudo cp /opt/corebank/corebank.jar.bak /opt/corebank/corebank.jar && sudo systemctl restart corebank"
   ```
3. **Database Rollback:** Point-in-Time Recovery (PITR) using automated 7-day backups:
   ```bash
   aws rds restore-db-instance-to-point-in-time \
     --source-db-instance-identifier corebank-db \
     --target-db-instance-identifier corebank-db-restored \
     --restore-time "2026-11-21T10:00:00Z"
   ```

---

## 6. Complete Teardown & Destruction Guide

To completely destroy all created resources and ensure $0.00 ongoing charges, run `infrastructure/aws/teardown.ps1` or execute the following:

```bash
# 1. Disable and delete CloudFront Distribution
# (Must disable first, wait for deployed status, then delete)
CF_ETAG=$(aws cloudfront get-distribution-config --id "$DISTRIBUTION_ID" --query 'ETag' --output text)
# Set Enabled=false in config, call update-distribution, then:
# aws cloudfront delete-distribution --id "$DISTRIBUTION_ID" --if-match "$CF_ETAG"

# 2. Empty and delete S3 bucket
aws s3 rm "s3://${BUCKET_NAME}" --recursive
aws s3api delete-bucket --bucket "$BUCKET_NAME"

# 3. Terminate EC2 instance
aws ec2 terminate-instances --instance-ids "$EC2_INSTANCE_ID"
aws ec2 wait instance-terminated --instance-ids "$EC2_INSTANCE_ID"

# 4. Delete RDS instance without final snapshot
aws rds delete-db-instance \
  --db-instance-identifier "corebank-db" \
  --skip-final-snapshot \
  --delete-automated-backups

# 5. Delete Secrets
aws secretsmanager delete-secret --secret-id "corebank/prod/db-credentials" --force-delete-without-recovery
aws secretsmanager delete-secret --secret-id "corebank/prod/app-secrets" --force-delete-without-recovery

# 6. Delete CloudWatch Alarms
aws cloudwatch delete-alarms --alarm-names "CoreBank-EC2-HighCPU" "CoreBank-CloudFront-5xxRate" "CoreBank-RDS-HighConnections"

# 7. Delete Security Groups & VPC Networking
aws ec2 delete-security-group --group-id "$RDS_SG_ID"
aws ec2 delete-security-group --group-id "$BACKEND_SG_ID"
aws ec2 detach-internet-gateway --internet-gateway-id "$IGW_ID" --vpc-id "$VPC_ID"
aws ec2 delete-internet-gateway --internet-gateway-id "$IGW_ID"
aws ec2 delete-subnet --subnet-id "$PUB_SUBNET_ID"
aws ec2 delete-subnet --subnet-id "$PRIV_SUBNET_1"
aws ec2 delete-subnet --subnet-id "$PRIV_SUBNET_2"
aws ec2 delete-route-table --route-table-id "$PUB_RT_ID"
aws ec2 delete-route-table --route-table-id "$PRIV_RT_ID"
aws ec2 delete-vpc --vpc-id "$VPC_ID"
```
