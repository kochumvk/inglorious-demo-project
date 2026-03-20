'use strict';

/**
 * Inglorious Demo Project — Project Service
 *
 * Business logic for project management: creation, updates, membership,
 * and access control.
 */

const db = require('../config/database');
const {
  createProject,
  validateCreateInput,
  validateUpdateInput,
  isMember,
  canManage,
  addMember,
  removeMember,
  PROJECT_MEMBER_ROLE,
  PROJECT_STATUS,
} = require('../models/Project');
const { queryCollection, parsePaginationParams, parseSortParams } = require('../utils/pagination');
const { omit } = require('../utils/helpers');
const logger = require('../utils/logger');
const { Errors } = require('../middleware/errorHandler');

/**
 * Create a new project.
 *
 * @param {Object} input - Project creation data
 * @param {string} ownerId - User ID of the project creator
 * @returns {Object} Created project entity
 * @throws {AppError} If validation fails
 */
function createNewProject(input, ownerId) {
  const validation = validateCreateInput(input);
  if (!validation.valid) {
    throw Errors.validationError(validation.errors);
  }

  const project = createProject({ ...input, ownerId });
  const saved = db.create('projects', project);

  // Add project ID to owner's project list
  const owner = db.findById('users', ownerId);
  if (owner) {
    db.update('users', ownerId, {
      projectIds: [...(owner.projectIds || []), saved.id],
    });
  }

  logger.info('Project created', { projectId: saved.id, ownerId });
  return saved;
}

/**
 * Get a project by ID.
 *
 * @param {string} projectId - Project ID
 * @param {string} requestingUserId - User requesting the project
 * @returns {Object} Project entity with computed fields
 * @throws {AppError} If project not found or user not authorized
 */
function getProjectById(projectId, requestingUserId) {
  const project = db.findById('projects', projectId);
  if (!project) {
    throw Errors.notFound('Project');
  }

  // Public projects can be read by anyone; private require membership
  if (project.visibility === 'private' && !isMember(project, requestingUserId)) {
    throw Errors.forbidden('You do not have access to this project');
  }

  return enrichProject(project);
}

/**
 * Get all projects accessible to a user.
 *
 * @param {Object} query - Query parameters
 * @param {string} requestingUserId - Requesting user
 * @returns {Object} Paginated project list
 */
function getAllProjects(query = {}, requestingUserId) {
  const { page, limit } = parsePaginationParams(query);
  const { sortBy, order } = parseSortParams(
    query,
    ['name', 'status', 'createdAt', 'updatedAt'],
    'createdAt',
    'desc',
  );

  const filter = (project) => {
    // Include public projects and projects the user is a member of
    const hasAccess = project.visibility === 'public' || isMember(project, requestingUserId);
    if (!hasAccess) { return false; }
    if (query.status && project.status !== query.status) { return false; }
    if (query.myProjects && !isMember(project, requestingUserId)) { return false; }
    return true;
  };

  const allProjects = db.findMany('projects').map(enrichProject);

  return queryCollection(allProjects, {
    filter,
    search: query.search,
    searchFields: ['name', 'description'],
    sortBy,
    order,
    page,
    limit,
  });
}

/**
 * Update a project.
 *
 * @param {string} projectId - Project ID
 * @param {Object} updates - Fields to update
 * @param {string} requestingUserId - Requesting user
 * @returns {Object} Updated project entity
 * @throws {AppError} If project not found or unauthorized
 */
function updateProject(projectId, updates, requestingUserId) {
  const project = db.findById('projects', projectId);
  if (!project) { throw Errors.notFound('Project'); }

  if (!canManage(project, requestingUserId)) {
    throw Errors.forbidden('Only project owners and admins can update project settings');
  }

  const validation = validateUpdateInput(updates);
  if (!validation.valid) {
    throw Errors.validationError(validation.errors);
  }

  const safeUpdates = omit(updates, ['id', 'ownerId', 'members', 'createdAt', 'taskCount', 'completedTaskCount']);

  // Handle archiving
  if (updates.status === PROJECT_STATUS.ARCHIVED && project.status !== PROJECT_STATUS.ARCHIVED) {
    safeUpdates.archivedAt = new Date().toISOString();
  }
  if (updates.status === PROJECT_STATUS.COMPLETED && project.status !== PROJECT_STATUS.COMPLETED) {
    safeUpdates.completedAt = new Date().toISOString();
  }

  const updated = db.update('projects', projectId, safeUpdates);
  logger.info('Project updated', { projectId, updatedBy: requestingUserId });
  return enrichProject(updated);
}

/**
 * Delete a project and all its tasks and comments.
 *
 * @param {string} projectId - Project ID
 * @param {string} requestingUserId - Requesting user
 * @returns {void}
 * @throws {AppError} If project not found or unauthorized
 */
function deleteProject(projectId, requestingUserId) {
  const project = db.findById('projects', projectId);
  if (!project) { throw Errors.notFound('Project'); }

  if (project.ownerId !== requestingUserId) {
    const requesterRole = project.members.find((m) => m.userId === requestingUserId);
    if (!requesterRole || requesterRole.role !== PROJECT_MEMBER_ROLE.OWNER) {
      throw Errors.forbidden('Only the project owner can delete a project');
    }
  }

  // Cascade delete tasks and their comments
  const tasks = db.findMany('tasks', (t) => t.projectId === projectId);
  tasks.forEach((task) => {
    db.findMany('comments', (c) => c.taskId === task.id).forEach((c) => db.delete('comments', c.id));
    db.delete('tasks', task.id);
  });

  db.delete('projects', projectId);

  // Remove project from members' lists
  project.members.forEach(({ userId }) => {
    const user = db.findById('users', userId);
    if (user) {
      db.update('users', userId, {
        projectIds: (user.projectIds || []).filter((id) => id !== projectId),
      });
    }
  });

  logger.info('Project deleted', { projectId, deletedBy: requestingUserId, tasksDeleted: tasks.length });
}

/**
 * Add a member to a project.
 *
 * @param {string} projectId - Project ID
 * @param {string} userIdToAdd - User ID to add
 * @param {string} [role] - Member role (defaults to 'member')
 * @param {string} requestingUserId - User making the request
 * @returns {Object} Updated project members list
 * @throws {AppError} If unauthorized or user not found
 */
function addProjectMember(projectId, userIdToAdd, role, requestingUserId) {
  const project = db.findById('projects', projectId);
  if (!project) { throw Errors.notFound('Project'); }

  if (!canManage(project, requestingUserId)) {
    throw Errors.forbidden('Only project owners and admins can add members');
  }

  const userToAdd = db.findById('users', userIdToAdd);
  if (!userToAdd) { throw Errors.notFound('User'); }

  const newMembers = addMember(project, userIdToAdd, role);
  const updated = db.update('projects', projectId, { members: newMembers });

  // Add project to user's project list
  db.update('users', userIdToAdd, {
    projectIds: [...(userToAdd.projectIds || []).filter((id) => id !== projectId), projectId],
  });

  logger.info('Member added to project', { projectId, userId: userIdToAdd, role, by: requestingUserId });
  return updated.members;
}

/**
 * Remove a member from a project.
 *
 * @param {string} projectId - Project ID
 * @param {string} userIdToRemove - User ID to remove
 * @param {string} requestingUserId - User making the request
 * @returns {Object[]} Updated members list
 */
function removeProjectMember(projectId, userIdToRemove, requestingUserId) {
  const project = db.findById('projects', projectId);
  if (!project) { throw Errors.notFound('Project'); }

  const isSelf = userIdToRemove === requestingUserId;
  if (!isSelf && !canManage(project, requestingUserId)) {
    throw Errors.forbidden('Only project owners and admins can remove members');
  }

  const newMembers = removeMember(project, userIdToRemove);
  const updated = db.update('projects', projectId, { members: newMembers });

  // Remove project from user's project list
  const userToRemove = db.findById('users', userIdToRemove);
  if (userToRemove) {
    db.update('users', userIdToRemove, {
      projectIds: (userToRemove.projectIds || []).filter((id) => id !== projectId),
    });
  }

  logger.info('Member removed from project', { projectId, userId: userIdToRemove, by: requestingUserId });
  return updated.members;
}

/**
 * Get project members.
 *
 * @param {string} projectId - Project ID
 * @param {string} requestingUserId - Requesting user
 * @returns {Object[]} Members with user details
 */
function getProjectMembers(projectId, requestingUserId) {
  const project = db.findById('projects', projectId);
  if (!project) { throw Errors.notFound('Project'); }

  if (project.visibility === 'private' && !isMember(project, requestingUserId)) {
    throw Errors.forbidden('You do not have access to this project');
  }

  return project.members.map((member) => {
    const user = db.findById('users', member.userId);
    return {
      ...member,
      user: user ? {
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        avatarUrl: user.avatarUrl,
      } : null,
    };
  });
}

/**
 * Enrich a project entity with computed fields.
 *
 * @param {Object} project - Project entity
 * @returns {Object} Enriched project
 */
function enrichProject(project) {
  return {
    ...project,
    memberCount: project.members.length,
    completionPercentage: project.taskCount > 0
      ? Math.round((project.completedTaskCount / project.taskCount) * 100)
      : 0,
  };
}

module.exports = {
  createNewProject,
  getProjectById,
  getAllProjects,
  updateProject,
  deleteProject,
  addProjectMember,
  removeProjectMember,
  getProjectMembers,
  enrichProject,
};
