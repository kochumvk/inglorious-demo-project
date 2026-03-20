'use strict';

/**
 * Inglorious Demo Project — Cryptography Utility
 *
 * Wraps bcryptjs for password hashing/comparison and provides
 * helpers for generating secure random tokens and hashing data.
 */

const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const config = require('../config');

/**
 * Hash a plain-text password using bcrypt.
 *
 * @param {string} password - Plain-text password to hash
 * @returns {Promise<string>} Bcrypt hash
 * @throws {Error} If password is empty or too long
 */
async function hashPassword(password) {
  if (!password || typeof password !== 'string') {
    throw new Error('Password must be a non-empty string');
  }
  if (password.length > config.security.maxPasswordLength) {
    throw new Error(`Password must not exceed ${config.security.maxPasswordLength} characters`);
  }
  const saltRounds = config.security.bcryptSaltRounds;
  return bcrypt.hash(password, saltRounds);
}

/**
 * Compare a plain-text password against a bcrypt hash.
 *
 * @param {string} password - Plain-text password to verify
 * @param {string} hash - Bcrypt hash to compare against
 * @returns {Promise<boolean>} True if the password matches the hash
 */
async function comparePassword(password, hash) {
  if (!password || !hash) {
    return false;
  }
  return bcrypt.compare(password, hash);
}

/**
 * Generate a cryptographically secure random token as a hex string.
 *
 * @param {number} [byteLength=32] - Number of random bytes (output will be 2× as long)
 * @returns {string} Random hex string
 */
function generateToken(byteLength = 32) {
  return crypto.randomBytes(byteLength).toString('hex');
}

/**
 * Generate a cryptographically secure random token as a base64url string.
 *
 * @param {number} [byteLength=32] - Number of random bytes
 * @returns {string} Random base64url string
 */
function generateBase64Token(byteLength = 32) {
  return crypto.randomBytes(byteLength).toString('base64url');
}

/**
 * Create an HMAC-SHA256 hash of a value using a key.
 *
 * @param {string} value - Value to hash
 * @param {string} key - Secret key
 * @returns {string} Hex-encoded HMAC-SHA256 digest
 */
function hmacSha256(value, key) {
  return crypto.createHmac('sha256', key).update(value).digest('hex');
}

/**
 * Create a SHA-256 hash of a value.
 *
 * @param {string} value - Value to hash
 * @returns {string} Hex-encoded SHA-256 digest
 */
function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

/**
 * Generate a secure one-time password reset token.
 * Returns both the raw token (to send to the user) and a hash (to store).
 *
 * @returns {{ token: string, hash: string, expiresAt: Date }} Token pair
 */
function generatePasswordResetToken() {
  const token = generateToken(32);
  const hash = sha256(token);
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour
  return { token, hash, expiresAt };
}

/**
 * Generate a secure email verification token.
 *
 * @returns {{ token: string, hash: string, expiresAt: Date }} Token pair
 */
function generateEmailVerificationToken() {
  const token = generateToken(24);
  const hash = sha256(token);
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours
  return { token, hash, expiresAt };
}

/**
 * Constant-time string comparison to prevent timing attacks.
 *
 * @param {string} a - First string
 * @param {string} b - Second string
 * @returns {boolean} True if strings are equal
 */
function constantTimeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') {
    return false;
  }
  if (a.length !== b.length) {
    // Still do comparison to avoid short-circuit timing attacks
    crypto.timingSafeEqual(Buffer.alloc(1), Buffer.alloc(1));
    return false;
  }
  return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

/**
 * Mask a sensitive string for logging (shows first 4 and last 4 chars).
 *
 * @param {string} value - Value to mask
 * @returns {string} Masked string
 *
 * @example
 * maskSensitive('my-secret-token-value') // => 'my-s...alue'
 */
function maskSensitive(value) {
  if (!value || value.length <= 8) {
    return '***';
  }
  return `${value.slice(0, 4)}...${value.slice(-4)}`;
}

module.exports = {
  hashPassword,
  comparePassword,
  generateToken,
  generateBase64Token,
  hmacSha256,
  sha256,
  generatePasswordResetToken,
  generateEmailVerificationToken,
  constantTimeEqual,
  maskSensitive,
};
