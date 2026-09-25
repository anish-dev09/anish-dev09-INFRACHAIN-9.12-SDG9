require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');

const { sequelize, testConnection } = require('./config');
const blockchainService = require('./services/blockchainService');

// Debug guards to surface silent exits and unhandled errors
process.on('exit', (code) => console.log(`[process.exit] code=${code}`));
process.on('uncaughtException', (err) => {
  console.error('[uncaughtException]', err);
  process.exit(1);
});
process.on('unhandledRejection', (reason) => {
  console.error('[unhandledRejection]', reason);
  process.exit(1);
});

// Import routes
const authRoutes = require('./routes/auth');
const projectRoutes = require('./routes/projects');
const investmentRoutes = require('./routes/investments');
const milestoneRoutes = require('./routes/milestones');
const blockchainRoutes = require('./routes/blockchain');
const kycRoutes = require('./routes/kyc');
const adminRoutes = require('./routes/admin');

const app = express();

// Middleware
app.use(helmet());
app.use(cors({
  origin: process.env.CORS_ORIGIN || 'http://localhost:3000',
  credentials: true
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(morgan('dev'));

// Health check
app.get('/health', async (req, res) => {
  let dbStatus = 'disconnected';
  try {
    const isDbConnected = await testConnection();
    dbStatus = isDbConnected ? 'connected' : 'disconnected';
  } catch (err) {
    dbStatus = 'disconnected';
  }

  let blockchainStatus = 'disconnected';
  try {
    if (blockchainService.provider) {
      // Set a short timeout for the RPC check so it doesn't hang the health endpoint
      const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('RPC timeout')), 3000));
      await Promise.race([blockchainService.provider.getBlockNumber(), timeoutPromise]);
      blockchainStatus = 'connected';
    } else {
      blockchainStatus = 'not_configured';
    }
  } catch (err) {
    blockchainStatus = 'disconnected';
  }

  let overallStatus = 'UNHEALTHY';
  let httpCode = 503;
  let message = 'INFRACHAIN API is unavailable';

  if (dbStatus === 'connected' && blockchainStatus === 'connected') {
    overallStatus = 'HEALTHY';
    httpCode = 200;
    message = 'INFRACHAIN API is running normally';
  } else if (dbStatus === 'connected' && blockchainStatus !== 'connected') {
    overallStatus = 'DEGRADED';
    httpCode = 200;
    message = 'INFRACHAIN API is running in degraded mode (Blockchain RPC unavailable)';
  } else {
    // If DB is disconnected, the API is functionally unhealthy
    overallStatus = 'UNHEALTHY';
    httpCode = 503;
    message = 'INFRACHAIN API is unhealthy (Database unavailable)';
  }

  res.status(httpCode).json({
    status: overallStatus,
    message: message,
    timestamp: new Date().toISOString(),
    database: dbStatus,
    blockchain: blockchainStatus
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api/investments', investmentRoutes);
app.use('/api/milestones', milestoneRoutes);
app.use('/api/blockchain', blockchainRoutes);
app.use('/api/kyc', kycRoutes);
app.use('/api/admin', adminRoutes);

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

// Error handler
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(err.status || 500).json({
    error: err.message || 'Internal server error'
  });
});

const PORT = process.env.PORT || 5000;

// Initialize and start server  
const startServer = async () => {
  try {
    // Test database connection
    const dbConnected = await testConnection();

    // Sync database models (development only, when database is connected)
    if (process.env.NODE_ENV === 'development' && dbConnected) {
      await sequelize.sync({ alter: false });
      console.log('✅ Database models synchronized');
    } else if (!dbConnected) {
      console.warn('⚠️  Skipping database sync: Database is disconnected');
    }

    // Start blockchain event listeners
    try {
      blockchainService.listenToEvents();
      console.log('✅ Blockchain event listeners started');
    } catch (blockchainError) {
      console.warn('⚠️  Blockchain connection issue:', blockchainError.message);
    }

    // Start server - wrap in Promise to await completion
    await new Promise((resolve, reject) => {
      const server = app.listen(PORT, '0.0.0.0', () => {
        console.log('');
        console.log('🚀 ========================================');
        console.log(`   INFRACHAIN Backend Server Running`);
        console.log('========================================');
        console.log(`📡 Port: ${PORT}`);
        console.log(`🌍 Environment: ${process.env.NODE_ENV || 'development'}`);
        console.log(`🗄️  Database: ${dbConnected ? 'Connected' : 'Disconnected'}`);
        console.log(`⛓️  Blockchain: ${process.env.BLOCKCHAIN_RPC_URL || 'Not configured'}`);
        console.log('========================================');
        console.log('');
        resolve(server);
      });

      server.on('close', () => console.log('[server] close event fired'));
      server.on('error', (err) => {
        console.error('[server] error event:', err);
        reject(err);
      });
    });
  } catch (error) {
    console.error('❌ Failed to start server:', error);
    process.exit(1);
  }
};

if (require.main === module) {
  startServer().catch(err => {
    console.error('Startup error:', err);
    process.exit(1);
  });
}

module.exports = app;
