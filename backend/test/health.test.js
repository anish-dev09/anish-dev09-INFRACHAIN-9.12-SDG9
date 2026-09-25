const request = require('supertest');
const app = require('../src/app');
const config = require('../src/config');
const blockchainService = require('../src/services/blockchainService');

// Mock dependencies
jest.mock('../src/config', () => ({
  ...jest.requireActual('../src/config'),
  testConnection: jest.fn(),
}));

jest.mock('../src/services/blockchainService', () => ({
  provider: {
    getBlockNumber: jest.fn(),
  },
  listenToEvents: jest.fn(),
}));

describe('Health Check Endpoint (/health)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('1. should return HEALTHY (200) when all dependencies are healthy', async () => {
    config.testConnection.mockResolvedValue(true);
    blockchainService.provider.getBlockNumber.mockResolvedValue(123456);

    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('HEALTHY');
    expect(res.body.database).toBe('connected');
    expect(res.body.blockchain).toBe('connected');
  });

  it('2. should return UNHEALTHY (503) when database is unavailable', async () => {
    config.testConnection.mockRejectedValue(new Error('Connection refused'));
    blockchainService.provider.getBlockNumber.mockResolvedValue(123456);

    const res = await request(app).get('/health');

    expect(res.status).toBe(503);
    expect(res.body.status).toBe('UNHEALTHY');
    expect(res.body.database).toBe('disconnected');
    expect(res.body.blockchain).toBe('connected');
    expect(res.body.message).toContain('Database unavailable');
  });

  it('3. should return DEGRADED (200) when blockchain is unavailable but DB is up', async () => {
    config.testConnection.mockResolvedValue(true);
    blockchainService.provider.getBlockNumber.mockRejectedValue(new Error('RPC Timeout'));

    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('DEGRADED');
    expect(res.body.database).toBe('connected');
    expect(res.body.blockchain).toBe('disconnected');
    expect(res.body.message).toContain('degraded mode');
  });

  it('4. should return UNHEALTHY (503) when both dependencies fail', async () => {
    config.testConnection.mockRejectedValue(new Error('DB Down'));
    blockchainService.provider.getBlockNumber.mockRejectedValue(new Error('RPC Down'));

    const res = await request(app).get('/health');

    expect(res.status).toBe(503);
    expect(res.body.status).toBe('UNHEALTHY');
    expect(res.body.database).toBe('disconnected');
    expect(res.body.blockchain).toBe('disconnected');
  });

  it('5. should handle blockchain provider not configured (degraded)', async () => {
    config.testConnection.mockResolvedValue(true);
    
    // Temporarily remove provider
    const originalProvider = blockchainService.provider;
    blockchainService.provider = null;

    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('DEGRADED');
    expect(res.body.database).toBe('connected');
    expect(res.body.blockchain).toBe('not_configured');

    // Restore
    blockchainService.provider = originalProvider;
  });
});
