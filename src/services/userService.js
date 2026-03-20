'use strict';

/**
 * Inglorious Demo Project — User Service
 *
 * Contains all business logic related to users: registration, authentication,
 * profile management, and password operations.
 */

const db = require('../config/database');
const {
  createUser,
  toPublicUser,
  validateCreateInput,
  validateUpdateInput,
  isActive,
} = require('../models/User');
const { hashPassword, comparePassword, generatePasswordResetToken } = require('../utils/crypto');
const { generateAccessToken, generateRefreshToken } = require('../middleware/auth');
const { queryCollection, parsePaginationParams, parseSortParams } = require('../utils/pagination');
const { omit } = require('../utils/helpers');
const logger = require('../utils/logger');
const { AppError, Errors } = require('../middleware/errorHandler');

/**
 * Register a new user.
 *
 * @param {Object} input - User registration data
 * @returns {Promise<{ user: Object, accessToken: string, refreshToken: string }>}
 * @throws {AppError} If email is already taken or validation fails
 */
async function register(input) {
  const validation = validateCreateInput(input);
  if (!validation.valid) {
    throw Errors.validationError(validation.errors);
  }

  // Check for existing user with same email
  const existing = db.findOne('users', (u) => u.email === input.email.toLowerCase().trim());
  if (existing) {
    throw Errors.conflict('An account with this email address already exists');
  }

  const passwordHash = await hashPassword(input.password);

  const user = createUser({
    ...omit(input, ['password']),
    passwordHash,
    status: 'active', // Auto-activate in demo; production would be 'pending_verification'
    emailVerified: true,
  });

  db.create('users', user);

  logger.info('User registered', { userId: user.id, email: user.email });

  const accessToken = generateAccessToken(user);
  const refreshToken = generateRefreshToken(user);

  return {
    user: toPublicUser(user),
    accessToken,
    refreshToken,
  };
}

/**
 * Authenticate a user and return tokens.
 *
 * @param {string} email - User email
 * @param {string} password - Plain-text password
 * @returns {Promise<{ user: Object, accessToken: string, refreshToken: string }>}
 * @throws {AppError} If credentials are invalid or account is inactive
 */
async function login(email, password) {
  const user = db.findOne('users', (u) => u.email === email.toLowerCase().trim());

  if (!user) {
    // Use a generic message to avoid user enumeration
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  if (!isActive(user)) {
    throw new AppError('Account is not active. Contact support.', 403, 'ACCOUNT_INACTIVE');
  }

  const passwordMatch = await comparePassword(password, user.passwordHash);
  if (!passwordMatch) {
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  // Update last login
  const updatedUser = db.update('users', user.id, {
    lastLoginAt: new Date().toISOString(),
    loginCount: (user.loginCount || 0) + 1,
  });

  logger.info('User logged in', { userId: user.id });

  const accessToken = generateAccessToken(updatedUser);
  const refreshToken = generateRefreshToken(updatedUser);

  return {
    user: toPublicUser(updatedUser),
    accessToken,
    refreshToken,
  };
}

/**
 * Get a user by ID.
 *
 * @param {string} userId - User ID
 * @returns {Object} Public user object
 * @throws {AppError} If user not found
 */
function getUserById(userId) {
  const user = db.findById('users', userId);
  if (!user) {
    throw Errors.notFound('User');
  }
  return toPublicUser(user);
}

/**
 * Get all users with pagination, sorting, and optional search.
 *
 * @param {Object} query - Request query parameters
 * @returns {Object} Paginated result with data and pagination metadata
 */
function getAllUsers(query = {}) {
  const { page, limit } = parsePaginationParams(query);
  const { sortBy, order } = parseSortParams(
    query,
    ['firstName', 'lastName', 'email', 'createdAt', 'role'],
    'createdAt',
    'desc',
  );

  const allUsers = db.findMany('users');
  const publicUsers = allUsers.map(toPublicUser);

  return queryCollection(publicUsers, {
    search: query.search,
    searchFields: ['firstName', 'lastName', 'email'],
    filter: query.role ? (u) => u.role === query.role : undefined,
    sortBy,
    order,
    page,
    limit,
  });
}

/**
 * Update a user's profile.
 *
 * @param {string} userId - User ID to update
 * @param {Object} updates - Fields to update
 * @param {string} requestingUserId - ID of the user making the request
 * @param {string} requestingUserRole - Role of the user making the request
 * @returns {Object} Updated public user object
 * @throws {AppError} If user not found, unauthorized, or validation fails
 */
async function updateUser(userId, updates, requestingUserId, requestingUserRole) {
  const user = db.findById('users', userId);
  if (!user) {
    throw Errors.notFound('User');
  }

  // Only the user themselves or an admin can update a profile
  if (requestingUserId !== userId && requestingUserRole !== 'admin') {
    throw Errors.forbidden('You can only update your own profile');
  }

  // Non-admins cannot change their own role
  if (updates.role && requestingUserRole !== 'admin') {
    throw Errors.forbidden('Only administrators can change user roles');
  }

  // Non-admins cannot change account status
  if (updates.status && requestingUserRole !== 'admin') {
    throw Errors.forbidden('Only administrators can change account status');
  }

  const validation = validateUpdateInput(updates);
  if (!validation.valid) {
    throw Errors.validationError(validation.errors);
  }

  // Check email uniqueness if changing email
  if (updates.email && updates.email.toLowerCase() !== user.email) {
    const existing = db.findOne('users', (u) => u.email === updates.email.toLowerCase() && u.id !== userId);
    if (existing) {
      throw Errors.conflict('Email address is already in use');
    }
  }

  // Remove password from updates (handled separately)
  const safeUpdates = omit(updates, ['password', 'passwordHash', 'id']);
  if (safeUpdates.email) {
    safeUpdates.email = safeUpdates.email.toLowerCase().trim();
  }

  const updated = db.update('users', userId, safeUpdates);
  logger.info('User updated', { userId, updatedBy: requestingUserId });
  return toPublicUser(updated);
}

/**
 * Change a user's password.
 *
 * @param {string} userId - User ID
 * @param {string} currentPassword - Current password for verification
 * @param {string} newPassword - New password to set
 * @returns {Promise<void>}
 * @throws {AppError} If current password is wrong or new password is invalid
 */
async function changePassword(userId, currentPassword, newPassword) {
  const user = db.findById('users', userId);
  if (!user) {
    throw Errors.notFound('User');
  }

  const match = await comparePassword(currentPassword, user.passwordHash);
  if (!match) {
    throw new AppError('Current password is incorrect', 400, 'INVALID_PASSWORD');
  }

  if (newPassword.length < 8) {
    throw Errors.badRequest('New password must be at least 8 characters');
  }
  if (newPassword.length > 128) {
    throw Errors.badRequest('New password must not exceed 128 characters');
  }

  const passwordHash = await hashPassword(newPassword);
  db.update('users', userId, { passwordHash });
  logger.info('Password changed', { userId });
}

/**
 * Delete a user account.
 *
 * @param {string} userId - User ID to delete
 * @param {string} requestingUserId - ID of the requesting user
 * @param {string} requestingUserRole - Role of the requesting user
 * @returns {void}
 * @throws {AppError} If user not found or unauthorized
 */
function deleteUser(userId, requestingUserId, requestingUserRole) {
  const user = db.findById('users', userId);
  if (!user) {
    throw Errors.notFound('User');
  }

  if (requestingUserId !== userId && requestingUserRole !== 'admin') {
    throw Errors.forbidden('You can only delete your own account');
  }

  db.delete('users', userId);
  logger.info('User deleted', { userId, deletedBy: requestingUserId });
}

/**
 * Check if a user exists by ID (lightweight check, no error thrown).
 *
 * @param {string} userId - User ID
 * @returns {boolean}
 */
function userExists(userId) {
  return db.findById('users', userId) !== null;
}

module.exports = {
  register,
  login,
  getUserById,
  getAllUsers,
  updateUser,
  changePassword,
  deleteUser,
  userExists,
};
