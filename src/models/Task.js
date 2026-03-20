'use strict';

/**
 * Inglorious Demo Project — Task Model
 *
 * Defines the Task entity: the core unit of work in the application.
 * Tasks belong to projects, can be assigned to users, have statuses,
 * priorities, labels, and due dates.
 */

const { v4: uuidv4 } = require('uuid');

/**
 * Task status values (also defines valid state transitions).
 */
const TASK_STATUS = Object.freeze({
  BACKLOG: 'backlog',
  TODO: 'todo',
  IN_PROGRESS: 'in_progress',
  IN_REVIEW: 'in_review',
  DONE: 'done',
  CANCELLED: 'cancelled',
});

/**
 * Task priority values.
 */
const TASK_PRIORITY = Object.freeze({
  CRITICAL: 'critical',
  HIGH: 'high',
  MEDIUM: 'medium',
  LOW: 'low',
});

/**
 * Valid status transitions (from → set of valid 'to' values).
 */
const VALID_TRANSITIONS = Object.freeze({
  [TASK_STATUS.BACKLOG]: new Set([TASK_STATUS.TODO, TASK_STATUS.CANCELLED]),
  [TASK_STATUS.TODO]: new Set([TASK_STATUS.IN_PROGRESS, TASK_STATUS.BACKLOG, TASK_STATUS.CANCELLED]),
  [TASK_STATUS.IN_PROGRESS]: new Set([TASK_STATUS.IN_REVIEW, TASK_STATUS.TODO, TASK_STATUS.CANCELLED]),
  [TASK_STATUS.IN_REVIEW]: new Set([TASK_STATUS.DONE, TASK_STATUS.IN_PROGRESS, TASK_STATUS.CANCELLED]),
  [TASK_STATUS.DONE]: new Set([TASK_STATUS.IN_PROGRESS]),
  [TASK_STATUS.CANCELLED]: new Set([TASK_STATUS.BACKLOG]),
});

/**
 * Create a new Task entity object.
 *
 * @param {Object} data - Task data
 * @param {string} [data.id] - UUID (generated if omitted)
 * @param {string} data.title - Task title
 * @param {string} [data.description] - Task description (markdown)
 * @param {string} data.projectId - ID of the parent project
 * @param {string} data.createdBy - ID of the user who created the task
 * @param {string} [data.assigneeId] - ID of the assigned user
 * @param {string} [data.status] - Task status (defaults to 'todo')
 * @param {string} [data.priority] - Task priority (defaults to 'medium')
 * @param {string[]} [data.labels] - Array of label strings
 * @param {string} [data.dueDate] - ISO date string for due date
 * @param {number} [data.estimateHours] - Estimated hours to complete
 * @param {number} [data.actualHours] - Actual hours spent
 * @param {string[]} [data.dependsOn] - IDs of tasks this task depends on
 * @param {string} [data.parentTaskId] - ID of parent task (for subtasks)
 * @returns {Object} Task entity
 */
function createTask(data) {
  const now = new Date().toISOString();
  return {
    id: data.id || uuidv4(),
    title: data.title.trim(),
    description: data.description || null,
    projectId: data.projectId,
    createdBy: data.createdBy,
    assigneeId: data.assigneeId || null,
    status: data.status || TASK_STATUS.TODO,
    priority: data.priority || TASK_PRIORITY.MEDIUM,
    labels: data.labels || [],
    dueDate: data.dueDate || null,
    estimateHours: data.estimateHours || null,
    actualHours: data.actualHours || 0,
    dependsOn: data.dependsOn || [],
    parentTaskId: data.parentTaskId || null,
    completedAt: data.completedAt || null,
    cancelledAt: data.cancelledAt || null,
    createdAt: data.createdAt || now,
    updatedAt: now,
  };
}

/**
 * Check whether a status transition is valid.
 *
 * @param {string} fromStatus - Current task status
 * @param {string} toStatus - Desired new status
 * @returns {boolean} True if the transition is allowed
 */
function isValidTransition(fromStatus, toStatus) {
  const allowed = VALID_TRANSITIONS[fromStatus];
  return allowed ? allowed.has(toStatus) : false;
}

/**
 * Apply a status transition to a task, returning updates to apply.
 * Throws if the transition is invalid.
 *
 * @param {Object} task - Current task entity
 * @param {string} newStatus - Desired new status
 * @returns {Object} Partial update object to merge into the task
 * @throws {Error} If the transition is not valid
 */
function applyStatusTransition(task, newStatus) {
  if (!isValidTransition(task.status, newStatus)) {
    throw new Error(
      `Invalid status transition: ${task.status} → ${newStatus}. ` +
      `Allowed transitions from ${task.status}: ${[...VALID_TRANSITIONS[task.status]].join(', ')}`,
    );
  }

  const updates = { status: newStatus };
  const now = new Date().toISOString();

  if (newStatus === TASK_STATUS.DONE) {
    updates.completedAt = now;
  }
  if (newStatus === TASK_STATUS.CANCELLED) {
    updates.cancelledAt = now;
  }
  if (newStatus === TASK_STATUS.IN_PROGRESS && task.completedAt) {
    updates.completedAt = null;
  }

  return updates;
}

/**
 * Check whether a task is overdue.
 *
 * @param {Object} task - Task entity
 * @returns {boolean} True if the task has a due date in the past and is not completed/cancelled
 */
function isOverdue(task) {
  if (!task.dueDate) { return false; }
  if (task.status === TASK_STATUS.DONE || task.status === TASK_STATUS.CANCELLED) { return false; }
  return new Date(task.dueDate) < new Date();
}

/**
 * Validate task creation input.
 *
 * @param {Object} data - Raw task input
 * @returns {{ valid: boolean, errors: string[] }} Validation result
 */
function validateCreateInput(data) {
  const errors = [];

  if (!data.title || typeof data.title !== 'string' || !data.title.trim()) {
    errors.push('Title is required');
  } else if (data.title.trim().length > 255) {
    errors.push('Title must not exceed 255 characters');
  }

  if (!data.projectId) {
    errors.push('Project ID is required');
  }

  if (data.status && !Object.values(TASK_STATUS).includes(data.status)) {
    errors.push(`Status must be one of: ${Object.values(TASK_STATUS).join(', ')}`);
  }

  if (data.priority && !Object.values(TASK_PRIORITY).includes(data.priority)) {
    errors.push(`Priority must be one of: ${Object.values(TASK_PRIORITY).join(', ')}`);
  }

  if (data.dueDate && isNaN(Date.parse(data.dueDate))) {
    errors.push('Due date must be a valid ISO date string');
  }

  if (data.estimateHours !== undefined && (
    typeof data.estimateHours !== 'number' || data.estimateHours < 0
  )) {
    errors.push('Estimate hours must be a non-negative number');
  }

  if (data.labels && !Array.isArray(data.labels)) {
    errors.push('Labels must be an array of strings');
  }

  if (data.dependsOn && !Array.isArray(data.dependsOn)) {
    errors.push('DependsOn must be an array of task IDs');
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Validate task update input.
 *
 * @param {Object} data - Raw update input
 * @returns {{ valid: boolean, errors: string[] }} Validation result
 */
function validateUpdateInput(data) {
  const errors = [];

  if (data.title !== undefined) {
    if (!data.title || !data.title.trim()) {
      errors.push('Title cannot be empty');
    } else if (data.title.trim().length > 255) {
      errors.push('Title must not exceed 255 characters');
    }
  }

  if (data.priority !== undefined && !Object.values(TASK_PRIORITY).includes(data.priority)) {
    errors.push(`Priority must be one of: ${Object.values(TASK_PRIORITY).join(', ')}`);
  }

  if (data.dueDate !== undefined && data.dueDate && isNaN(Date.parse(data.dueDate))) {
    errors.push('Due date must be a valid ISO date string');
  }

  if (data.estimateHours !== undefined && (
    typeof data.estimateHours !== 'number' || data.estimateHours < 0
  )) {
    errors.push('Estimate hours must be a non-negative number');
  }

  if (data.labels !== undefined && !Array.isArray(data.labels)) {
    errors.push('Labels must be an array of strings');
  }

  return { valid: errors.length === 0, errors };
}

module.exports = {
  TASK_STATUS,
  TASK_PRIORITY,
  VALID_TRANSITIONS,
  createTask,
  isValidTransition,
  applyStatusTransition,
  isOverdue,
  validateCreateInput,
  validateUpdateInput,
};
