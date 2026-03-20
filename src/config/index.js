'use strict';

/**
 * Inglorious Demo Project — Central Configuration Module
 *
 * Reads environment variables and exports a single configuration object
 * used throughout the application. All config access should go through
 * this module rather than reading process.env directly.
 */

const config = {
  // ─── Server ───────────────────────────────────────────────────────────────
  nodeEnv: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT, 10) || 3000,
  host: process.env.HOST || '0.0.0.0',
  corsOrigin: process.env.CORS_ORIGIN || '*',

  // ─── Authentication ───────────────────────────────────────────────────────
  jwt: {
    secret: process.env.JWT_SECRET || 'inglorious-demo-super-secret-key-change-in-production',
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
    refreshSecret: process.env.JWT_REFRESH_SECRET || 'inglorious-demo-refresh-secret-key',
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '30d',
  },

  // ─── Logging ──────────────────────────────────────────────────────────────
  logLevel: process.env.LOG_LEVEL || 'info',
  logFormat: process.env.LOG_FORMAT || 'json',

  // ─── Rate Limiting ────────────────────────────────────────────────────────
  rateLimiting: {
    general: {
      windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS, 10) || 15 * 60 * 1000,
      max: parseInt(process.env.RATE_LIMIT_MAX, 10) || 100,
    },
    auth: {
      windowMs: parseInt(process.env.AUTH_RATE_LIMIT_WINDOW_MS, 10) || 15 * 60 * 1000,
      max: parseInt(process.env.AUTH_RATE_LIMIT_MAX, 10) || 10,
    },
  },

  // ─── Pagination ───────────────────────────────────────────────────────────
  pagination: {
    defaultPage: 1,
    defaultLimit: 20,
    maxLimit: 100,
  },

  // ─── Email ────────────────────────────────────────────────────────────────
  email: {
    host: process.env.SMTP_HOST || 'localhost',
    port: parseInt(process.env.SMTP_PORT, 10) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || '',
    password: process.env.SMTP_PASSWORD || '',
    from: process.env.EMAIL_FROM || 'noreply@inglorious-demo.dev',
    fromName: process.env.EMAIL_FROM_NAME || 'Inglorious Demo',
  },

  // ─── Feature Flags ────────────────────────────────────────────────────────
  features: {
    emailNotifications: process.env.FEATURE_EMAIL_NOTIFICATIONS === 'true',
    pushNotifications: process.env.FEATURE_PUSH_NOTIFICATIONS === 'true',
    auditLog: process.env.FEATURE_AUDIT_LOG !== 'false',
  },

  // ─── Security ─────────────────────────────────────────────────────────────
  security: {
    bcryptSaltRounds: parseInt(process.env.BCRYPT_SALT_ROUNDS, 10) || 12,
    maxPasswordLength: 128,
    minPasswordLength: 8,
    tokenBlacklist: process.env.TOKEN_BLACKLIST_ENABLED !== 'false',
  },
};

/**
 * Validate required configuration values.
 * Throws in production if critical values are missing or insecure.
 */
function validateConfig() {
  const errors = [];

  if (config.nodeEnv === 'production') {
    if (config.jwt.secret === 'inglorious-demo-super-secret-key-change-in-production') {
      errors.push('JWT_SECRET must be changed from the default in production');
    }
    if (config.jwt.refreshSecret === 'inglorious-demo-refresh-secret-key') {
      errors.push('JWT_REFRESH_SECRET must be changed from the default in production');
    }
    if (config.jwt.secret.length < 32) {
      errors.push('JWT_SECRET must be at least 32 characters long');
    }
    if (config.corsOrigin === '*') {
      errors.push('CORS_ORIGIN should be set to a specific origin in production');
    }
  }

  if (errors.length > 0) {
    throw new Error(`Configuration validation failed:\n${errors.map((e) => `  - ${e}`).join('\n')}`);
  }
}

if (config.nodeEnv !== 'test') {
  validateConfig();
}

module.exports = config;
