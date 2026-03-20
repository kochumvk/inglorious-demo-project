'use strict';

/**
 * Inglorious Demo Project — Project Model
 *
 * Defines the Project entity: a container for tasks, with members,
 * settings, and access control.
 */

const { v4: uuidv4 } = require('uuid');

/**
 * Project visibility options.
 */
const PROJECT_VISIBILITY = Object.freeze({
  PUBLIC: 'public',
  PRIVATE: 'private',
  INTERNAL: 'internal',
});

/**
 * Project status options.
 */
const PROJECT_STATUS = Object.freeze({
  ACTIVE: 'active',
  ARCHIVED: 'archived',
  ON_HOLD: 'on_hold',
  COMPLETED: 'completed',
});

/**
 * Member roles within a project.
 */
const PROJECT_MEMBER_ROLE = Object.freeze({
  OWNER: 'owner',
  ADMIN: 'admin',
  MEMBER: 'member',
  VIEWER: 'viewer',
});

/**
 * Create a new Project entity object.
 *
 * @param {Object} data - Project data
 * @param {string} [data.id] - UUID (generated if omitted)
 * @param {string} data.name - Project name
 * @param {string} [data.description] - Project description
 * @param {string} data.ownerId - ID of the project owner
 * @param {string} [data.visibility] - Visibility setting (defaults to 'private')
 * @param {string} [data.status] - Project status (defaults to 'active')
 * @param {string} [data.color] - Hex color for UI display
 * @param {string} [data.icon] - Icon identifier for UI display
 * @param {Object[]} [data.members] - Array of { userId, role } objects
 * @param {string[]} [data.labels] - Default labels available in the project
 * @param {Object} [data.settings] - Project-level settings
 * @returns {Object} Project entity
 */
function createProject(data) {
  const now = new Date().toISOString();
  const ownerId = data.ownerId;

  // Always include the owner as a member with 'owner' role
  const members = data.members ? [...data.members] : [];
  const ownerAlreadyMember = members.some((m) => m.userId === ownerId);
  if (!ownerAlreadyMember) {
    members.unshift({ userId: ownerId, role: PROJECT_MEMBER_ROLE.OWNER, joinedAt: now });
  }

  return {
    id: data.id || uuidv4(),
    name: data.name.trim(),
    description: data.description || null,
    ownerId,
    visibility: data.visibility || PROJECT_VISIBILITY.PRIVATE,
    status: data.status || PROJECT_STATUS.ACTIVE,
    color: data.color || '#6366f1',
    icon: data.icon || 'folder',
    members,
    labels: data.labels || ['bug', 'feature', 'improvement', 'documentation'],
    settings: {
      taskDefaultStatus: 'todo',
      allowGuestComments: false,
      requireTaskEstimates: false,
      sprintEnabled: false,
      ...data.settings,
    },
    taskCount: data.taskCount || 0,
    completedTaskCount: data.completedTaskCount || 0,
    startDate: data.startDate || null,
    endDate: data.endDate || null,
    archivedAt: data.archivedAt || null,
    completedAt: data.completedAt || null,
    createdAt: data.createdAt || now,
    updatedAt: now,
  };
}

/**
 * Check whether a user is a member of a project.
 *
 * @param {Object} project - Project entity
 * @param {string} userId - User ID to check
 * @returns {boolean}
 */
function isMember(project, userId) {
  return project.members.some((m) => m.userId === userId);
}

/**
 * Get a member's role within a project.
 *
 * @param {Object} project - Project entity
 * @param {string} userId - User ID
 * @returns {string|null} Member role, or null if not a member
 */
function getMemberRole(project, userId) {
  const member = project.members.find((m) => m.userId === userId);
  return member ? member.role : null;
}

/**
 * Check whether a user can manage (edit/delete) a project.
 * Owners and admins can manage.
 *
 * @param {Object} project - Project entity
 * @param {string} userId - User ID
 * @returns {boolean}
 */
function canManage(project, userId) {
  const role = getMemberRole(project, userId);
  return role === PROJECT_MEMBER_ROLE.OWNER || role === PROJECT_MEMBER_ROLE.ADMIN;
}

/**
 * Add a member to a project. Returns updated members array.
 *
 * @param {Object} project - Project entity
 * @param {string} userId - User ID to add
 * @param {string} [role] - Member role (defaults to 'member')
 * @returns {Object[]} Updated members array
 * @throws {Error} If user is already a member
 */
function addMember(project, userId, role = PROJECT_MEMBER_ROLE.MEMBER) {
  if (isMember(project, userId)) {
    throw new Error(`User ${userId} is already a member of this project`);
  }
  if (!Object.values(PROJECT_MEMBER_ROLE).includes(role)) {
    throw new Error(`Invalid role: ${role}`);
  }
  return [
    ...project.members,
    { userId, role, joinedAt: new Date().toISOString() },
  ];
}

/**
 * Remove a member from a project. Returns updated members array.
 *
 * @param {Object} project - Project entity
 * @param {string} userId - User ID to remove
 * @returns {Object[]} Updated members array
 * @throws {Error} If user is the project owner
 */
function removeMember(project, userId) {
  if (project.ownerId === userId) {
    throw new Error('Cannot remove the project owner');
  }
  return project.members.filter((m) => m.userId !== userId);
}

/**
 * Validate project creation input.
 *
 * @param {Object} data - Raw input
 * @returns {{ valid: boolean, errors: string[] }}
 */
function validateCreateInput(data) {
  const errors = [];

  if (!data.name || typeof data.name !== 'string' || !data.name.trim()) {
    errors.push('Project name is required');
  } else if (data.name.trim().length > 100) {
    errors.push('Project name must not exceed 100 characters');
  }

  if (data.description && data.description.length > 2000) {
    errors.push('Description must not exceed 2000 characters');
  }

  if (data.visibility && !Object.values(PROJECT_VISIBILITY).includes(data.visibility)) {
    errors.push(`Visibility must be one of: ${Object.values(PROJECT_VISIBILITY).join(', ')}`);
  }

  if (data.color && !/^#[0-9A-Fa-f]{6}$/.test(data.color)) {
    errors.push('Color must be a valid hex color code (e.g. #6366f1)');
  }

  if (data.startDate && isNaN(Date.parse(data.startDate))) {
    errors.push('Start date must be a valid ISO date string');
  }

  if (data.endDate && isNaN(Date.parse(data.endDate))) {
    errors.push('End date must be a valid ISO date string');
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Validate project update input.
 *
 * @param {Object} data - Raw update input
 * @returns {{ valid: boolean, errors: string[] }}
 */
function validateUpdateInput(data) {
  const errors = [];

  if (data.name !== undefined) {
    if (!data.name || !data.name.trim()) {
      errors.push('Project name cannot be empty');
    } else if (data.name.trim().length > 100) {
      errors.push('Project name must not exceed 100 characters');
    }
  }

  if (data.description !== undefined && data.description && data.description.length > 2000) {
    errors.push('Description must not exceed 2000 characters');
  }

  if (data.visibility !== undefined && !Object.values(PROJECT_VISIBILITY).includes(data.visibility)) {
    errors.push(`Visibility must be one of: ${Object.values(PROJECT_VISIBILITY).join(', ')}`);
  }

  if (data.status !== undefined && !Object.values(PROJECT_STATUS).includes(data.status)) {
    errors.push(`Status must be one of: ${Object.values(PROJECT_STATUS).join(', ')}`);
  }

  if (data.color !== undefined && data.color && !/^#[0-9A-Fa-f]{6}$/.test(data.color)) {
    errors.push('Color must be a valid hex color code');
  }

  return { valid: errors.length === 0, errors };
}

module.exports = {
  PROJECT_VISIBILITY,
  PROJECT_STATUS,
  PROJECT_MEMBER_ROLE,
  createProject,
  isMember,
  getMemberRole,
  canManage,
  addMember,
  removeMember,
  validateCreateInput,
  validateUpdateInput,
};
