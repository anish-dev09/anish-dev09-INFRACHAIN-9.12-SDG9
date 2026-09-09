const crypto = require('crypto');
const { ethers } = require('ethers');

class ChallengeService {
  constructor() {
    // In-memory store for wallet challenges: Map<normalizedAddress, ChallengeObject>
    this.challenges = new Map();
    this.defaultTtlMs = 5 * 60 * 1000; // 5 minutes validity
  }

  /**
   * Validate that an address is a valid Ethereum address
   */
  isValidAddress(address) {
    if (!address || typeof address !== 'string') return false;
    return ethers.isAddress(address);
  }

  /**
   * Normalize an Ethereum address
   */
  normalizeAddress(address) {
    return address.toLowerCase();
  }

  /**
   * Generate a unique, time-limited, single-use challenge for a wallet
   * @param {string} walletAddress
   * @param {number} [ttlSeconds=300]
   * @returns {{ walletAddress: string, nonce: string, message: string, issuedAt: string, expiresAt: string }}
   */
  generateChallenge(walletAddress, ttlSeconds = 300) {
    if (!this.isValidAddress(walletAddress)) {
      throw new Error('Invalid Ethereum wallet address');
    }

    const normalizedAddress = this.normalizeAddress(walletAddress);
    const nonce = crypto.randomBytes(32).toString('hex');
    const now = new Date();
    const expires = new Date(now.getTime() + ttlSeconds * 1000);

    const message = [
      'Welcome to INFRACHAIN!',
      '',
      'Sign this message to authenticate your wallet with the platform.',
      '',
      `Wallet: ${normalizedAddress}`,
      `Nonce: ${nonce}`,
      `Issued At: ${now.toISOString()}`,
      `Expires At: ${expires.toISOString()}`
    ].join('\n');

    const challenge = {
      nonce,
      message,
      issuedAt: now.toISOString(),
      expiresAt: expires.getTime(),
      used: false
    };

    this.challenges.set(normalizedAddress, challenge);

    return {
      walletAddress: normalizedAddress,
      nonce,
      message,
      issuedAt: challenge.issuedAt,
      expiresAt: new Date(challenge.expiresAt).toISOString()
    };
  }

  /**
   * Cryptographically verify the client signature against the issued challenge
   * @param {string} walletAddress
   * @param {string} signature
   * @param {string} [providedMessage]
   * @returns {{ success: boolean, error?: string, recoveredAddress?: string }}
   */
  verifySignature(walletAddress, signature, providedMessage = null) {
    if (!walletAddress || !signature) {
      return { success: false, error: 'Wallet address and signature are required' };
    }

    if (!this.isValidAddress(walletAddress)) {
      return { success: false, error: 'Invalid wallet address format' };
    }

    const normalizedAddress = this.normalizeAddress(walletAddress);
    const challenge = this.challenges.get(normalizedAddress);

    if (!challenge) {
      return {
        success: false,
        error: 'No active challenge found for this wallet. Request a new nonce first.'
      };
    }

    if (challenge.used) {
      // Nonce reuse prevention
      this.challenges.delete(normalizedAddress);
      return {
        success: false,
        error: 'Challenge has already been consumed. Replay is forbidden.'
      };
    }

    // Expiration check
    if (Date.now() > challenge.expiresAt) {
      this.challenges.delete(normalizedAddress);
      return {
        success: false,
        error: 'Challenge has expired. Please request a new nonce.'
      };
    }

    // Message consistency check (if client passed message explicitly)
    if (providedMessage && providedMessage !== challenge.message) {
      this.challenges.delete(normalizedAddress);
      return {
        success: false,
        error: 'Provided challenge message does not match the active server challenge.'
      };
    }

    // Cryptographic signature verification
    let recoveredAddress;
    try {
      recoveredAddress = ethers.verifyMessage(challenge.message, signature);
    } catch (err) {
      // Malformed signature (invalid hex, truncated, bad recovery byte)
      this.challenges.delete(normalizedAddress);
      return {
        success: false,
        error: `Malformed or invalid cryptographic signature: ${err.message}`
      };
    }

    // Single-use enforcement: consume immediately on attempt
    this.challenges.delete(normalizedAddress);

    // Impersonation check: Does recovered signer match claimed address?
    if (this.normalizeAddress(recoveredAddress) !== normalizedAddress) {
      return {
        success: false,
        error: 'Signature verification failed: recovered signer does not match claimed wallet address',
        recoveredAddress
      };
    }

    return {
      success: true,
      walletAddress: normalizedAddress,
      recoveredAddress
    };
  }

  /**
   * Clear challenge for a wallet (e.g. on cancellation or manual reset)
   */
  clearChallenge(walletAddress) {
    if (walletAddress) {
      this.challenges.delete(this.normalizeAddress(walletAddress));
    }
  }

  /**
   * Remove all expired challenges from memory
   */
  cleanupExpired() {
    const now = Date.now();
    for (const [address, challenge] of this.challenges.entries()) {
      if (now > challenge.expiresAt || challenge.used) {
        this.challenges.delete(address);
      }
    }
  }
}

module.exports = new ChallengeService();
