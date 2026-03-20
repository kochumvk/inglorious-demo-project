'use strict';

/**
 * Inglorious Demo Project — Task Service
 *
 * Business logic for task lifecycle: creation, updates, assignments,
 * status transitions, and queries.
 */

const db = require('../config/database');
const {
  createTask,
  validateCreateInput,
  validateUpdateInput,
  applyStatusTransition,
  isOverdue,
  TASK_STATUS,
} = require('../models/Task');
const { isMember } = require('../models/Project');
const { queryCollection, parsePaginationParams, parseSortParams } = require('../utils/pagination');
const { omit } = require('../utils/helpers');
const logger = require('../utils/logger');
const { Errors } = require('../middleware/errorHandler');
const notificationService = require('./notificationService');

/**
 * Create a new task.
 *
 * @param {Object} input - Task creation data
 * @param {string} createdBy - ID of the user creating the task
 * @returns {Object} Created task entity
 * @throws {AppError} If validation fails or project not found
 */
function createNewTask(input, createdBy) {
  const validation = validateCreateInput(input);
  if (!validation.valid) {
    throw Errors.validationError(validation.errors);
  }

  const project = db.findById('projects', input.projectId);
  if (!project) {
    throw Errors.notFound('Project');
  }

  if (!isMember(project, createdBy)) {
    throw Errors.forbidden('You must be a project member to create tasks');
  }

  if (input.assigneeId) {
    const assignee = db.findById('users', input.assigneeId);
    if (!assignee) {
      throw Errors.notFound('Assignee user');
    }
    if (!isMember(project, input.assigneeId)) {
      throw Errors.badRequest('Assignee must be a member of the project');
    }
  }

  const task = createTask({ ...input, createdBy });
  const saved = db.create('tasks', task);

  // Update project task count
  db.update('projects', project.id, {
    taskCount: (project.taskCount || 0) + 1,
  });

  logger.info('Task created', { taskId: saved.id, projectId: input.projectId, createdBy });

  // Notify assignee if set
  if (saved.assigneeId && saved.assigneeId !== createdBy) {
    notificationService.notifyTaskAssigned(saved, createdBy).catch((err) => {
      logger.error('Failed to send task assignment notification', { error: err.message });
    });
  }

  return saved;
}

/**
 * Get a task by ID.
 *
 * @param {string} taskId - Task ID
 * @param {string} requestingUserId - User requesting the task
 * @returns {Object} Task entity with computed fields
 * @throws {AppError} If task not found or user unauthorized
 */
function getTaskById(taskId, requestingUserId) {
  const task = db.findById('tasks', taskId);
  if (!task) {
    throw Errors.notFound('Task');
  }

  // Check project membership
  const project = db.findById('projects', task.projectId);
  if (!project || !isMember(project, requestingUserId)) {
    throw Errors.forbidden('You do not have access to this task');
  }

  return enrichTask(task);
}

/**
 * Get all tasks with filtering, sorting, and pagination.
 *
 * @param {Object} query - Query parameters
 * @param {string} requestingUserId - User making the request
 * @returns {Object} Paginated task list
 */
function getAllTasks(query = {}, requestingUserId) {
  const { page, limit } = parsePaginationParams(query);
  const { sortBy, order } = parseSortParams(
    query,
    ['title', 'status', 'priority', 'dueDate', 'createdAt', 'updatedAt'],
    'createdAt',
    'desc',
  );

  // Get all projects the user is a member of
  const userProjects = db.findMany('projects', (p) =>
    p.members.some((m) => m.userId === requestingUserId),
  );
  const userProjectIds = new Set(userProjects.map((p) => p.id));

  // Build filter
  const filter = (task) => {
    if (!userProjectIds.has(task.projectId)) { return false; }
    if (query.projectId && task.projectId !== query.projectId) { return false; }
    if (query.status && task.status !== query.status) { return false; }
    if (query.priority && task.priority !== query.priority) { return false; }
    if (query.assigneeId && task.assigneeId !== query.assigneeId) { return false; }
    if (query.assignedToMe && task.assigneeId !== requestingUserId) { return false; }
    if (query.createdByMe && task.createdBy !== requestingUserId) { return false; }
    if (query.overdue) {
      if (!isOverdue(task)) { return false; }
    }
    return true;
  };

  const allTasks = db.findMany('tasks').map(enrichTask);

  return queryCollection(allTasks, {
    filter,
    search: query.search,
    searchFields: ['title', 'description'],
    sortBy,
    order,
    page,
    limit,
  });
}

/**
 * Update a task.
 *
 * @param {string} taskId - Task ID
 * @param {Object} updates - Fields to update
 * @param {string} requestingUserId - User making the update
 * @returns {Object} Updated task entity
 * @throws {AppError} If task not found, unauthorized, or validation fails
 */
function updateTask(taskId, updates, requestingUserId) {
  const task = db.findById('tasks', taskId);
  if (!task) {
    throw Errors.notFound('Task');
  }

  const project = db.findById('projects', task.projectId);
  if (!project || !isMember(project, requestingUserId)) {
    throw Errors.forbidden('You do not have access to this task');
  }

  const validation = validateUpdateInput(updates);
  if (!validation.valid) {
    throw Errors.validationError(validation.errors);
  }

  // Validate assignee if changing
  if (updates.assigneeId !== undefined && updates.assigneeId !== null) {
    const assignee = db.findById('users', updates.assigneeId);
    if (!assignee) {
      throw Errors.notFound('Assignee user');
    }
    if (!isMember(project, updates.assigneeId)) {
      throw Errors.badRequest('Assignee must be a project member');
    }
  }

  const safeUpdates = omit(updates, ['id', 'projectId', 'createdBy', 'createdAt', 'status']);
  const updated = db.update('tasks', taskId, safeUpdates);

  logger.info('Task updated', { taskId, updatedBy: requestingUserId });

  // Notify new assignee
  if (updates.assigneeId && updates.assigneeId !== task.assigneeId && updates.assigneeId !== requestingUserId) {
    notificationService.notifyTaskAssigned(updated, requestingUserId).catch((err) => {
      logger.error('Failed to send assignment notification', { error: err.message });
    });
  }

  return enrichTask(updated);
}

/**
 * Update a task's status (with transition validation).
 *
 * @param {string} taskId - Task ID
 * @param {string} newStatus - New status value
 * @param {string} requestingUserId - User making the update
 * @returns {Object} Updated task entity
 * @throws {AppError} If transition is invalid or unauthorized
 */
function updateTaskStatus(taskId, newStatus, requestingUserId) {
  const task = db.findById('tasks', taskId);
  if (!task) {
    throw Errors.notFound('Task');
  }

  const project = db.findById('projects', task.projectId);
  if (!project || !isMember(project, requestingUserId)) {
    throw Errors.forbidden('You do not have access to this task');
  }

  const statusUpdates = applyStatusTransition(task, newStatus);
  const updated = db.update('tasks', taskId, statusUpdates);

  // Update project completed task count
  if (newStatus === TASK_STATUS.DONE && task.status !== TASK_STATUS.DONE) {
    db.update('projects', project.id, {
      completedTaskCount: (project.completedTaskCount || 0) + 1,
    });
  } else if (task.status === TASK_STATUS.DONE && newStatus !== TASK_STATUS.DONE) {
    db.update('projects', project.id, {
      completedTaskCount: Math.max(0, (project.completedTaskCount || 1) - 1),
    });
  }

  logger.info('Task status updated', {
    taskId,
    from: task.status,
    to: newStatus,
    updatedBy: requestingUserId,
  });

  return enrichTask(updated);
}

/**
 * Assign a task to a user.
 *
 * @param {string} taskId - Task ID
 * @param {string} assigneeId - User ID to assign
 * @param {string} requestingUserId - User making the assignment
 * @returns {Object} Updated task entity
 */
function assignTask(taskId, assigneeId, requestingUserId) {
  const task = db.findById('tasks', taskId);
  if (!task) { throw Errors.notFound('Task'); }

  const project = db.findById('projects', task.projectId);
  if (!project || !isMember(project, requestingUserId)) {
    throw Errors.forbidden('You do not have access to this task');
  }

  if (assigneeId !== null) {
    const assignee = db.findById('users', assigneeId);
    if (!assignee) { throw Errors.notFound('Assignee user'); }
    if (!isMember(project, assigneeId)) {
      throw Errors.badRequest('Assignee must be a project member');
    }
  }

  const updated = db.update('tasks', taskId, { assigneeId });
  logger.info('Task assigned', { taskId, assigneeId, by: requestingUserId });
  return enrichTask(updated);
}

/**
 * Delete a task.
 *
 * @param {string} taskId - Task ID
 * @param {string} requestingUserId - User making the deletion
 * @returns {void}
 */
function deleteTask(taskId, requestingUserId) {
  const task = db.findById('tasks', taskId);
  if (!task) { throw Errors.notFound('Task'); }

  const project = db.findById('projects', task.projectId);
  if (!project || !isMember(project, requestingUserId)) {
    throw Errors.forbidden('You do not have access to this task');
  }

  db.delete('tasks', taskId);

  // Delete associated comments
  const comments = db.findMany('comments', (c) => c.taskId === taskId);
  comments.forEach((c) => db.delete('comments', c.id));

  logger.info('Task deleted', { taskId, deletedBy: requestingUserId });
}

/**
 * Get tasks for a specific project.
 *
 * @param {string} projectId - Project ID
 * @param {Object} query - Query parameters
 * @param {string} requestingUserId - Requesting user
 * @returns {Object} Paginated tasks
 */
function getProjectTasks(projectId, query = {}, requestingUserId) {
  const project = db.findById('projects', projectId);
  if (!project) { throw Errors.notFound('Project'); }

  if (!isMember(project, requestingUserId)) {
    throw Errors.forbidden('You are not a member of this project');
  }

  return getAllTasks({ ...query, projectId }, requestingUserId);
}

/**
 * Enrich a task entity with computed fields.
 *
 * @param {Object} task - Task entity
 * @returns {Object} Enriched task
 */
function enrichTask(task) {
  return {
    ...task,
    isOverdue: isOverdue(task),
    commentCount: db.count('comments', (c) => c.taskId === task.id && !c.isDeleted),
  };
}

module.exports = {
  createNewTask,
  getTaskById,
  getAllTasks,
  updateTask,
  updateTaskStatus,
  assignTask,
  deleteTask,
  getProjectTasks,
  enrichTask,
};
