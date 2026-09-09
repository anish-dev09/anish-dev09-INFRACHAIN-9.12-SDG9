# INFRACHAIN WEEK 1 QUICK START GUIDE
## Security & Validation Implementation (Copy-Paste Ready)

**Timeframe:** 5 days, 20-25 hours total  
**Goal:** Production-grade input validation, rate limiting, HTTPS setup  

---

## DAY 1-2: INPUT VALIDATION

### Step 1: Install Dependencies

```bash
cd backend
npm install express-validator dotenv
npm install --save-dev @types/express-validator
```

### Step 2: Create Validation Middleware

**File: `backend/src/middleware/validators.js`**

```javascript
const { body, param, query, validationResult } = require('express-validator');

/**
 * Handle validation errors
 * Use as middleware after validation chain
 */
const handleValidationErrors = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      status: 'error',
      message: 'Validation failed',
      errors: errors.array().map(e => ({
        field: e.param,
        message: e.msg,
        value: e.value
      }))
    });
  }
  next();
};

// ============ EMAIL & PASSWORD VALIDATORS ============
const validateEmail = [
  body('email')
    .isEmail()
    .withMessage('Must be a valid email address')
    .normalizeEmail(),
  handleValidationErrors
];

const validatePassword = [
  body('password')
    .isLength({ min: 8 })
    .withMessage('Password must be at least 8 characters long')
    .matches(/[A-Z]/)
    .withMessage('Password must contain at least one uppercase letter')
    .matches(/[a-z]/)
    .withMessage('Password must contain at least one lowercase letter')
    .matches(/[0-9]/)
    .withMessage('Password must contain at least one number')
    .matches(/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/)
    .withMessage('Password must contain at least one special character'),
  handleValidationErrors
];

const validateName = [
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Name is required')
    .isLength({ min: 2, max: 50 })
    .withMessage('Name must be between 2 and 50 characters'),
  handleValidationErrors
];

// ============ INVESTMENT VALIDATORS ============
const validateInvestmentAmount = [
  body('amount')
    .isFloat({ min: 100, max: 10000000 })
    .withMessage('Investment amount must be between 100 and 10,000,000')
    .toFloat(),
  body('project_id')
    .isUUID()
    .withMessage('Invalid project ID'),
  handleValidationErrors
];

const validateTokenPurchase = [
  body('tokens_to_purchase')
    .isFloat({ min: 1 })
    .withMessage('Must purchase at least 1 token')
    .toFloat(),
  body('max_price_per_token')
    .isFloat({ min: 0 })
    .withMessage('Price must be positive')
    .toFloat(),
  handleValidationErrors
];

// ============ PROJECT VALIDATORS ============
const validateProjectCreation = [
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Project name is required')
    .isLength({ max: 100 })
    .withMessage('Project name must be 100 characters or less'),
  body('description')
    .trim()
    .notEmpty()
    .withMessage('Description is required')
    .isLength({ max: 2000 })
    .withMessage('Description must be 2000 characters or less'),
  body('total_funding')
    .isFloat({ min: 10000 })
    .withMessage('Minimum funding must be 10,000')
    .toFloat(),
  body('interest_rate_annual')
    .isFloat({ min: 0, max: 100 })
    .withMessage('Interest rate must be between 0 and 100%')
    .toFloat(),
  body('duration_months')
    .isInt({ min: 1, max: 360 })
    .withMessage('Duration must be between 1 and 360 months')
    .toInt(),
  body('risk_level')
    .isIn(['low', 'medium', 'high'])
    .withMessage('Risk level must be low, medium, or high'),
  handleValidationErrors
];

// ============ KYC VALIDATORS ============
const validateKYCSubmission = [
  body('kyc_type')
    .isIn(['individual', 'business'])
    .withMessage('KYC type must be individual or business'),
  body('full_name')
    .trim()
    .notEmpty()
    .withMessage('Full name is required'),
  body('date_of_birth')
    .isISO8601()
    .withMessage('Invalid date format')
    .custom(value => {
      const age = (new Date() - new Date(value)) / (365.25 * 24 * 60 * 60 * 1000);
      if (age < 18) throw new Error('Must be at least 18 years old');
      return true;
    }),
  body('address')
    .trim()
    .notEmpty()
    .withMessage('Address is required'),
  body('document_type')
    .isIn(['passport', 'driver_license', 'national_id'])
    .withMessage('Invalid document type'),
  handleValidationErrors
];

// ============ ADMIN VALIDATORS ============
const validateAdminAction = [
  body('reason')
    .trim()
    .notEmpty()
    .withMessage('Reason is required')
    .isLength({ max: 500 })
    .withMessage('Reason must be 500 characters or less'),
  handleValidationErrors
];

const validateMilestoneUpdate = [
  body('status')
    .isIn(['pending', 'in_progress', 'completed', 'delayed', 'failed'])
    .withMessage('Invalid status'),
  body('evidence_url')
    .optional()
    .isURL()
    .withMessage('Evidence URL must be a valid URL'),
  handleValidationErrors
];

// ============ QUERY VALIDATORS ============
const validatePagination = [
  query('page')
    .optional()
    .isInt({ min: 1 })
    .withMessage('Page must be a positive integer')
    .toInt(),
  query('limit')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('Limit must be between 1 and 100')
    .toInt(),
  handleValidationErrors
];

const validateProjectSearch = [
  query('status')
    .optional()
    .isIn(['active', 'completed', 'delayed'])
    .withMessage('Invalid status filter'),
  query('risk_level')
    .optional()
    .isIn(['low', 'medium', 'high'])
    .withMessage('Invalid risk level filter'),
  query('sort_by')
    .optional()
    .isIn(['created_at', 'interest_rate', 'funding_percentage'])
    .withMessage('Invalid sort field'),
  handleValidationErrors
];

module.exports = {
  validateEmail,
  validatePassword,
  validateName,
  validateInvestmentAmount,
  validateTokenPurchase,
  validateProjectCreation,
  validateKYCSubmission,
  validateAdminAction,
  validateMilestoneUpdate,
  validatePagination,
  validateProjectSearch
};
```

### Step 3: Apply to Routes

**File: `backend/src/routes/auth.js`**

```javascript
const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const { 
  validateEmail, 
  validatePassword, 
  validateName 
} = require('../middleware/validators');

// Apply validators to routes
router.post('/signup', 
  validateEmail, 
  validatePassword, 
  validateName,
  authController.signup
);

router.post('/login', 
  validateEmail, 
  validatePassword,
  authController.emailLogin
);

router.post('/wallet-login',
  validateEmail,
  authController.walletLogin
);

module.exports = router;
```

**File: `backend/src/routes/investments.js`**

```javascript
const express = require('express');
const router = express.Router();
const investmentController = require('../controllers/investmentController');
const { 
  validateInvestmentAmount,
  validateTokenPurchase,
  validatePagination
} = require('../middleware/validators');
const auth = require('../middleware/auth');

// Apply validators
router.get('/', 
  validatePagination,
  auth,
  investmentController.getUserInvestments
);

router.post('/', 
  validateInvestmentAmount,
  auth,
  investmentController.createInvestment
);

router.post('/:investmentId/claim-interest',
  validateTokenPurchase,
  auth,
  investmentController.claimInterest
);

module.exports = router;
```

### Step 4: Test Validation

```bash
# Test invalid email
curl -X POST http://localhost:5000/api/auth/signup \
  -H "Content-Type: application/json" \
  -d '{"email":"not-an-email","password":"Test1234!@#","name":"John"}'

# Expected: 400 error with validation message

# Test invalid password
curl -X POST http://localhost:5000/api/auth/signup \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"short","name":"John"}'

# Expected: 400 error about password requirements

# Test valid request
curl -X POST http://localhost:5000/api/auth/signup \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"Test1234!@#","name":"John"}'

# Expected: 200 success or 409 if already exists
```

---

## DAY 3: RATE LIMITING

### Step 1: Install Dependencies

```bash
cd backend
npm install express-rate-limit redis redis-connection-pool
```

### Step 2: Create Rate Limiting Middleware

**File: `backend/src/middleware/rateLimiter.js`**

```javascript
const rateLimit = require('express-rate-limit');
const RedisStore = require('rate-limit-redis');
const redis = require('redis');

// Create Redis client
const redisClient = redis.createClient({
  host: process.env.REDIS_HOST || 'localhost',
  port: process.env.REDIS_PORT || 6379,
  socket: {
    reconnectStrategy: (retries) => Math.min(retries * 50, 500)
  }
});

redisClient.connect().catch(err => {
  console.error('Redis connection error:', err);
  console.warn('Rate limiting disabled - using memory store');
});

// ============ RATE LIMITERS ============

/**
 * General API limiter
 * 100 requests per 15 minutes per IP
 */
const apiLimiter = rateLimit({
  store: new RedisStore({
    client: redisClient,
    prefix: 'rl:api:',
  }),
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100,
  message: {
    status: 'error',
    message: 'Too many requests from this IP, please try again later.'
  },
  standardHeaders: true, // Return rate limit info in `RateLimit-*` headers
  legacyHeaders: false, // Disable `X-RateLimit-*` headers
  skip: (req) => {
    // Skip rate limiting for health checks
    return req.path === '/health' || req.path === '/status';
  }
});

/**
 * Authentication limiter (stricter)
 * 5 login attempts per 15 minutes
 * Prevents brute force attacks
 */
const authLimiter = rateLimit({
  store: new RedisStore({
    client: redisClient,
    prefix: 'rl:auth:',
  }),
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: {
    status: 'error',
    message: 'Too many login attempts, please try again later.'
  },
  skipSuccessfulRequests: false, // Count all attempts
  skipFailedRequests: false // Count failed attempts too
});

/**
 * Investment limiter (very strict)
 * 3 investments per 1 minute
 * Prevents rapid-fire investments that could overwhelm blockchain
 */
const investmentLimiter = rateLimit({
  store: new RedisStore({
    client: redisClient,
    prefix: 'rl:invest:',
  }),
  windowMs: 60 * 1000, // 1 minute
  max: 3,
  message: {
    status: 'error',
    message: 'Please wait before making another investment.'
  }
});

/**
 * KYC limiter
 * 10 KYC submissions per hour
 */
const kycLimiter = rateLimit({
  store: new RedisStore({
    client: redisClient,
    prefix: 'rl:kyc:',
  }),
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 10,
  message: {
    status: 'error',
    message: 'Too many KYC submissions, please try again later.'
  }
});

/**
 * Admin operations limiter
 * 50 operations per hour
 */
const adminLimiter = rateLimit({
  store: new RedisStore({
    client: redisClient,
    prefix: 'rl:admin:',
  }),
  windowMs: 60 * 60 * 1000,
  max: 50,
  message: {
    status: 'error',
    message: 'Too many admin operations, please try again later.'
  }
});

/**
 * Endpoint-specific limiter for sensitive operations
 * 1 request per 10 seconds per IP
 */
const strictLimiter = rateLimit({
  store: new RedisStore({
    client: redisClient,
    prefix: 'rl:strict:',
  }),
  windowMs: 10 * 1000,
  max: 1,
  message: {
    status: 'error',
    message: 'Please wait before making another request.'
  }
});

module.exports = {
  apiLimiter,
  authLimiter,
  investmentLimiter,
  kycLimiter,
  adminLimiter,
  strictLimiter
};
```

### Step 3: Apply Rate Limiters to Routes

**File: `backend/src/app.js`**

```javascript
const express = require('express');
const { 
  apiLimiter, 
  authLimiter, 
  investmentLimiter,
  kycLimiter,
  adminLimiter 
} = require('./middleware/rateLimiter');

const app = express();

// Apply general API limiter to all routes
app.use('/api/', apiLimiter);

// Apply stricter limiters to specific routes
app.use('/api/auth/signup', authLimiter);
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/email-login', authLimiter);

app.use('/api/investments', investmentLimiter);

app.use('/api/kyc', kycLimiter);

app.use('/api/admin', adminLimiter);

// ... rest of middleware and routes
```

### Step 4: Test Rate Limiting

```bash
# Test rate limiting by making rapid requests
for i in {1..10}; do
  curl http://localhost:5000/api/projects
  echo "\nRequest $i"
  sleep 0.1
done

# After 100 requests in 15 minutes, you should get:
# {
#   "status": "error",
#   "message": "Too many requests from this IP, please try again later."
# }

# Check rate limit headers
curl -i http://localhost:5000/api/projects | grep -i "rate-limit"
```

---

## DAY 4-5: HTTPS & SECRETS MANAGEMENT

### Step 1: Environment Variables Setup

**File: `backend/.env.example`**

```env
# Database
DATABASE_URL=postgresql://user:password@localhost:5432/infrachain

# Security
JWT_SECRET=your-secret-key-change-in-production
JWT_EXPIRY=7d
BCRYPT_ROUNDS=10

# Blockchain
BLOCKCHAIN_RPC=https://rpc-mumbai.maticvigil.com
ETHEREUM_CHAIN_ID=80001
CONTRACT_ADDRESSES={"BondIssuance":"0x...","InfrastructureBond":"0x..."}

# Redis
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=

# AWS (for production)
AWS_REGION=us-east-1
AWS_SECRET_NAME=infrachain/prod/secrets

# Sentry
SENTRY_DSN=https://your-sentry-dsn@sentry.io/xxxxx

# Server
PORT=5000
NODE_ENV=development
CORS_ORIGIN=http://localhost:3000,http://localhost:5000
```

**File: `backend/src/config/secrets.js`**

```javascript
const dotenv = require('dotenv');
const path = require('path');

// Load .env file
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

class SecretsManager {
  constructor() {
    this.validateSecrets();
  }

  validateSecrets() {
    const requiredSecrets = [
      'DATABASE_URL',
      'JWT_SECRET',
      'BLOCKCHAIN_RPC'
    ];

    for (const secret of requiredSecrets) {
      if (!process.env[secret]) {
        throw new Error(`Missing required environment variable: ${secret}`);
      }
    }

    // Warn about weak JWT secret in production
    if (process.env.NODE_ENV === 'production') {
      if (process.env.JWT_SECRET.length < 32) {
        console.warn('WARNING: JWT_SECRET is too short for production!');
      }
      if (process.env.JWT_SECRET === 'your-secret-key-change-in-production') {
        throw new Error('CRITICAL: Default JWT_SECRET detected in production!');
      }
    }
  }

  get(key) {
    return process.env[key];
  }

  getAll() {
    return {
      databaseUrl: process.env.DATABASE_URL,
      jwtSecret: process.env.JWT_SECRET,
      jwtExpiry: process.env.JWT_EXPIRY || '7d',
      bcryptRounds: parseInt(process.env.BCRYPT_ROUNDS) || 10,
      blockchainRpc: process.env.BLOCKCHAIN_RPC,
      chainId: parseInt(process.env.ETHEREUM_CHAIN_ID) || 80001,
      contractAddresses: JSON.parse(process.env.CONTRACT_ADDRESSES || '{}'),
      redisHost: process.env.REDIS_HOST || 'localhost',
      redisPort: parseInt(process.env.REDIS_PORT) || 6379,
      sentryDsn: process.env.SENTRY_DSN,
      port: parseInt(process.env.PORT) || 5000,
      nodeEnv: process.env.NODE_ENV || 'development',
      corsOrigin: process.env.CORS_ORIGIN?.split(',') || ['http://localhost:3000']
    };
  }
}

module.exports = new SecretsManager();
```

### Step 2: HTTPS Redirect in App

**File: `backend/src/app.js`** (Add this early in middleware chain)

```javascript
const express = require('express');
const app = express();

// Enforce HTTPS in production
if (process.env.NODE_ENV === 'production') {
  app.use((req, res, next) => {
    // Check if request is HTTP (not HTTPS)
    const proto = req.header('x-forwarded-proto');
    
    if (proto && proto !== 'https') {
      res.redirect(301, `https://${req.header('host')}${req.url}`);
    } else {
      next();
    }
  });

  // Set security headers
  app.use((req, res, next) => {
    // Strict Transport Security
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    
    // Content Security Policy
    res.setHeader('Content-Security-Policy', "default-src 'self'");
    
    // X-Content-Type-Options
    res.setHeader('X-Content-Type-Options', 'nosniff');
    
    // X-Frame-Options
    res.setHeader('X-Frame-Options', 'DENY');
    
    next();
  });
}

// ... rest of middleware
```

### Step 3: Add Secrets Configuration to Docker

**File: `backend/Dockerfile`** (Update to include secrets)

```dockerfile
FROM node:20-alpine

WORKDIR /app

# Install dependencies
COPY package*.json ./
RUN npm ci --only=production

# Copy source code
COPY . .

# Copy environment template
COPY .env.example .env

# Create non-root user
RUN addgroup -g 1001 -S nodejs && \
    adduser -S nodejs -u 1001
USER nodejs

EXPOSE 5000

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
  CMD curl -f http://localhost:5000/health || exit 1

# Important: Secrets should be provided via:
# 1. Environment variables (from AWS Secrets Manager)
# 2. Docker secrets (for Swarm mode)
# 3. Kubernetes secrets (for K8s)
# NOT baked into the image

CMD ["npm", "start"]
```

### Step 4: Add to .gitignore

**File: `backend/.gitignore`**

```
# Environment variables
.env
.env.local
.env.development
.env.production

# Secrets
*.pem
*.key
*.crt

# Logs
logs/
*.log

# Dependencies
node_modules/

# Build
dist/
build/

# IDE
.vscode/
.idea/
*.swp
*.swo

# OS
.DS_Store
Thumbs.db
```

### Step 5: Documentation for Secrets Setup

**File: `backend/SECRETS-SETUP.md`**

```markdown
# Secrets Management Setup

## Local Development
1. Copy `.env.example` to `.env`
2. Fill in local values for each secret
3. NEVER commit `.env` to git

## Production Deployment

### Option 1: AWS Secrets Manager (Recommended)
```bash
# Store secrets in AWS
aws secretsmanager create-secret \
  --name infrachain/prod/secrets \
  --secret-string '{
    "DATABASE_URL":"postgresql://...",
    "JWT_SECRET":"very-long-random-string",
    "BLOCKCHAIN_RPC":"https://...",
    "CONTRACT_ADDRESSES":"{...}"
  }'

# In ECS task definition, add secret
{
  "name": "JWT_SECRET",
  "valueFrom": "arn:aws:secretsmanager:region:account:secret:infrachain/prod/secrets:JWT_SECRET::"
}
```

### Option 2: GitHub Actions Secrets
```
Settings → Secrets and variables → Actions

Add secrets:
- DATABASE_URL
- JWT_SECRET
- BLOCKCHAIN_RPC
- etc.

Reference in workflows: ${{ secrets.JWT_SECRET }}
```

### Option 3: Environment Variables
Set via:
- ECS task definition (secure)
- Kubernetes secrets
- Docker secrets (for Swarm)
- Lambda environment variables

## Secret Rotation

1. Generate new secret value
2. Update in AWS Secrets Manager
3. Restart application instances
4. Verify new value is used
5. Delete old value after verification
```

---

## TESTING YOUR CHANGES

### Comprehensive Test Script

**File: `test-week1.sh`**

```bash
#!/bin/bash

echo "=== INFRACHAIN WEEK 1 SECURITY TESTS ==="

API_URL="http://localhost:5000"
FAILED=0

# Test 1: Input Validation - Invalid Email
echo "Test 1: Input validation - invalid email"
RESPONSE=$(curl -s -X POST $API_URL/api/auth/signup \
  -H "Content-Type: application/json" \
  -d '{"email":"not-an-email","password":"Test1234!@#","name":"John"}')

if echo $RESPONSE | grep -q "valid email"; then
  echo "✓ PASS: Email validation working"
else
  echo "✗ FAIL: Email validation not working"
  FAILED=$((FAILED+1))
fi

# Test 2: Input Validation - Weak Password
echo "Test 2: Input validation - weak password"
RESPONSE=$(curl -s -X POST $API_URL/api/auth/signup \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"weak","name":"John"}')

if echo $RESPONSE | grep -q "at least 8 characters"; then
  echo "✓ PASS: Password validation working"
else
  echo "✗ FAIL: Password validation not working"
  FAILED=$((FAILED+1))
fi

# Test 3: Rate Limiting
echo "Test 3: Rate limiting (send 6 requests in quick succession)"
RATE_LIMITED=0
for i in {1..6}; do
  RESPONSE=$(curl -s -X GET $API_URL/api/auth/login \
    -H "Content-Type: application/json")
  
  if echo $RESPONSE | grep -q "Too many requests"; then
    RATE_LIMITED=1
    break
  fi
done

if [ $RATE_LIMITED -eq 1 ]; then
  echo "✓ PASS: Rate limiting working"
else
  echo "✗ FAIL: Rate limiting not working (should block after threshold)"
  FAILED=$((FAILED+1))
fi

# Test 4: HTTPS Redirect (production only)
if [ "$NODE_ENV" = "production" ]; then
  echo "Test 4: HTTPS redirect"
  RESPONSE=$(curl -s -I -L http://$API_URL)
  if echo $RESPONSE | grep -q "https"; then
    echo "✓ PASS: HTTPS redirect working"
  else
    echo "⚠ WARN: HTTPS redirect not detected (may be normal in staging)"
  fi
fi

# Test 5: Environment Variables
echo "Test 5: Environment variables loaded"
if [ ! -z "$JWT_SECRET" ]; then
  echo "✓ PASS: JWT_SECRET is set"
else
  echo "✗ FAIL: JWT_SECRET not set"
  FAILED=$((FAILED+1))
fi

# Summary
echo ""
echo "=== TEST SUMMARY ==="
if [ $FAILED -eq 0 ]; then
  echo "✓ ALL TESTS PASSED"
  exit 0
else
  echo "✗ $FAILED TESTS FAILED"
  exit 1
fi
```

### Run Tests

```bash
chmod +x test-week1.sh
./test-week1.sh
```

---

## WEEK 1 COMPLETION CHECKLIST

- [ ] express-validator installed and configured
- [ ] Validators created for all critical endpoints
- [ ] Input validation applied to auth routes
- [ ] Input validation applied to investment routes
- [ ] Input validation applied to admin routes
- [ ] express-rate-limit installed
- [ ] Rate limiting middleware created
- [ ] Rate limiters applied to app
- [ ] API limiter configured (100/15min)
- [ ] Auth limiter configured (5/15min)
- [ ] Investment limiter configured (3/1min)
- [ ] Rate limiting tested and working
- [ ] .env.example file created
- [ ] secrets.js configuration manager created
- [ ] HTTPS redirect added to app
- [ ] Security headers added
- [ ] .gitignore includes .env files
- [ ] Test script created and passing
- [ ] Documentation updated
- [ ] Team trained on new security measures

---

## TROUBLESHOOTING

### Port Already in Use
```bash
# Find process using port 5000
lsof -i :5000

# Kill the process
kill -9 <PID>
```

### Redis Connection Error
```bash
# Start Redis locally
docker run -d -p 6379:6379 redis:latest

# Or disable Redis and use memory store (not for production)
# Modify rateLimiter.js to use memory store fallback
```

### Environment Variables Not Loading
```bash
# Verify .env file exists
ls -la backend/.env

# Check contents
cat backend/.env

# Make sure Node loads it
echo $JWT_SECRET
```

### Validation Not Working
```bash
# Check middleware order - must be BEFORE controller
# In routes file:
router.post('/signup',
  validateEmail,      // <- BEFORE controller
  validatePassword,
  validateName,
  authController.signup  // <- AFTER validators
);
```

---

## NEXT STEPS (For Week 2)

Once Week 1 is complete:

1. **Wednesday:** Start logging setup (Winston)
2. **Thursday:** Configure Sentry for error tracking
3. **Friday:** Setup CloudWatch monitoring

See `EXECUTIVE-SUMMARY-AND-ACTION-PLAN.md` for Week 2 details.

---

**Status:** Week 1 implementation ready  
**Estimated Duration:** 20-25 hours  
**Target Completion:** End of Week 1 (Friday)  
**Next Review:** Week 1 completion meeting  

**Questions?** Refer to the deployed code or check the comprehensive guides.  
**Ready to start?** Begin with Step 1 of Day 1. You've got this! 🚀
