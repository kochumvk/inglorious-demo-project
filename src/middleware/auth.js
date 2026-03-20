'use strict';

/**
 * Inglorious Demo Project — Authentication Middleware
 *
 * Provides Express middleware for JWT-based authentication and
 * role-based authorization. Also exports helpers for token management.
 */

const jwt = require('jsonwebtoken');
const config = require('../config');
const logger = require('../utils/logger');
const { USER_ROLES, hasRole } = require('../models/User');

/**
 * A simple in-memory token blacklist for revoked/logged-out tokens.
 * In production, this would be stored in Redis with TTL.
 */
const tokenBlacklist = new Set();

/**
 * Generate a signed JWT access token for a user.
 *
 * @param {Object} user - User entity
 * @returns {string} Signed JWT access token
 */
function generateAccessToken(user) {
  const payload = {
    sub: user.id,
    email: user.email,
    role: user.role,
    type: 'access',
  };
  return jwt.sign(payload, config.jwt.secret, {
    expiresIn: config.jwt.expiresIn,
    issuer: 'inglorious-demo-project',
    audience: 'inglorious-demo-project-api',
  });
}

/**
 * Generate a signed JWT refresh token for a user.
 *
 * @param {Object} user - User entity
 * @returns {string} Signed JWT refresh token
 */
function generateRefreshToken(user) {
  const payload = {
    sub: user.id,
    type: 'refresh',
  };
  return jwt.sign(payload, config.jwt.refreshSecret, {
    expiresIn: config.jwt.refreshExpiresIn,
    issuer: 'inglorious-demo-project',
  });
}

/**
 * Verify and decode a JWT access token.
 *
 * @param {string} token - JWT token string
 * @returns {Object} Decoded token payload
 * @throws {jwt.JsonWebTokenError|jwt.TokenExpiredError} If token is invalid or expired
 */
function verifyAccessToken(token) {
  return jwt.verify(token, config.jwt.secret, {
    issuer: 'inglorious-demo-project',
    audience: 'inglorious-demo-project-api',
  });
}

/**
 * Verify and decode a JWT refresh token.
 *
 * @param {string} token - JWT refresh token string
 * @returns {Object} Decoded token payload
 */
function verifyRefreshToken(token) {
  return jwt.verify(token, config.jwt.refreshSecret, {
    issuer: 'inglorious-demo-project',
  });
}

/**
 * Blacklist a token (e.g. on logout).
 *
 * @param {string} token - JWT token to revoke
 */
function revokeToken(token) {
  tokenBlacklist.add(token);
}

/**
 * Check whether a token has been revoked.
 *
 * @param {string} token - JWT token to check
 * @returns {boolean} True if revoked
 */
function isTokenRevoked(token) {
  return tokenBlacklist.has(token);
}

/**
 * Express middleware: authenticate incoming requests using the Bearer token
 * from the Authorization header. Attaches the decoded user payload to req.user.
 *
 * @param {express.Request} req
 * @param {express.Response} res
 * @param {express.NextFunction} next
 */
function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      error: {
        code: 'UNAUTHORIZED',
        message: 'Authentication required. Provide a Bearer token.',
      },
    });
  }

  const token = authHeader.slice(7);

  if (config.security.tokenBlacklist && isTokenRevoked(token)) {
    return res.status(401).json({
      success: false,
      error: {
        code: 'TOKEN_REVOKED',
        message: 'This token has been revoked. Please log in again.',
      },
    });
  }

  try {
    const decoded = verifyAccessToken(token);
    req.user = decoded;
    req.token = token;
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({
        success: false,
        error: {
          code: 'TOKEN_EXPIRED',
          message: 'Access token has expired. Please refresh your token.',
        },
      });
    }

    logger.warn('Invalid JWT token attempt', {
      ip: req.ip,
      error: err.message,
    });

    return res.status(401).json({
      success: false,
      error: {
        code: 'INVALID_TOKEN',
        message: 'Invalid authentication token.',
      },
    });
  }
}

/**
 * Express middleware factory: authorize based on minimum required role.
 *
 * @param {string} requiredRole - Minimum role required to access the route
 * @returns {express.RequestHandler} Authorization middleware
 */
function authorize(requiredRole) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: {
          code: 'UNAUTHORIZED',
          message: 'Authentication required.',
        },
      });
    }

    const userRole = req.user.role;
    const hierarchy = [
      USER_ROLES.VIEWER,
      USER_ROLES.MEMBER,
      USER_ROLES.MANAGER,
      USER_ROLES.ADMIN,
    ];

    const userIndex = hierarchy.indexOf(userRole);
    const requiredIndex = hierarchy.indexOf(requiredRole);

    if (userIndex === -1 || requiredIndex === -1 || userIndex < requiredIndex) {
      logger.warn('Authorization denied', {
        userId: req.user.sub,
        userRole,
        requiredRole,
        path: req.path,
      });

      return res.status(403).json({
        success: false,
        error: {
          code: 'FORBIDDEN',
          message: `Insufficient permissions. Required role: ${requiredRole}`,
        },
      });
    }

    next();
  };
}

/**
 * Express middleware: allow access only to admins.
 */
const adminOnly = authorize(USER_ROLES.ADMIN);

/**
 * Express middleware: allow access to managers and above.
 */
const managerAndAbove = authorize(USER_ROLES.MANAGER);

/**
 * Express middleware: allow access to the resource owner or admins.
 * The resource owner ID is read from req.params.userId or req.params.id.
 *
 * @param {express.Request} req
 * @param {express.Response} res
 * @param {express.NextFunction} next
 */
function ownerOrAdmin(req, res, next) {
  const resourceOwnerId = req.params.userId || req.params.id;
  const currentUserId = req.user && req.user.sub;
  const currentUserRole = req.user && req.user.role;

  if (currentUserId === resourceOwnerId || currentUserRole === USER_ROLES.ADMIN) {
    return next();
  }

  return res.status(403).json({
    success: false,
    error: {
      code: 'FORBIDDEN',
      message: 'You can only access your own resources.',
    },
  });
}

/**
 * Optional authentication: tries to authenticate but does not block the request
 * if no token is provided. Attaches req.user if authenticated.
 *
 * @param {express.Request} req
 * @param {express.Response} res
 * @param {express.NextFunction} next
 */
function optionalAuthenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    req.user = null;
    return next();
  }

  const token = authHeader.slice(7);
  try {
    req.user = verifyAccessToken(token);
    req.token = token;
  } catch {
    req.user = null;
  }
  next();
}

module.exports = {
  generateAccessToken,
  generateRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
  revokeToken,
  isTokenRevoked,
  authenticate,
  authorize,
  adminOnly,
  managerAndAbove,
  ownerOrAdmin,
  optionalAuthenticate,
};
