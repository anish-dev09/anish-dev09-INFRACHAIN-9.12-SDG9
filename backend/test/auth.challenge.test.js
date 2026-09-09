const request = require('supertest');
const { ethers } = require('ethers');
const jwt = require('jsonwebtoken');
const app = require('../src/app');
const { User } = require('../src/models');
const challengeService = require('../src/services/challengeService');

describe('Cryptographic Challenge-Response Wallet Authentication', () => {
  let testWallet;
  let attackerWallet;
  const JWT_SECRET = process.env.JWT_SECRET || 'infrachain-default-jwt-secret';

  beforeAll(() => {
    // Generate deterministic test wallets
    testWallet = ethers.Wallet.createRandom();
    attackerWallet = ethers.Wallet.createRandom();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    challengeService.challenges.clear();
  });

  describe('1. Challenge Generation (/api/auth/nonce)', () => {
    it('should generate a unique, time-limited challenge for a valid wallet address', async () => {
      const res = await request(app)
        .get(`/api/auth/nonce?walletAddress=${testWallet.address}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.nonce).toBeDefined();
      expect(res.body.nonce.length).toBe(64); // 32-byte hex
      expect(res.body.message).toContain('Welcome to INFRACHAIN!');
      expect(res.body.message).toContain(testWallet.address.toLowerCase());
      expect(res.body.message).toContain(res.body.nonce);
      expect(res.body.expiresAt).toBeDefined();
      expect(new Date(res.body.expiresAt).getTime()).toBeGreaterThan(Date.now());
    });

    it('should reject challenge request when walletAddress parameter is missing', async () => {
      const res = await request(app)
        .get('/api/auth/nonce')
        .expect(400);

      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('walletAddress parameter is required');
    });

    it('should reject challenge request when walletAddress is malformed', async () => {
      const res = await request(app)
        .get('/api/auth/nonce?walletAddress=0xinvalid-address')
        .expect(400);

      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('Invalid Ethereum wallet address format');
    });
  });

  describe('2. Valid Authentication Flow (/api/auth/login)', () => {
    it('should authenticate a valid wallet signature and return a signed JWT', async () => {
      // 1. Mock existing user in database
      const mockUser = {
        id: 'user-uuid-123',
        walletAddress: testWallet.address.toLowerCase(),
        email: 'investor@example.com',
        name: 'Legit Investor',
        role: 'investor',
        kycStatus: 'verified',
        totalInvested: 5000,
        totalTokens: 500,
        isActive: true,
        createdAt: new Date().toISOString()
      };
      jest.spyOn(User, 'findOne').mockResolvedValue(mockUser);

      // 2. Request challenge
      const nonceRes = await request(app)
        .get(`/api/auth/nonce?walletAddress=${testWallet.address}`)
        .expect(200);

      const challengeMessage = nonceRes.body.message;

      // 3. Cryptographically sign the message with the wallet's private key
      const signature = await testWallet.signMessage(challengeMessage);

      // 4. Submit signature for authentication
      const loginRes = await request(app)
        .post('/api/auth/login')
        .send({
          walletAddress: testWallet.address,
          signature,
          message: challengeMessage
        })
        .expect(200);

      expect(loginRes.body.success).toBe(true);
      expect(loginRes.body.token).toBeDefined();
      expect(loginRes.body.user.walletAddress).toBe(testWallet.address.toLowerCase());

      // 5. Verify the issued JWT structure and claims
      const decoded = jwt.verify(loginRes.body.token, JWT_SECRET);
      expect(decoded.id).toBe(mockUser.id);
      expect(decoded.walletAddress).toBe(mockUser.walletAddress);
      expect(decoded.role).toBe('investor');
    });
  });

  describe('3. Arbitrary Wallet Impersonation Prevention', () => {
    it('should REJECT authentication when attacker attempts to claim victim address using attacker signature', async () => {
      const victimAddress = testWallet.address;

      // Attacker requests nonce for victim's address
      const nonceRes = await request(app)
        .get(`/api/auth/nonce?walletAddress=${victimAddress}`)
        .expect(200);

      const challengeMessage = nonceRes.body.message;

      // Attacker signs victim's challenge with ATTACKER'S private key
      const attackerSignature = await attackerWallet.signMessage(challengeMessage);

      // Attacker tries to login as victim
      const res = await request(app)
        .post('/api/auth/login')
        .send({
          walletAddress: victimAddress,
          signature: attackerSignature,
          message: challengeMessage
        })
        .expect(401);

      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('recovered signer does not match claimed wallet address');
    });
  });

  describe('4. Invalid Signature Handling', () => {
    it('should REJECT authentication when signature is cryptographically invalid for the message', async () => {
      const nonceRes = await request(app)
        .get(`/api/auth/nonce?walletAddress=${testWallet.address}`)
        .expect(200);

      // Sign a completely DIFFERENT message
      const wrongSignature = await testWallet.signMessage('Some completely different text');

      const res = await request(app)
        .post('/api/auth/login')
        .send({
          walletAddress: testWallet.address,
          signature: wrongSignature,
          message: nonceRes.body.message
        })
        .expect(401);

      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('recovered signer does not match claimed wallet address');
    });

    it('should REJECT authentication when signature format is malformed or corrupted', async () => {
      const nonceRes = await request(app)
        .get(`/api/auth/nonce?walletAddress=${testWallet.address}`)
        .expect(200);

      const res = await request(app)
        .post('/api/auth/login')
        .send({
          walletAddress: testWallet.address,
          signature: '0xinvalid-truncated-hex',
          message: nonceRes.body.message
        })
        .expect(401);

      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('Malformed or invalid cryptographic signature');
    });

    it('should REJECT authentication when client provides a tampered message', async () => {
      await request(app)
        .get(`/api/auth/nonce?walletAddress=${testWallet.address}`)
        .expect(200);

      const res = await request(app)
        .post('/api/auth/login')
        .send({
          walletAddress: testWallet.address,
          signature: '0x1234',
          message: 'tampered-message-not-matching-challenge'
        })
        .expect(401);

      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('Provided challenge message does not match');
    });
  });

  describe('5. Replay Attack & Nonce Reuse Prevention', () => {
    it('should REJECT the second attempt when the same challenge signature is reused', async () => {
      const mockUser = {
        id: 'user-uuid-123',
        walletAddress: testWallet.address.toLowerCase(),
        name: 'Investor',
        role: 'investor',
        isActive: true
      };
      jest.spyOn(User, 'findOne').mockResolvedValue(mockUser);

      // Request challenge
      const nonceRes = await request(app)
        .get(`/api/auth/nonce?walletAddress=${testWallet.address}`)
        .expect(200);

      const challengeMessage = nonceRes.body.message;
      const signature = await testWallet.signMessage(challengeMessage);

      // First submission - SUCCEEDS
      await request(app)
        .post('/api/auth/login')
        .send({
          walletAddress: testWallet.address,
          signature,
          message: challengeMessage
        })
        .expect(200);

      // Replay attempt with same signature & message - MUST FAIL
      const replayRes = await request(app)
        .post('/api/auth/login')
        .send({
          walletAddress: testWallet.address,
          signature,
          message: challengeMessage
        })
        .expect(401);

      expect(replayRes.body.success).toBe(false);
      expect(replayRes.body.message).toContain('No active challenge found for this wallet. Request a new nonce first.');
    });
  });

  describe('6. Expired Challenge Rejection', () => {
    it('should REJECT authentication if challenge has expired', async () => {
      // Issue challenge with custom negative/past TTL directly on challengeService
      challengeService.generateChallenge(testWallet.address, -10); // Expired 10s ago

      const challenge = challengeService.challenges.get(testWallet.address.toLowerCase());
      const signature = await testWallet.signMessage(challenge.message);

      const res = await request(app)
        .post('/api/auth/login')
        .send({
          walletAddress: testWallet.address,
          signature,
          message: challenge.message
        })
        .expect(401);

      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('Challenge has expired');
    });
  });

  describe('7. Malformed Requests & Parameter Validation', () => {
    it('should REJECT login without walletAddress or signature', async () => {
      const res1 = await request(app)
        .post('/api/auth/login')
        .send({})
        .expect(400);

      expect(res1.body.success).toBe(false);
      expect(res1.body.message).toContain('Wallet address and signature are required');

      const res2 = await request(app)
        .post('/api/auth/login')
        .send({ walletAddress: testWallet.address })
        .expect(400);

      expect(res2.body.success).toBe(false);
    });

    it('should REJECT registration when required fields or signature are missing', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({
          walletAddress: testWallet.address,
          email: 'test@example.com'
          // name and signature missing
        })
        .expect(400);

      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('Wallet address, email, name, and signature are required');
    });
  });

  describe('8. Legacy Wallet Endpoint (/api/auth/wallet)', () => {
    it('should cryptographically verify signatures on the legacy wallet endpoint', async () => {
      const mockUser = {
        id: 'legacy-uuid-456',
        walletAddress: testWallet.address.toLowerCase(),
        role: 'investor',
        isActive: true
      };
      jest.spyOn(User, 'findOne').mockResolvedValue(mockUser);

      // Request challenge
      const nonceRes = await request(app)
        .get(`/api/auth/nonce?walletAddress=${testWallet.address}`)
        .expect(200);

      const signature = await testWallet.signMessage(nonceRes.body.message);

      // Test valid login
      const res = await request(app)
        .post('/api/auth/wallet')
        .send({
          walletAddress: testWallet.address,
          signature,
          message: nonceRes.body.message
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.token).toBeDefined();

      // Test impersonation rejection on legacy route
      const attackerNonce = await request(app)
        .get(`/api/auth/nonce?walletAddress=${testWallet.address}`)
        .expect(200);

      const fakeSig = await attackerWallet.signMessage(attackerNonce.body.message);

      const rejectRes = await request(app)
        .post('/api/auth/wallet')
        .send({
          walletAddress: testWallet.address,
          signature: fakeSig,
          message: attackerNonce.body.message
        })
        .expect(401);

      expect(rejectRes.body.error).toContain('recovered signer does not match claimed wallet address');
    });
  });
});
