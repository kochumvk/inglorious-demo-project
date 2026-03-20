'use strict';

/**
 * Inglorious Demo Project — Global Error Handler Middleware
 *
 * A centralized Express error handler that formats all errors into a
 * consistent JSON response envelope. Distinguishes between operational
 * errors (safe to expose) and unexpected errors (masked in production).
 */

const logger = require('../utils/logger');
const config = require('../config');

/**
 * Custom application error class that carries an HTTP status code
 * and an error code string for client-side handling.
 */
class AppError extends Error {
  /**
   * @param {string} message - Human-readable error message
   * @param {number} [statusCode=500] - HTTP status code
   * @param {string} [code='INTERNAL_ERROR'] - Machine-readable error code
   * @param {Object} [details=null] - Additional error details
   */
  constructor(message, statusCode = 500, code = 'INTERNAL_ERROR', details = null) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

/**
 * Factory functions for common error types.
 */
const Errors = {
  notFound: (resource = 'Resource') =>
    new AppError(`${resource} not found`, 404, 'NOT_FOUND'),

  badRequest: (message, details = null) =>
    new AppError(message, 400, 'BAD_REQUEST', details),

  validationError: (errors) =>
    new AppError('Validation failed', 422, 'VALIDATION_ERROR', { errors }),

  unauthorized: (message = 'Authentication required') =>
    new AppError(message, 401, 'UNAUTHORIZED'),

  forbidden: (message = 'Insufficient permissions') =>
    new AppError(message, 403, 'FORBIDDEN'),

  conflict: (message) =>
    new AppError(message, 409, 'CONFLICT'),

  tooManyRequests: (message = 'Too many requests') =>
    new AppError(message, 429, 'TOO_MANY_REQUESTS'),

  internal: (message = 'An unexpected error occurred') =>
    new AppError(message, 500, 'INTERNAL_ERROR'),
};

/**
 * Handle JWT-related errors from jsonwebtoken library.
 *
 * @param {Error} err - JWT error
 * @returns {AppError}
 */
function handleJwtError(err) {
  if (err.name === 'TokenExpiredError') {
    return new AppError('Access token has expired', 401, 'TOKEN_EXPIRED');
  }
  if (err.name === 'JsonWebTokenError') {
    return new AppError('Invalid access token', 401, 'INVALID_TOKEN');
  }
  return new AppError('Authentication failed', 401, 'AUTH_ERROR');
}

/**
 * Handle express-validator ValidationError results.
 *
 * @param {Error} err - Validation error
 * @returns {AppError}
 */
function handleValidationError(err) {
  return new AppError('Validation failed', 422, 'VALIDATION_ERROR', {
    errors: err.errors || [err.message],
  });
}

/**
 * Express global error handler middleware (4-argument signature required by Express).
 *
 * @param {Error} err - The error object
 * @param {express.Request} req - Express request
 * @param {express.Response} res - Express response
 * @param {express.NextFunction} _next - Express next (unused but required)
 */
function errorHandler(err, req, res, _next) {
  let error = err;

  // ─── Normalize known error types ───────────────────────────────────────────

  if (err.name === 'TokenExpiredError' || err.name === 'JsonWebTokenError') {
    error = handleJwtError(err);
  } else if (err.type === 'entity.parse.failed') {
    error = new AppError('Invalid JSON in request body', 400, 'INVALID_JSON');
  } else if (err.type === 'entity.too.large') {
    error = new AppError('Request payload too large', 413, 'PAYLOAD_TOO_LARGE');
  } else if (err.code === 'VALIDATION_ERROR' || err.name === 'ValidationError') {
    error = handleValidationError(err);
  } else if (!(err instanceof AppError)) {
    // Unknown / unexpected error — mask details in production
    const message = config.nodeEnv === 'production'
      ? 'An unexpected error occurred'
      : err.message;
    error = new AppError(message, 500, 'INTERNAL_ERROR');
  }

  const statusCode = error.statusCode || 500;
  const isServerError = statusCode >= 500;

  // ─── Logging ───────────────────────────────────────────────────────────────

  if (isServerError) {
    logger.error('Server error', {
      error: {
        message: err.message,
        stack: err.stack,
        code: error.code,
      },
      request: {
        id: req.requestId,
        method: req.method,
        url: req.originalUrl,
        ip: req.ip,
        userId: req.user ? req.user.sub : null,
      },
    });
  } else {
    logger.warn('Client error', {
      error: {
        message: error.message,
        code: error.code,
        statusCode,
      },
      request: {
        id: req.requestId,
        method: req.method,
        url: req.originalUrl,
        userId: req.user ? req.user.sub : null,
      },
    });
  }

  // ─── Response ──────────────────────────────────────────────────────────────

  const response = {
    success: false,
    error: {
      code: error.code || 'INTERNAL_ERROR',
      message: error.message,
    },
  };

  // Include validation details for 422 errors
  if (error.details) {
    response.error.details = error.details;
  }

  // Include stack trace in development
  if (config.nodeEnv === 'development' && isServerError) {
    response.error.stack = err.stack;
  }

  // Add request ID for tracing
  if (req.requestId) {
    response.requestId = req.requestId;
  }

  res.status(statusCode).json(response);
}

module.exports = errorHandler;
module.exports.AppError = AppError;
module.exports.Errors = Errors;
