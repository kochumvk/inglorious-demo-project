'use strict';

/**
 * Inglorious Demo Project — Rate Limiter Middleware
 *
 * Configures express-rate-limit instances for different route categories.
 * Uses an in-memory store (suitable for single-instance deployments).
 * In production with multiple instances, replace with a Redis-backed store.
 */

const rateLimit = require('express-rate-limit');
const config = require('../config');
const logger = require('../utils/logger');

/**
 * Create a standard error response for rate limit exceeded.
 */
function rateLimitHandler(req, res) {
  logger.warn('Rate limit exceeded', {
    ip: req.ip,
    path: req.path,
    userId: req.user ? req.user.sub : null,
  });

  res.status(429).json({
    success: false,
    error: {
      code: 'TOO_MANY_REQUESTS',
      message: 'Too many requests. Please slow down and try again later.',
      retryAfter: Math.ceil(req.rateLimit.resetTime / 1000),
    },
  });
}

/**
 * General API rate limiter.
 * Applied to all /api/* routes.
 *
 * Default: 100 requests per 15 minutes per IP.
 */
const general = rateLimit({
  windowMs: config.rateLimiting.general.windowMs,
  max: config.rateLimiting.general.max,
  standardHeaders: true,
  legacyHeaders: false,
  handler: rateLimitHandler,
  skip: (req) => {
    // Skip rate limiting in test environment
    return config.nodeEnv === 'test';
  },
  keyGenerator: (req) => {
    // Use authenticated user ID if available, otherwise fall back to IP
    return req.user ? `user:${req.user.sub}` : req.ip;
  },
});

/**
 * Strict rate limiter for authentication endpoints.
 * Applied to /api/auth/* routes.
 *
 * Default: 10 requests per 15 minutes per IP.
 */
const auth = rateLimit({
  windowMs: config.rateLimiting.auth.windowMs,
  max: config.rateLimiting.auth.max,
  standardHeaders: true,
  legacyHeaders: false,
  handler: rateLimitHandler,
  skip: (req) => config.nodeEnv === 'test',
  keyGenerator: (req) => req.ip,
  message: {
    success: false,
    error: {
      code: 'TOO_MANY_REQUESTS',
      message: 'Too many authentication attempts. Please try again later.',
    },
  },
});

/**
 * Very strict rate limiter for password reset and sensitive operations.
 *
 * Default: 5 requests per hour per IP.
 */
const sensitive = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  handler: rateLimitHandler,
  skip: (req) => config.nodeEnv === 'test',
  keyGenerator: (req) => req.ip,
});

/**
 * Bulk operation rate limiter.
 * Applied to expensive list/search endpoints.
 *
 * Default: 30 requests per minute.
 */
const bulk = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  handler: rateLimitHandler,
  skip: (req) => config.nodeEnv === 'test',
  keyGenerator: (req) => req.user ? `user:${req.user.sub}` : req.ip,
});

module.exports = {
  general,
  auth,
  sensitive,
  bulk,
};
