# DATABASE STRATEGY & OPTIMIZATION GUIDE
## PostgreSQL Architecture for INFRACHAIN Platform

**Version:** 1.0  
**Database:** PostgreSQL 15+  
**ORM:** Sequelize  

---

## TABLE OF CONTENTS
1. [Current State Assessment](#current-state-assessment)
2. [Schema Optimization](#schema-optimization)
3. [Index Strategy](#index-strategy)
4. [Connection Management](#connection-management)
5. [Query Optimization](#query-optimization)
6. [Backup & Recovery](#backup--recovery)
7. [Monitoring & Performance](#monitoring--performance)
8. [Scaling Strategy](#scaling-strategy)

---

## CURRENT STATE ASSESSMENT

### Existing Schema (7 Tables)

```
users
├── id (UUID, PK)
├── email (UNIQUE)
├── wallet_address (UNIQUE, nullable)
├── password (hashed)
├── name (VARCHAR)
├── kyc_status (ENUM)
├── kyc_documents (JSONB)
├── role (ENUM)
├── total_invested (BIGINT)
├── total_tokens (BIGINT)
├── created_at
└── updated_at

projects
├── id (UUID, PK)
├── name
├── description
├── location
├── category
├── total_funding
├── current_funds_raised
├── funds_released
├── interest_rate_annual
├── duration_months
├── risk_level (ENUM)
├── status (ENUM)
├── contract_address
├── created_at
└── updated_at

investments
├── id (UUID, PK)
├── user_id (FK → users)
├── project_id (FK → projects)
├── tokens_purchased
├── amount_invested
├── token_price
├── tx_hash
├── status (ENUM)
├── invested_at
├── updated_at

milestones
├── id (UUID, PK)
├── project_id (FK → projects)
├── name
├── description
├── target_date
├── fund_release_amount
├── status (ENUM)
├── evidence_url
├── completed_date
├── created_at
└── updated_at

interests
├── id (UUID, PK)
├── investment_id (FK → investments)
├── user_id (FK → users)
├── accrued_amount
├── paid_amount
├── interest_rate
├── accrual_start_date
├── last_claim_date
├── created_at
└── updated_at

transactions
├── id (UUID, PK)
├── user_id (FK → users)
├── type (ENUM)
├── amount
├── tx_hash
├── status (ENUM)
├── timestamp

notifications
├── id (UUID, PK)
├── user_id (FK → users)
├── type (ENUM)
├── message
├── read (BOOLEAN)
├── created_at
```

### Current State Scores

| Aspect | Score | Issues |
|--------|-------|--------|
| Schema Normalization | 9/10 | ✅ Well-normalized |
| Data Types | 8/10 | ⚠️ Some columns could be optimized |
| Relationships | 9/10 | ✅ Proper foreign keys |
| Extensibility | 7/10 | ⚠️ JSONB could be normalized |
| Query Friendliness | 6/10 | ❌ Missing computed columns |
| Index Strategy | 4/10 | ❌ Critical missing |
| Performance | 5/10 | ⚠️ No optimization applied |

---

## SCHEMA OPTIMIZATION

### Recommended Schema Improvements

#### 1. **Add Computed/Denormalized Columns**

Current problem: N+1 queries for portfolio calculations

```sql
-- Add to users table
ALTER TABLE users ADD COLUMN total_interest_claimed DECIMAL(19,4) DEFAULT 0;
ALTER TABLE users ADD COLUMN net_worth DECIMAL(19,4) DEFAULT 0;
ALTER TABLE users ADD COLUMN monthly_interest_earned DECIMAL(19,4) DEFAULT 0;

-- Add to projects table
ALTER TABLE projects ADD COLUMN investor_count INTEGER DEFAULT 0;
ALTER TABLE projects ADD COLUMN funding_percentage DECIMAL(5,2) DEFAULT 0;
ALTER TABLE projects ADD COLUMN completion_percentage DECIMAL(5,2) DEFAULT 0;

-- Trigger to update user stats
CREATE OR REPLACE FUNCTION update_user_stats()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE users 
  SET total_interest_claimed = (
    SELECT COALESCE(SUM(paid_amount), 0) FROM interests WHERE user_id = NEW.user_id
  ),
  total_invested = (
    SELECT COALESCE(SUM(amount_invested), 0) FROM investments WHERE user_id = NEW.user_id
  ),
  total_tokens = (
    SELECT COALESCE(SUM(tokens_purchased), 0) FROM investments WHERE user_id = NEW.user_id
  )
  WHERE id = NEW.user_id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER tr_update_user_stats
AFTER INSERT OR UPDATE ON interests
FOR EACH ROW
EXECUTE FUNCTION update_user_stats();
```

#### 2. **Add Project Statistics Table (Materialized View)**

Current problem: Complex aggregations in queries

```sql
-- Create materialized view for project stats
CREATE MATERIALIZED VIEW project_stats_view AS
SELECT 
  p.id,
  p.name,
  COUNT(DISTINCT i.user_id) as investor_count,
  SUM(i.amount_invested) as total_invested,
  ROUND((SUM(i.amount_invested)::NUMERIC / p.total_funding * 100), 2) as funding_percentage,
  COUNT(DISTINCT CASE WHEN m.status = 'completed' THEN 1 END) as completed_milestones,
  COUNT(m.id) as total_milestones,
  ROUND((COUNT(DISTINCT CASE WHEN m.status = 'completed' THEN 1 END)::NUMERIC / 
          NULLIF(COUNT(m.id), 0) * 100), 2) as completion_percentage,
  MAX(i.invested_at) as last_investment_date
FROM projects p
LEFT JOIN investments i ON p.id = i.project_id AND i.status = 'confirmed'
LEFT JOIN milestones m ON p.id = m.project_id
GROUP BY p.id, p.name, p.total_funding;

-- Create index for refresh performance
CREATE INDEX idx_project_stats_view ON projects(id);

-- Refresh strategy: Every hour
-- Via cron job or scheduled event
```

#### 3. **Add Audit Log Table**

```sql
CREATE TABLE audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  action VARCHAR(50) NOT NULL,
  entity_type VARCHAR(50) NOT NULL,
  entity_id UUID NOT NULL,
  old_values JSONB,
  new_values JSONB,
  ip_address INET,
  timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_audit_logs_user ON audit_logs(user_id);
CREATE INDEX idx_audit_logs_entity ON audit_logs(entity_type, entity_id);
CREATE INDEX idx_audit_logs_timestamp ON audit_logs(timestamp DESC);

-- Trigger to log changes
CREATE OR REPLACE FUNCTION audit_trigger()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO audit_logs (user_id, action, entity_type, entity_id, old_values, new_values)
  VALUES (
    CURRENT_USER_ID,
    TG_OP,
    TG_TABLE_NAME,
    NEW.id,
    to_jsonb(OLD),
    to_jsonb(NEW)
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
```

#### 4. **Add User Session Table**

```sql
CREATE TABLE user_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  token_hash VARCHAR(255) UNIQUE NOT NULL,
  ip_address INET,
  user_agent TEXT,
  last_activity TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  expires_at TIMESTAMP NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_user_sessions_user ON user_sessions(user_id);
CREATE INDEX idx_user_sessions_expires ON user_sessions(expires_at);

-- Remove expired sessions regularly
DELETE FROM user_sessions WHERE expires_at < CURRENT_TIMESTAMP;
```

#### 5. **Add Market Data Table**

```sql
CREATE TABLE market_data (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id),
  token_price DECIMAL(19,8) NOT NULL,
  market_cap DECIMAL(19,4),
  volume_24h DECIMAL(19,4),
  price_change_percent DECIMAL(7,4),
  recorded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_market_data_project ON market_data(project_id);
CREATE INDEX idx_market_data_timestamp ON market_data(recorded_at DESC);

-- Archiving: Move old data (>1 year) to archive
-- Archives market data every month
```

### Recommended Data Types Changes

```sql
-- Current → Recommended

-- users.kyc_documents: TEXT → JSONB (better for queries)
-- Already good

-- investments.amount_invested: Should be DECIMAL(19,2)
ALTER TABLE investments 
ALTER COLUMN amount_invested SET DATA TYPE DECIMAL(19,2);

-- interests.accrued_amount: Should be DECIMAL(19,4)
ALTER TABLE interests 
ALTER COLUMN accrued_amount SET DATA TYPE DECIMAL(19,4);

-- projects.total_funding: Should be DECIMAL(19,2)
ALTER TABLE projects 
ALTER COLUMN total_funding SET DATA TYPE DECIMAL(19,2);
```

---

## INDEX STRATEGY

### Critical Indexes (Performance Impact: HIGH)

```sql
-- User lookup indexes
CREATE UNIQUE INDEX idx_users_email ON users(email) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX idx_users_wallet ON users(wallet_address) WHERE wallet_address IS NOT NULL;
CREATE INDEX idx_users_kyc_status ON users(kyc_status);
CREATE INDEX idx_users_role ON users(role);

-- Project indexes
CREATE INDEX idx_projects_status ON projects(status);
CREATE INDEX idx_projects_created_at ON projects(created_at DESC);
CREATE INDEX idx_projects_contract_address ON projects(contract_address);

-- Investment indexes (most queried)
CREATE INDEX idx_investments_user_id ON investments(user_id);
CREATE INDEX idx_investments_project_id ON investments(project_id);
CREATE INDEX idx_investments_user_project ON investments(user_id, project_id);
CREATE INDEX idx_investments_status ON investments(status);
CREATE INDEX idx_investments_invested_at ON investments(invested_at DESC);
CREATE INDEX idx_investments_tx_hash ON investments(tx_hash);
CREATE UNIQUE INDEX idx_investments_unique ON investments(user_id, project_id, invested_at);

-- Milestone indexes
CREATE INDEX idx_milestones_project_id ON milestones(project_id);
CREATE INDEX idx_milestones_status ON milestones(status);
CREATE INDEX idx_milestones_target_date ON milestones(target_date);
CREATE INDEX idx_milestones_completed ON milestones(completed_date DESC);

-- Interest indexes
CREATE INDEX idx_interests_user_id ON interests(user_id);
CREATE INDEX idx_interests_investment_id ON interests(investment_id);
CREATE INDEX idx_interests_created_at ON interests(created_at DESC);
CREATE INDEX idx_interests_claim_status ON interests(last_claim_date IS NULL);

-- Transaction indexes
CREATE INDEX idx_transactions_user_id ON transactions(user_id);
CREATE INDEX idx_transactions_type ON transactions(type);
CREATE INDEX idx_transactions_timestamp ON transactions(timestamp DESC);
CREATE INDEX idx_transactions_status ON transactions(status);

-- Notification indexes
CREATE INDEX idx_notifications_user_read ON notifications(user_id, read);
CREATE INDEX idx_notifications_created_at ON notifications(created_at DESC);

-- Audit log indexes
CREATE INDEX idx_audit_logs_user_timestamp ON audit_logs(user_id, timestamp DESC);
CREATE INDEX idx_audit_logs_entity ON audit_logs(entity_type, entity_id);
```

### Optional Indexes (for specific queries)

```sql
-- For portfolio analysis
CREATE INDEX idx_investments_partial_active ON investments(user_id) 
WHERE status = 'confirmed' AND project_id IN (
  SELECT id FROM projects WHERE status = 'active'
);

-- For admin queries
CREATE INDEX idx_users_created_at ON users(created_at DESC);

-- For dashboard stats
CREATE INDEX idx_investments_date_range ON investments(invested_at DESC)
WHERE status = 'confirmed';

-- For search functionality
CREATE INDEX idx_projects_name_trgm ON projects USING GIN (name gin_trgm_ops);
CREATE INDEX idx_projects_description_trgm ON projects USING GIN (description gin_trgm_ops);
```

### Index Maintenance

```sql
-- Check index usage
SELECT 
  schemaname,
  tablename,
  indexname,
  idx_scan,
  idx_tup_read,
  idx_tup_fetch
FROM pg_stat_user_indexes
ORDER BY idx_scan DESC;

-- Find unused indexes (consuming resources)
SELECT 
  schemaname,
  tablename,
  indexname,
  idx_scan
FROM pg_stat_user_indexes
WHERE idx_scan = 0
ORDER BY pg_relation_size(indexrelid) DESC;

-- REINDEX (maintenance)
REINDEX INDEX idx_investments_user_id;

-- VACUUM (cleanup)
VACUUM ANALYZE;
```

---

## CONNECTION MANAGEMENT

### Connection Pool Configuration

**File: `backend/config/database.js`**

```javascript
const { Sequelize } = require('sequelize');

const sequelize = new Sequelize(process.env.DATABASE_URL, {
  dialect: 'postgres',
  
  // Connection pool settings (CRITICAL for production)
  pool: {
    max: 20,        // Maximum connections
    min: 5,         // Minimum connections (idle)
    acquire: 30000, // Time in ms to acquire connection before error
    idle: 10000,    // Time in ms before idle connection is released
    evict: 30000,   // Time in ms between eviction checks
    validate: true, // Validate connection before use
  },
  
  // Connection retry logic
  retry: {
    max: 3,
    backoffBase: 1000,
    backoffExponent: 1.1,
  },
  
  // SSL for production
  dialectOptions: {
    ssl: process.env.NODE_ENV === 'production' ? {
      rejectUnauthorized: false,
      require: true,
    } : false,
  },
  
  // Logging
  logging: process.env.NODE_ENV === 'development' ? console.log : false,
  
  // Timestamps
  define: {
    timestamps: true,
    underscored: true,
    paranoid: false, // Don't use soft deletes unless needed
  },
  
  // Query timeouts
  query: {
    timeout: 30000 // 30 second timeout
  }
});

module.exports = { sequelize };
```

### Connection Pool Monitoring

```javascript
// Middleware to monitor connection pool
const monitorPool = (req, res, next) => {
  const pool = sequelize.connectionManager.pool;
  
  console.log({
    activeConnections: pool.activeConnections,
    idleConnections: pool.idleConnections,
    totalConnections: pool.size,
    waitingRequests: pool.waitingConnections
  });
  
  if (pool.activeConnections > pool.max * 0.8) {
    logger.warn('Database connection pool nearing capacity', {
      active: pool.activeConnections,
      max: pool.max
    });
  }
  
  next();
};

app.use(monitorPool);
```

### Connection Pool Best Practices

```javascript
// 1. Use connection pooling in middleware
app.use((req, res, next) => {
  // Attach connection timeout
  res.setTimeout(25000); // Less than acquire timeout
  next();
});

// 2. Release connections promptly
app.get('/api/example', async (req, res) => {
  let connection;
  try {
    connection = await sequelize.connectionManager.getConnection();
    const result = await connection.query('SELECT * FROM table LIMIT 1');
    res.json(result);
  } finally {
    if (connection) {
      await sequelize.connectionManager.releaseConnection(connection);
    }
  }
});

// 3. Use async/await for cleaner code
// Connections are automatically returned to pool
```

---

## QUERY OPTIMIZATION

### Common Query Patterns (Optimized)

#### **Pattern 1: Get User's Portfolio**

```javascript
// BEFORE (N+1 queries) ❌
const investments = await Investment.findAll({ 
  where: { user_id: userId } 
});
const enriched = await Promise.all(
  investments.map(i => Project.findByPk(i.project_id))
);

// AFTER (Single query) ✅
const investments = await Investment.findAll({
  where: { user_id: userId },
  include: [{
    model: Project,
    attributes: ['id', 'name', 'interest_rate', 'status', 'risk_level'],
  }, {
    model: Interest,
    attributes: ['accrued_amount', 'paid_amount']
  }],
  order: [['invested_at', 'DESC']],
  limit: 20,
});
```

#### **Pattern 2: Get Project Stats**

```javascript
// BEFORE (Multiple queries) ❌
const project = await Project.findByPk(projectId);
const investments = await Investment.findAll({ 
  where: { project_id: projectId } 
});
const investorCount = investments.length;
const totalInvested = investments.reduce((sum, i) => sum + i.amount_invested, 0);

// AFTER (Materialized view) ✅
const stats = await sequelize.query(`
  SELECT * FROM project_stats_view WHERE id = ?
`, {
  replacements: [projectId],
  type: sequelize.QueryTypes.SELECT
});
```

#### **Pattern 3: Get Interest Owed to User**

```javascript
// BEFORE (Complex calculation) ❌
const investments = await Investment.findAll({ where: { user_id } });
let totalInterest = 0;
for (const inv of investments) {
  const project = await Project.findByPk(inv.project_id);
  const days = Math.floor((Date.now() - inv.invested_at) / (1000 * 60 * 60 * 24));
  totalInterest += (inv.tokens_purchased * project.interest_rate / 365) * days;
}

// AFTER (Single aggregation query) ✅
const interest = await Interest.findAll({
  attributes: [
    [sequelize.fn('SUM', sequelize.col('accrued_amount')), 'total']
  ],
  where: { user_id, last_claim_date: null },
  raw: true
});

return interest[0].total || 0;
```

#### **Pattern 4: Get Active Projects Pagination**

```javascript
// BEFORE (No pagination) ❌
const projects = await Project.findAll({
  where: { status: 'active' }
});

// AFTER (Paginated with caching) ✅
const page = parseInt(req.query.page) || 1;
const limit = 20;
const offset = (page - 1) * limit;

const { count, rows } = await Project.findAndCountAll({
  where: { status: 'active' },
  attributes: {
    include: [
      [sequelize.fn('COUNT', sequelize.col('investments.id')), 'investor_count'],
      [sequelize.fn('SUM', sequelize.col('investments.amount_invested')), 'total_invested']
    ]
  },
  include: [{
    model: Investment,
    attributes: [],
    required: false
  }],
  group: ['Project.id'],
  subQuery: false,
  offset,
  limit,
  order: [['created_at', 'DESC']]
});

return {
  data: rows,
  pagination: {
    page,
    limit,
    total: count,
    pages: Math.ceil(count / limit)
  }
};
```

### Query Analysis & Optimization

```sql
-- Enable query logging
SET log_min_duration_statement = 1000; -- Log queries > 1s

-- Analyze query plan
EXPLAIN ANALYZE
SELECT u.id, u.email, COUNT(i.id) as investment_count
FROM users u
LEFT JOIN investments i ON u.id = i.user_id
WHERE u.role = 'investor'
GROUP BY u.id, u.email;

-- Find slow queries
SELECT query, mean_exec_time, calls, max_exec_time
FROM pg_stat_statements
ORDER BY mean_exec_time DESC
LIMIT 10;

-- Check table sizes
SELECT 
  schemaname,
  tablename,
  pg_size_pretty(pg_total_relation_size(schemaname||'.'||tablename)) AS size
FROM pg_tables
WHERE schemaname NOT IN ('pg_catalog', 'information_schema')
ORDER BY pg_total_relation_size(schemaname||'.'||tablename) DESC;
```

---

## BACKUP & RECOVERY

### Automated Backup Strategy

```bash
# Daily backup script (backup.sh)
#!/bin/bash

DB_NAME="infrachain_prod"
DB_USER="infrachain_app"
DB_HOST="infrachain-postgres.xxxxxxxx.rds.amazonaws.com"
BACKUP_DIR="/backups"
DATE=$(date +%Y%m%d_%H%M%S)

# Create backup
pg_dump -h $DB_HOST -U $DB_USER -F c -f $BACKUP_DIR/backup_$DATE.dump $DB_NAME

# Compress
gzip $BACKUP_DIR/backup_$DATE.dump

# Upload to S3
aws s3 cp $BACKUP_DIR/backup_$DATE.dump.gz \
  s3://infrachain-backups/daily/backup_$DATE.dump.gz

# Keep local copies for last 7 days
find $BACKUP_DIR -name "backup_*.dump.gz" -mtime +7 -delete

# Keep S3 copies for 30 days
aws s3 rm s3://infrachain-backups/daily/ --recursive \
  --exclude "*" --include "backup_*.dump.gz" \
  --older-than 30
```

### Point-in-Time Recovery

```sql
-- AWS RDS has automatic backups
-- To restore to specific point in time:

-- 1. Via AWS CLI
aws rds restore-db-instance-to-point-in-time \
  --source-db-instance-identifier infrachain-postgres \
  --db-instance-identifier infrachain-postgres-restore \
  --restore-time 2024-01-30T15:30:00Z

-- 2. Or create manual snapshot
aws rds create-db-snapshot \
  --db-instance-identifier infrachain-postgres \
  --db-snapshot-identifier infrachain-backup-2024-01-30

-- 3. Restore from snapshot
aws rds restore-db-instance-from-db-snapshot \
  --db-instance-identifier infrachain-postgres-restored \
  --db-snapshot-identifier infrachain-backup-2024-01-30
```

### Recovery Procedures

```bash
# Test backup restoration monthly
# 1. Restore to test database
# 2. Run integrity checks
# 3. Verify data completeness
# 4. Test application connection

# Integrity check script
psql -h localhost -U postgres -d infrachain_test << EOF
-- Check row counts
SELECT 'users' as table_name, COUNT(*) FROM users
UNION ALL
SELECT 'projects', COUNT(*) FROM projects
UNION ALL
SELECT 'investments', COUNT(*) FROM investments
UNION ALL
SELECT 'milestones', COUNT(*) FROM milestones
UNION ALL
SELECT 'interests', COUNT(*) FROM interests
UNION ALL
SELECT 'transactions', COUNT(*) FROM transactions
UNION ALL
SELECT 'notifications', COUNT(*) FROM notifications;

-- Check data integrity
SELECT COUNT(*) FROM investments WHERE user_id NOT IN (SELECT id FROM users);
SELECT COUNT(*) FROM investments WHERE project_id NOT IN (SELECT id FROM projects);
SELECT COUNT(*) FROM milestones WHERE project_id NOT IN (SELECT id FROM projects);
EOF
```

---

## MONITORING & PERFORMANCE

### PostgreSQL Monitoring Queries

```sql
-- 1. Active Connections
SELECT 
  datname,
  usename,
  application_name,
  client_addr,
  state,
  query_start,
  query
FROM pg_stat_activity
WHERE query NOT LIKE '%pg_stat_activity%'
ORDER BY query_start DESC;

-- 2. Cache Hit Ratio
SELECT
  sum(heap_blks_read) as heap_read,
  sum(heap_blks_hit) as heap_hit,
  sum(heap_blks_hit) / (sum(heap_blks_hit) + sum(heap_blks_read)) as ratio
FROM pg_statio_user_tables;
-- Ratio should be >99%

-- 3. Slow Queries
SELECT 
  query,
  mean_exec_time,
  total_time,
  calls,
  max_exec_time
FROM pg_stat_statements
WHERE query NOT LIKE '%pg_stat%'
ORDER BY mean_exec_time DESC
LIMIT 10;

-- 4. Index Usage
SELECT 
  schemaname,
  tablename,
  indexname,
  idx_scan,
  idx_tup_read,
  idx_tup_fetch,
  pg_size_pretty(pg_relation_size(indexrelid)) as size
FROM pg_stat_user_indexes
ORDER BY idx_scan DESC;

-- 5. Disk Space
SELECT 
  datname,
  pg_size_pretty(pg_database_size(datname)) as size
FROM pg_database
ORDER BY pg_database_size(datname) DESC;

-- 6. Table Sizes
SELECT
  schemaname,
  tablename,
  pg_size_pretty(pg_total_relation_size(schemaname||'.'||tablename)) as total_size,
  pg_size_pretty(pg_relation_size(schemaname||'.'||tablename)) as table_size,
  pg_size_pretty(pg_indexes_size(schemaname||'.'||tablename)) as indexes_size
FROM pg_tables
WHERE schemaname NOT IN ('pg_catalog', 'information_schema')
ORDER BY pg_total_relation_size(schemaname||'.'||tablename) DESC;
```

### CloudWatch Monitoring Setup

```javascript
// File: backend/middleware/dbMetrics.js

const cloudwatch = new AWS.CloudWatch();

setInterval(async () => {
  try {
    const result = await sequelize.query(`
      SELECT 
        COUNT(*) as total_connections,
        SUM(CASE WHEN state = 'active' THEN 1 ELSE 0 END) as active
      FROM pg_stat_activity
    `, { raw: true });
    
    const metrics = result[0];
    
    // Put metrics to CloudWatch
    await cloudwatch.putMetricData({
      Namespace: 'INFRACHAIN/Database',
      MetricData: [
        {
          MetricName: 'ActiveConnections',
          Value: metrics.active,
          Unit: 'Count',
          Timestamp: new Date()
        },
        {
          MetricName: 'TotalConnections',
          Value: metrics.total_connections,
          Unit: 'Count',
          Timestamp: new Date()
        }
      ]
    }).promise();
  } catch (error) {
    console.error('Metrics collection error:', error);
  }
}, 60000); // Every minute
```

---

## SCALING STRATEGY

### Phase 1: Single Instance (Current)
- Single RDS instance (db.t3.medium)
- Connection pooling
- Proper indexing
- **Capacity:** Up to 100K users

### Phase 2: Read Replicas (100K-500K users)
```bash
# Create read replica
aws rds create-db-instance-read-replica \
  --db-instance-identifier infrachain-postgres-read-1 \
  --source-db-instance-identifier infrachain-postgres \
  --db-instance-class db.t3.medium

# Route read-only queries to replica
# Keep writes to primary
```

### Phase 3: Sharding (500K+ users)
```sql
-- Shard by user_id % number_of_shards
-- Distribute investments table across 4 shards

-- Shard 1: user_id % 4 = 0
-- Shard 2: user_id % 4 = 1
-- Shard 3: user_id % 4 = 2
-- Shard 4: user_id % 4 = 3

-- In application:
function getShardId(userId) {
  return BigInt(userId.substring(0, 8), 16) % 4n;
}

function getConnectionForUser(userId) {
  const shardId = getShardId(userId);
  return connections[shardId];
}
```

---

**Document Version:** 1.0  
**Last Updated:** January 30, 2026  
