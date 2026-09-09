# INFRACHAIN DEPLOYMENT GUIDE
## Complete Step-by-Step Production Deployment Strategy

**Version:** 1.0  
**Recommended Stack:** AWS + Vercel  
**Target Launch:** 4-6 weeks  

---

## TABLE OF CONTENTS
1. [Quick Start Summary](#quick-start-summary)
2. [AWS Infrastructure Setup](#aws-infrastructure-setup)
3. [Docker Configuration](#docker-configuration)
4. [CI/CD Pipeline](#cicd-pipeline)
5. [Database Deployment](#database-deployment)
6. [Frontend Deployment](#frontend-deployment)
7. [Monitoring & Logging](#monitoring--logging)
8. [Security Hardening](#security-hardening)
9. [Deployment Checklist](#deployment-checklist)
10. [Troubleshooting Guide](#troubleshooting-guide)

---

## QUICK START SUMMARY

### Estimated Timeline
- **Week 1-2:** AWS account setup + Docker configuration
- **Week 2-3:** CI/CD pipeline implementation
- **Week 3-4:** Database migration to RDS
- **Week 4-5:** Staging deployment + testing
- **Week 5-6:** Production deployment + monitoring

### Estimated Costs
- **One-time setup:** $1,000-2,000 (AWS setup fee)
- **Monthly operational:** $350-550
- **First-year total:** ~$6,000-8,000 (infrastructure only)

### Prerequisites
- AWS account (free tier eligible)
- GitHub repository (already have it)
- Docker installed locally
- PostgreSQL client tools
- AWS CLI installed and configured

---

## AWS INFRASTRUCTURE SETUP

### Step 1: Create AWS Account & Setup

```bash
# 1. Sign up at https://aws.amazon.com/
# 2. Create IAM user for deployment
# 3. Configure AWS CLI

aws configure
# AWS Access Key ID: [YOUR_KEY]
# AWS Secret Access Key: [YOUR_SECRET]
# Default region: us-east-1
# Default output format: json
```

### Step 2: Create VPC & Networking

```bash
# Create VPC (Virtual Private Cloud)
aws ec2 create-vpc --cidr-block 10.0.0.0/16

# Note the VpcId: vpc-xxxxxxxx

# Create public subnet for ALB
aws ec2 create-subnet \
  --vpc-id vpc-xxxxxxxx \
  --cidr-block 10.0.1.0/24 \
  --availability-zone us-east-1a

# Create private subnet for RDS
aws ec2 create-subnet \
  --vpc-id vpc-xxxxxxxx \
  --cidr-block 10.0.2.0/24 \
  --availability-zone us-east-1b

# Create another private subnet for RDS (multi-AZ)
aws ec2 create-subnet \
  --vpc-id vpc-xxxxxxxx \
  --cidr-block 10.0.3.0/24 \
  --availability-zone us-east-1c

# Create Internet Gateway
aws ec2 create-internet-gateway

# Note the InternetGatewayId: igw-xxxxxxxx

# Attach to VPC
aws ec2 attach-internet-gateway \
  --internet-gateway-id igw-xxxxxxxx \
  --vpc-id vpc-xxxxxxxx
```

### Step 3: Create Security Groups

```bash
# Security group for ALB
aws ec2 create-security-group \
  --group-name infrachain-alb-sg \
  --description "Security group for ALB" \
  --vpc-id vpc-xxxxxxxx

# Allow HTTP/HTTPS to ALB
aws ec2 authorize-security-group-ingress \
  --group-id sg-xxxxxxxx \
  --protocol tcp \
  --port 80 \
  --cidr 0.0.0.0/0

aws ec2 authorize-security-group-ingress \
  --group-id sg-xxxxxxxx \
  --protocol tcp \
  --port 443 \
  --cidr 0.0.0.0/0

# Security group for ECS tasks
aws ec2 create-security-group \
  --group-name infrachain-ecs-sg \
  --description "Security group for ECS tasks" \
  --vpc-id vpc-xxxxxxxx

# Allow traffic from ALB to ECS
aws ec2 authorize-security-group-ingress \
  --group-id sg-xxxxxxxx-ecs \
  --protocol tcp \
  --port 5000 \
  --source-group sg-xxxxxxxx-alb

# Security group for RDS
aws ec2 create-security-group \
  --group-name infrachain-rds-sg \
  --description "Security group for RDS" \
  --vpc-id vpc-xxxxxxxx

# Allow PostgreSQL from ECS
aws ec2 authorize-security-group-ingress \
  --group-id sg-xxxxxxxx-rds \
  --protocol tcp \
  --port 5432 \
  --source-group sg-xxxxxxxx-ecs
```

### Step 4: Create RDS PostgreSQL Database

```bash
# Create DB subnet group
aws rds create-db-subnet-group \
  --db-subnet-group-name infrachain-db-subnet \
  --db-subnet-group-description "Subnet group for INFRACHAIN RDS" \
  --subnet-ids subnet-xxxxxxxx-1 subnet-xxxxxxxx-2 subnet-xxxxxxxx-3

# Create RDS instance
aws rds create-db-instance \
  --db-instance-identifier infrachain-postgres \
  --db-instance-class db.t3.medium \
  --engine postgres \
  --engine-version 15.3 \
  --master-username infrachain_admin \
  --master-user-password "YourSecurePassword123!@#" \
  --allocated-storage 100 \
  --storage-type gp3 \
  --db-subnet-group-name infrachain-db-subnet \
  --vpc-security-group-ids sg-xxxxxxxx-rds \
  --multi-az \
  --publicly-accessible false \
  --backup-retention-period 7 \
  --enable-cloudwatch-logs-exports postgresql \
  --enable-iam-database-authentication

# Wait for creation (5-10 minutes)
aws rds describe-db-instances \
  --db-instance-identifier infrachain-postgres \
  --query 'DBInstances[0].DBInstanceStatus'

# Once available, get endpoint
aws rds describe-db-instances \
  --db-instance-identifier infrachain-postgres \
  --query 'DBInstances[0].Endpoint.Address'
# Output: infrachain-postgres.xxxxxxxx.us-east-1.rds.amazonaws.com
```

### Step 5: Create ECR Repository

```bash
# Create ECR repository for backend
aws ecr create-repository \
  --repository-name infrachain-backend

# Get login token
aws ecr get-login-password --region us-east-1 | \
  docker login --username AWS --password-stdin xxxxxxxx.dkr.ecr.us-east-1.amazonaws.com

# Create ECR for frontend
aws ecr create-repository \
  --repository-name infrachain-frontend
```

---

## DOCKER CONFIGURATION

### Step 1: Create Backend Dockerfile

**File: `backend/Dockerfile`**

```dockerfile
# Build stage
FROM node:20-alpine AS builder

WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm ci --only=production

# Production stage
FROM node:20-alpine

WORKDIR /app

# Install curl for health checks
RUN apk add --no-cache curl

# Copy built dependencies
COPY --from=builder /app/node_modules ./node_modules

# Copy application code
COPY . .

# Create non-root user
RUN addgroup -g 1001 -S nodejs && \
    adduser -S nodejs -u 1001

# Switch to non-root user
USER nodejs

# Expose port
EXPOSE 5000

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
  CMD curl -f http://localhost:5000/health || exit 1

# Start application
CMD ["npm", "start"]
```

### Step 2: Create Frontend Dockerfile

**File: `frontend/Dockerfile`**

```dockerfile
# Build stage
FROM node:20-alpine AS builder

WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm ci

# Copy application code
COPY . .

# Build Next.js application
RUN npm run build

# Production stage
FROM node:20-alpine

WORKDIR /app

# Install curl for health checks
RUN apk add --no-cache curl

# Copy package files
COPY package*.json ./

# Install production dependencies only
RUN npm ci --only=production

# Copy built application
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/public ./public

# Create non-root user
RUN addgroup -g 1001 -S nodejs && \
    adduser -S nodejs -u 1001

# Switch to non-root user
USER nodejs

# Expose port
EXPOSE 3000

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
  CMD curl -f http://localhost:3000 || exit 1

# Start application
CMD ["npm", "start"]
```

### Step 3: Create Docker Compose for Local Development

**File: `docker-compose.yml`**

```yaml
version: '3.8'

services:
  # PostgreSQL Database
  postgres:
    image: postgres:15-alpine
    container_name: infrachain-postgres
    environment:
      POSTGRES_USER: infrachain_dev
      POSTGRES_PASSWORD: infrachain_dev_pass
      POSTGRES_DB: infrachain_dev
    ports:
      - "5432:5432"
    volumes:
      - postgres_data:/var/lib/postgresql/data
    networks:
      - infrachain-network
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U infrachain_dev"]
      interval: 10s
      timeout: 5s
      retries: 5

  # Backend API
  backend:
    build:
      context: ./backend
      dockerfile: Dockerfile
    container_name: infrachain-backend
    environment:
      NODE_ENV: development
      DATABASE_URL: postgresql://infrachain_dev:infrachain_dev_pass@postgres:5432/infrachain_dev
      PORT: 5000
      CORS_ORIGIN: http://localhost:3000
      JWT_SECRET: dev-secret-key-change-in-production
      BLOCKCHAIN_RPC: https://rpc-mumbai.maticvigil.com
      CONTRACT_ADDRESSES: '{"BondIssuance":"0x...","InfrastructureBond":"0x..."}'
    ports:
      - "5000:5000"
    depends_on:
      postgres:
        condition: service_healthy
    volumes:
      - ./backend:/app
      - /app/node_modules
    networks:
      - infrachain-network
    command: npm run dev

  # Frontend Application
  frontend:
    build:
      context: ./frontend
      dockerfile: Dockerfile
    container_name: infrachain-frontend
    environment:
      NODE_ENV: development
      NEXT_PUBLIC_API_URL: http://localhost:5000
      NEXT_PUBLIC_NETWORK: mumbai
    ports:
      - "3000:3000"
    depends_on:
      - backend
    volumes:
      - ./frontend:/app
      - /app/node_modules
    networks:
      - infrachain-network

volumes:
  postgres_data:

networks:
  infrachain-network:
    driver: bridge
```

### Step 4: Build and Push to ECR

```bash
# Set AWS account ID
AWS_ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
AWS_REGION=us-east-1
ACCOUNT_ID=$AWS_ACCOUNT_ID

# Build backend image
cd backend
docker build -t infrachain-backend:latest .

# Tag and push to ECR
docker tag infrachain-backend:latest $ACCOUNT_ID.dkr.ecr.$AWS_REGION.amazonaws.com/infrachain-backend:latest
docker push $ACCOUNT_ID.dkr.ecr.$AWS_REGION.amazonaws.com/infrachain-backend:latest

# Build frontend image
cd ../frontend
docker build -t infrachain-frontend:latest .

# Tag and push to ECR
docker tag infrachain-frontend:latest $ACCOUNT_ID.dkr.ecr.$AWS_REGION.amazonaws.com/infrachain-frontend:latest
docker push $ACCOUNT_ID.dkr.ecr.$AWS_REGION.amazonaws.com/infrachain-frontend:latest

# Verify
aws ecr list-images --repository-name infrachain-backend
aws ecr list-images --repository-name infrachain-frontend
```

---

## CI/CD PIPELINE

### GitHub Actions Workflow

**File: `.github/workflows/deploy.yml`**

```yaml
name: Deploy to Production

on:
  push:
    branches: [ main ]
  pull_request:
    branches: [ main ]

env:
  AWS_REGION: us-east-1
  AWS_ACCOUNT_ID: ${{ secrets.AWS_ACCOUNT_ID }}

jobs:
  # Job 1: Test
  test:
    runs-on: ubuntu-latest
    
    services:
      postgres:
        image: postgres:15-alpine
        env:
          POSTGRES_USER: test_user
          POSTGRES_PASSWORD: test_pass
          POSTGRES_DB: test_db
        options: >-
          --health-cmd pg_isready
          --health-interval 10s
          --health-timeout 5s
          --health-retries 5
        ports:
          - 5432:5432
    
    steps:
    - uses: actions/checkout@v3
    
    - name: Setup Node.js
      uses: actions/setup-node@v3
      with:
        node-version: '20'
        cache: 'npm'
    
    - name: Install dependencies (Backend)
      run: |
        cd backend
        npm ci
    
    - name: Run backend tests
      env:
        DATABASE_URL: postgresql://test_user:test_pass@localhost:5432/test_db
      run: |
        cd backend
        npm run test
    
    - name: Install dependencies (Frontend)
      run: |
        cd frontend
        npm ci
    
    - name: Run frontend lint
      run: |
        cd frontend
        npm run lint
    
    - name: Build frontend
      run: |
        cd frontend
        npm run build

  # Job 2: Build Docker Images
  build:
    needs: test
    runs-on: ubuntu-latest
    if: github.event_name == 'push' && github.ref == 'refs/heads/main'
    
    steps:
    - uses: actions/checkout@v3
    
    - name: Configure AWS credentials
      uses: aws-actions/configure-aws-credentials@v2
      with:
        aws-access-key-id: ${{ secrets.AWS_ACCESS_KEY_ID }}
        aws-secret-access-key: ${{ secrets.AWS_SECRET_ACCESS_KEY }}
        aws-region: ${{ env.AWS_REGION }}
    
    - name: Login to Amazon ECR
      id: login-ecr
      uses: aws-actions/amazon-ecr-login@v1
    
    - name: Build, tag, and push backend image
      env:
        ECR_REGISTRY: ${{ steps.login-ecr.outputs.registry }}
        ECR_REPOSITORY: infrachain-backend
        IMAGE_TAG: ${{ github.sha }}
      run: |
        cd backend
        docker build -t $ECR_REGISTRY/$ECR_REPOSITORY:$IMAGE_TAG .
        docker push $ECR_REGISTRY/$ECR_REPOSITORY:$IMAGE_TAG
        echo "BACKEND_IMAGE=$ECR_REGISTRY/$ECR_REPOSITORY:$IMAGE_TAG" >> $GITHUB_OUTPUT
    
    - name: Build, tag, and push frontend image
      env:
        ECR_REGISTRY: ${{ steps.login-ecr.outputs.registry }}
        ECR_REPOSITORY: infrachain-frontend
        IMAGE_TAG: ${{ github.sha }}
      run: |
        cd frontend
        docker build -t $ECR_REGISTRY/$ECR_REPOSITORY:$IMAGE_TAG .
        docker push $ECR_REGISTRY/$ECR_REPOSITORY:$IMAGE_TAG
        echo "FRONTEND_IMAGE=$ECR_REGISTRY/$ECR_REPOSITORY:$IMAGE_TAG" >> $GITHUB_OUTPUT

  # Job 3: Deploy to ECS
  deploy:
    needs: build
    runs-on: ubuntu-latest
    if: github.event_name == 'push' && github.ref == 'refs/heads/main'
    
    steps:
    - uses: actions/checkout@v3
    
    - name: Configure AWS credentials
      uses: aws-actions/configure-aws-credentials@v2
      with:
        aws-access-key-id: ${{ secrets.AWS_ACCESS_KEY_ID }}
        aws-secret-access-key: ${{ secrets.AWS_SECRET_ACCESS_KEY }}
        aws-region: ${{ env.AWS_REGION }}
    
    - name: Update backend ECS service
      run: |
        aws ecs update-service \
          --cluster infrachain-prod \
          --service infrachain-backend \
          --force-new-deployment \
          --region ${{ env.AWS_REGION }}
    
    - name: Update frontend ECS service
      run: |
        aws ecs update-service \
          --cluster infrachain-prod \
          --service infrachain-frontend \
          --force-new-deployment \
          --region ${{ env.AWS_REGION }}
    
    - name: Wait for backend deployment
      run: |
        aws ecs wait services-stable \
          --cluster infrachain-prod \
          --services infrachain-backend \
          --region ${{ env.AWS_REGION }}
    
    - name: Run smoke tests
      run: |
        for i in {1..30}; do
          if curl -f http://infrachain-api.example.com/health; then
            echo "Health check passed"
            exit 0
          fi
          echo "Attempt $i/30 failed, retrying..."
          sleep 10
        done
        exit 1
    
    - name: Notify Slack
      if: always()
      uses: 8398a7/action-slack@v3
      with:
        status: ${{ job.status }}
        text: 'Deployment ${{ job.status }}'
        webhook_url: ${{ secrets.SLACK_WEBHOOK }}

  # Job 4: Run health checks
  health-check:
    needs: deploy
    runs-on: ubuntu-latest
    
    steps:
    - name: Check API health
      run: |
        curl -f https://infrachain-api.example.com/health
    
    - name: Check frontend
      run: |
        curl -f https://infrachain.example.com
```

### Setup GitHub Secrets

```bash
# In GitHub Settings → Secrets → Actions, add:

AWS_ACCOUNT_ID=123456789012
AWS_ACCESS_KEY_ID=AKIAIOSFODNN7EXAMPLE
AWS_SECRET_ACCESS_KEY=wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY
SLACK_WEBHOOK=https://hooks.slack.com/services/YOUR/WEBHOOK/URL
```

---

## DATABASE DEPLOYMENT

### Step 1: Create Database Schema in RDS

```bash
# Connect to RDS from your local machine
psql -h infrachain-postgres.xxxxxxxx.us-east-1.rds.amazonaws.com \
     -U infrachain_admin \
     -d postgres

# Create application database
CREATE DATABASE infrachain_prod;

# Create application user
CREATE USER infrachain_app WITH ENCRYPTED PASSWORD 'SecurePassword123!@#';

# Grant privileges
GRANT ALL PRIVILEGES ON DATABASE infrachain_prod TO infrachain_app;

# Connect to the new database
\c infrachain_prod

# Grant schema privileges
GRANT ALL ON SCHEMA public TO infrachain_app;

# Grant table privileges
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO infrachain_app;
```

### Step 2: Run Sequelize Migrations

```bash
# Set environment variable
export DATABASE_URL="postgresql://infrachain_app:SecurePassword123!@#@infrachain-postgres.xxxxxxxx.us-east-1.rds.amazonaws.com/infrachain_prod"

# Navigate to backend
cd backend

# Run migrations
npx sequelize-cli db:migrate

# Run seeders (demo data)
npx sequelize-cli db:seed:all
```

### Step 3: Setup Automated Backups

```bash
# Enable automated backups (already done via AWS CLI earlier)
# Verify backup configuration
aws rds describe-db-instances \
  --db-instance-identifier infrachain-postgres \
  --query 'DBInstances[0].[BackupRetentionPeriod,PreferredBackupWindow,PreferredMaintenanceWindow]'

# Create snapshot for manual backup
aws rds create-db-snapshot \
  --db-instance-identifier infrachain-postgres \
  --db-snapshot-identifier infrachain-backup-$(date +%Y%m%d)

# List backups
aws rds describe-db-snapshots \
  --db-instance-identifier infrachain-postgres
```

### Step 4: Enable Connection Pooling

**File: `backend/config/database.js`**

```javascript
const { Sequelize } = require('sequelize');
const { Pool } = require('pg');

// Create connection pool
const pool = new Pool({
  max: 20, // Maximum connections
  min: 5, // Minimum connections
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
});

const sequelize = new Sequelize(process.env.DATABASE_URL, {
  dialect: 'postgres',
  pool: {
    max: 20,
    min: 5,
    acquire: 30000,
    idle: 10000,
    connectionTimeoutMillis: 2000,
  },
  logging: process.env.NODE_ENV === 'development' ? console.log : false,
  define: {
    timestamps: true,
    underscored: true,
  },
  retry: {
    max: 3,
    backoffBase: 1000,
  }
});

module.exports = { sequelize, pool };
```

---

## FRONTEND DEPLOYMENT

### Option 1: Vercel (Recommended for MVP)

```bash
# 1. Sign up at https://vercel.com
# 2. Connect GitHub repository
# 3. Select frontend directory

# Or deploy via CLI:
npm install -g vercel

cd frontend

# Link to project
vercel link

# Deploy
vercel --prod

# Environment variables
vercel env add NEXT_PUBLIC_API_URL
# Enter: https://infrachain-api.example.com

vercel env add NEXT_PUBLIC_NETWORK
# Enter: polygon

# Check deployment
vercel ls
```

### Option 2: AWS S3 + CloudFront

```bash
# Build frontend
cd frontend
npm run build

# Create S3 bucket
aws s3 mb s3://infrachain-frontend-prod

# Upload built files
aws s3 sync .next/static s3://infrachain-frontend-prod/.next/static \
  --cache-control max-age=31536000

aws s3 sync public s3://infrachain-frontend-prod/public

# Upload index.html with no-cache
aws s3 cp .next/server/pages/_document.html s3://infrachain-frontend-prod/index.html \
  --cache-control no-cache

# Create CloudFront distribution (via AWS console or CLI)
```

---

## MONITORING & LOGGING

### Step 1: Install Logging Libraries

```bash
cd backend
npm install winston winston-daily-rotate-file

npm install --save-dev @sentry/node
```

### Step 2: Configure Winston Logger

**File: `backend/utils/logger.js`**

```javascript
const winston = require('winston');
const DailyRotateFile = require('winston-daily-rotate-file');

const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json()
  ),
  defaultMeta: { service: 'infrachain-api' },
  transports: [
    // Console output
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.printf(({ timestamp, level, message }) => {
          return `${timestamp} [${level}]: ${message}`;
        })
      )
    }),
    // Daily rotating error log
    new DailyRotateFile({
      filename: 'logs/error-%DATE%.log',
      datePattern: 'YYYY-MM-DD',
      maxSize: '20m',
      maxDays: '30d',
      level: 'error'
    }),
    // Daily rotating combined log
    new DailyRotateFile({
      filename: 'logs/combined-%DATE%.log',
      datePattern: 'YYYY-MM-DD',
      maxSize: '20m',
      maxDays: '30d'
    })
  ]
});

module.exports = logger;
```

### Step 3: Setup Sentry for Error Tracking

```bash
cd backend
npm install @sentry/node
```

**File: `backend/src/app.js`** (at top)

```javascript
const Sentry = require("@sentry/node");

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.NODE_ENV,
  tracesSampleRate: 1.0,
});

// Early in request handler
app.use(Sentry.Handlers.requestHandler());

// Error handler
app.use(Sentry.Handlers.errorHandler());
```

### Step 4: CloudWatch Integration

```bash
# Install AWS SDK
npm install aws-sdk

# The Winston logger will automatically send logs to CloudWatch
# if you configure IAM permissions for ECS task role
```

**File: `backend/utils/cloudwatch-transport.js`**

```javascript
const winston = require('winston');
const WinstonCloudWatch = require('winston-cloudwatch');

const cloudwatchTransport = new WinstonCloudWatch({
  logGroupName: '/infrachain/backend',
  logStreamName: 'backend-prod',
  awsRegion: 'us-east-1',
  messageFormatter: ({ level, message, meta }) => {
    return `[${level}] ${message} ${JSON.stringify(meta)}`;
  }
});

module.exports = cloudwatchTransport;
```

---

## SECURITY HARDENING

### Step 1: Add Input Validation

**File: `backend/middleware/validation.js`**

```javascript
const { body, validationResult, param, query } = require('express-validator');

const validateInput = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }
  next();
};

// Email validation
const validateEmail = () => body('email').isEmail().normalizeEmail();

// Password validation
const validatePassword = () => 
  body('password')
    .isLength({ min: 8 })
    .withMessage('Password must be at least 8 characters')
    .matches(/[A-Z]/)
    .withMessage('Password must contain uppercase letter')
    .matches(/[0-9]/)
    .withMessage('Password must contain number')
    .matches(/[!@#$%^&*]/)
    .withMessage('Password must contain special character');

// Amount validation
const validateAmount = () =>
  body('amount')
    .isFloat({ min: 100, max: 10000000 })
    .withMessage('Amount must be between 100 and 10,000,000');

module.exports = {
  validateInput,
  validateEmail,
  validatePassword,
  validateAmount
};
```

### Step 2: Add Rate Limiting

**File: `backend/middleware/rateLimiter.js`**

```javascript
const rateLimit = require('express-rate-limit');
const RedisStore = require('rate-limit-redis');
const redis = require('redis');

const redisClient = redis.createClient({
  host: process.env.REDIS_HOST || 'localhost',
  port: process.env.REDIS_PORT || 6379
});

// General API limiter
const apiLimiter = rateLimit({
  store: new RedisStore({
    client: redisClient,
    prefix: 'rl:api:'
  }),
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // 100 requests per windowMs
  message: 'Too many requests, please try again later'
});

// Auth limiter (stricter)
const authLimiter = rateLimit({
  store: new RedisStore({
    client: redisClient,
    prefix: 'rl:auth:'
  }),
  windowMs: 15 * 60 * 1000,
  max: 5, // 5 login attempts per 15 minutes
  message: 'Too many login attempts, please try again later'
});

// Investment limiter
const investmentLimiter = rateLimit({
  store: new RedisStore({
    client: redisClient,
    prefix: 'rl:invest:'
  }),
  windowMs: 60 * 1000, // 1 minute
  max: 3, // 3 investments per minute
  message: 'Please wait before making another investment'
});

module.exports = { apiLimiter, authLimiter, investmentLimiter };
```

**File: `backend/src/app.js`**

```javascript
const { apiLimiter, authLimiter, investmentLimiter } = require('./middleware/rateLimiter');

// Apply general API limiter
app.use('/api/', apiLimiter);

// Apply auth limiter to login endpoints
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/email-login', authLimiter);

// Apply investment limiter
app.use('/api/investments', investmentLimiter);
```

### Step 3: Enable HTTPS/TLS

```bash
# Using AWS Certificate Manager (free)
aws acm request-certificate \
  --domain-name infrachain.example.com \
  --subject-alternative-names api.infrachain.example.com \
  --validation-method DNS

# Point ALB to certificate
aws elbv2 modify-listener \
  --listener-arn arn:aws:elasticloadbalancing:... \
  --protocol HTTPS \
  --certificates CertificateArn=arn:aws:acm:...

# Enforce HTTPS (redirect HTTP to HTTPS)
# In backend app.js
app.use((req, res, next) => {
  if (process.env.NODE_ENV === 'production' && req.header('x-forwarded-proto') !== 'https') {
    res.redirect(301, `https://${req.header('host')}${req.url}`);
  } else {
    next();
  }
});
```

---

## DEPLOYMENT CHECKLIST

### Pre-Deployment
- [ ] All tests passing (70%+ coverage)
- [ ] Code review completed
- [ ] Security scan clean (Snyk, OWASP ZAP)
- [ ] Performance testing completed
- [ ] Database backups tested
- [ ] Staging deployment successful
- [ ] Monitoring configured
- [ ] Logging verified
- [ ] DNS records updated
- [ ] SSL certificates installed

### Deployment Day
- [ ] Team meeting at 09:00 AM
- [ ] Create pre-deployment database backup
- [ ] Monitor error rate (should be <0.1%)
- [ ] Monitor API latency (should be <500ms p95)
- [ ] Monitor CPU/Memory usage
- [ ] Check all critical user flows work
- [ ] Smoke test all API endpoints
- [ ] Verify authentication works (both methods)
- [ ] Test investment flow end-to-end
- [ ] Check portfolio dashboard
- [ ] Verify notifications
- [ ] Check admin panel
- [ ] Monitor Sentry for errors

### Post-Deployment
- [ ] Monitor for 24 hours continuously
- [ ] Set up on-call rotation
- [ ] Document any issues encountered
- [ ] Prepare incident response procedures
- [ ] Schedule post-mortem meeting
- [ ] Update runbooks
- [ ] Notify stakeholders of successful launch
- [ ] Begin phased user rollout

---

## TROUBLESHOOTING GUIDE

### Common Issues & Solutions

#### **Issue: Database Connection Timeout**
```bash
# Check RDS status
aws rds describe-db-instances \
  --db-instance-identifier infrachain-postgres \
  --query 'DBInstances[0].DBInstanceStatus'

# Check security group
aws ec2 describe-security-groups \
  --group-ids sg-xxxxxxxx

# Test connection from local
psql -h infrachain-postgres.xxxxxxxx.us-east-1.rds.amazonaws.com \
     -U infrachain_app \
     -d infrachain_prod

# Check ECS task logs
aws logs tail /ecs/infrachain-backend --follow
```

#### **Issue: High API Latency**
```bash
# Check database query performance
SELECT query, mean_exec_time, calls 
FROM pg_stat_statements 
ORDER BY mean_exec_time DESC 
LIMIT 10;

# Check connection pool status
SELECT datname, usename, count(*) 
FROM pg_stat_activity 
GROUP BY datname, usename;

# Check ECS CPU/Memory
aws cloudwatch get-metric-statistics \
  --namespace AWS/ECS \
  --metric-name CPUUtilization \
  --dimensions Name=ServiceName,Value=infrachain-backend \
  --start-time $(date -u -d '1 hour ago' +%Y-%m-%dT%H:%M:%S) \
  --end-time $(date -u +%Y-%m-%dT%H:%M:%S) \
  --period 300 \
  --statistics Average
```

#### **Issue: Smart Contract Deployment Failed**
```bash
# Check contract addresses in environment
echo $CONTRACT_ADDRESSES

# Verify contract at block explorer
# https://mumbai.polygonscan.com/

# Re-deploy if necessary
cd contracts
npx hardhat run scripts/deploy.js --network mumbai
```

#### **Issue: Frontend Not Loading Assets**
```bash
# Check CloudFront cache
aws cloudfront get-invalidation \
  --distribution-id E1234EXAMPLE \
  --id IDEXAMPLE

# Clear cache
aws cloudfront create-invalidation \
  --distribution-id E1234EXAMPLE \
  --paths "/*"
```

---

## ADDITIONAL RESOURCES

- [AWS ECS Documentation](https://docs.aws.amazon.com/ecs/)
- [Vercel Deployment Guide](https://vercel.com/docs)
- [PostgreSQL RDS Guide](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/CHAP_PostgreSQL.html)
- [Docker Best Practices](https://docs.docker.com/develop/dev-best-practices/)
- [GitHub Actions Documentation](https://docs.github.com/en/actions)

---

**Document Version:** 1.0  
**Last Updated:** January 30, 2026  
**Next Review:** After first production deployment  
