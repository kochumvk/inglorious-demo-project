'use strict';

/**
 * Inglorious Demo Project — User Model
 *
 * Defines the User entity structure, validation rules, and data transformation
 * helpers. The model layer is responsible for data integrity; business logic
 * lives in the service layer.
 */

const { v4: uuidv4 } = require('uuid');

/**
 * Allowed user roles.
 */
const USER_ROLES = Object.freeze({
  ADMIN: 'admin',
  MANAGER: 'manager',
  MEMBER: 'member',
  VIEWER: 'viewer',
});

/**
 * Allowed user statuses.
 */
const USER_STATUS = Object.freeze({
  ACTIVE: 'active',
  INACTIVE: 'inactive',
  SUSPENDED: 'suspended',
  PENDING_VERIFICATION: 'pending_verification',
});

/**
 * Create a new User entity object.
 *
 * @param {Object} data - User data
 * @param {string} [data.id] - UUID (generated if omitted)
 * @param {string} data.email - User email address (unique)
 * @param {string} data.passwordHash - Bcrypt-hashed password
 * @param {string} data.firstName - User first name
 * @param {string} data.lastName - User last name
 * @param {string} [data.role] - User role (defaults to 'member')
 * @param {string} [data.status] - User status (defaults to 'pending_verification')
 * @param {string} [data.avatarUrl] - Optional avatar URL
 * @param {string} [data.bio] - Optional user bio
 * @param {string[]} [data.projectIds] - IDs of projects the user is a member of
 * @returns {Object} User entity
 */
function createUser(data) {
  const now = new Date().toISOString();
  return {
    id: data.id || uuidv4(),
    email: data.email.toLowerCase().trim(),
    passwordHash: data.passwordHash,
    firstName: data.firstName.trim(),
    lastName: data.lastName.trim(),
    role: data.role || USER_ROLES.MEMBER,
    status: data.status || USER_STATUS.PENDING_VERIFICATION,
    avatarUrl: data.avatarUrl || null,
    bio: data.bio || null,
    projectIds: data.projectIds || [],
    emailVerified: data.emailVerified || false,
    emailVerificationToken: data.emailVerificationToken || null,
    emailVerificationExpires: data.emailVerificationExpires || null,
    passwordResetToken: data.passwordResetToken || null,
    passwordResetExpires: data.passwordResetExpires || null,
    lastLoginAt: data.lastLoginAt || null,
    loginCount: data.loginCount || 0,
    createdAt: data.createdAt || now,
    updatedAt: now,
  };
}

/**
 * Get the user's full name.
 *
 * @param {Object} user - User entity
 * @returns {string} Full name
 */
function getFullName(user) {
  return `${user.firstName} ${user.lastName}`;
}

/**
 * Strip sensitive fields from a user object for public consumption.
 * Never include passwordHash, tokens, or internal fields in API responses.
 *
 * @param {Object} user - User entity
 * @returns {Object} Safe public user object
 */
function toPublicUser(user) {
  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    fullName: getFullName(user),
    role: user.role,
    status: user.status,
    avatarUrl: user.avatarUrl,
    bio: user.bio,
    emailVerified: user.emailVerified,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

/**
 * Validate user input data for creation.
 *
 * @param {Object} data - Raw user input
 * @returns {{ valid: boolean, errors: string[] }} Validation result
 */
function validateCreateInput(data) {
  const errors = [];

  if (!data.email || typeof data.email !== 'string') {
    errors.push('Email is required');
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
    errors.push('Email must be a valid email address');
  }

  if (!data.password || typeof data.password !== 'string') {
    errors.push('Password is required');
  } else if (data.password.length < 8) {
    errors.push('Password must be at least 8 characters');
  } else if (data.password.length > 128) {
    errors.push('Password must not exceed 128 characters');
  }

  if (!data.firstName || typeof data.firstName !== 'string' || !data.firstName.trim()) {
    errors.push('First name is required');
  } else if (data.firstName.trim().length > 100) {
    errors.push('First name must not exceed 100 characters');
  }

  if (!data.lastName || typeof data.lastName !== 'string' || !data.lastName.trim()) {
    errors.push('Last name is required');
  } else if (data.lastName.trim().length > 100) {
    errors.push('Last name must not exceed 100 characters');
  }

  if (data.role && !Object.values(USER_ROLES).includes(data.role)) {
    errors.push(`Role must be one of: ${Object.values(USER_ROLES).join(', ')}`);
  }

  if (data.bio && data.bio.length > 500) {
    errors.push('Bio must not exceed 500 characters');
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Validate user input data for update.
 *
 * @param {Object} data - Raw user update input
 * @returns {{ valid: boolean, errors: string[] }} Validation result
 */
function validateUpdateInput(data) {
  const errors = [];

  if (data.email !== undefined) {
    if (typeof data.email !== 'string') {
      errors.push('Email must be a string');
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
      errors.push('Email must be a valid email address');
    }
  }

  if (data.firstName !== undefined) {
    if (!data.firstName || !data.firstName.trim()) {
      errors.push('First name cannot be empty');
    } else if (data.firstName.trim().length > 100) {
      errors.push('First name must not exceed 100 characters');
    }
  }

  if (data.lastName !== undefined) {
    if (!data.lastName || !data.lastName.trim()) {
      errors.push('Last name cannot be empty');
    } else if (data.lastName.trim().length > 100) {
      errors.push('Last name must not exceed 100 characters');
    }
  }

  if (data.bio !== undefined && data.bio && data.bio.length > 500) {
    errors.push('Bio must not exceed 500 characters');
  }

  if (data.role !== undefined && !Object.values(USER_ROLES).includes(data.role)) {
    errors.push(`Role must be one of: ${Object.values(USER_ROLES).join(', ')}`);
  }

  if (data.status !== undefined && !Object.values(USER_STATUS).includes(data.status)) {
    errors.push(`Status must be one of: ${Object.values(USER_STATUS).join(', ')}`);
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Check whether a user has a given role or higher privilege.
 *
 * Role hierarchy (ascending privilege):
 *   VIEWER < MEMBER < MANAGER < ADMIN
 *
 * @param {Object} user - User entity
 * @param {string} requiredRole - Minimum required role
 * @returns {boolean} True if the user meets or exceeds the required role
 */
function hasRole(user, requiredRole) {
  const hierarchy = [
    USER_ROLES.VIEWER,
    USER_ROLES.MEMBER,
    USER_ROLES.MANAGER,
    USER_ROLES.ADMIN,
  ];
  const userIndex = hierarchy.indexOf(user.role);
  const requiredIndex = hierarchy.indexOf(requiredRole);
  if (userIndex === -1 || requiredIndex === -1) { return false; }
  return userIndex >= requiredIndex;
}

/**
 * Check whether a user's account is active.
 *
 * @param {Object} user - User entity
 * @returns {boolean} True if the user status is ACTIVE
 */
function isActive(user) {
  return user.status === USER_STATUS.ACTIVE;
}

module.exports = {
  USER_ROLES,
  USER_STATUS,
  createUser,
  getFullName,
  toPublicUser,
  validateCreateInput,
  validateUpdateInput,
  hasRole,
  isActive,
};
