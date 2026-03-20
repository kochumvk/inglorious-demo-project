'use strict';

/**
 * Inglorious Demo Project — Notification Service
 *
 * Manages in-app notifications and triggers email notifications when
 * relevant events occur (task assigned, commented on, etc.).
 */

const db = require('../config/database');
const emailService = require('./emailService');
const logger = require('../utils/logger');

/**
 * Notification types.
 */
const NOTIFICATION_TYPES = Object.freeze({
  TASK_ASSIGNED: 'task_assigned',
  TASK_COMMENTED: 'task_commented',
  TASK_STATUS_CHANGED: 'task_status_changed',
  TASK_OVERDUE: 'task_overdue',
  TASK_DUE_SOON: 'task_due_soon',
  PROJECT_INVITATION: 'project_invitation',
  MENTION: 'mention',
});

/**
 * Create an in-app notification.
 *
 * @param {Object} options - Notification options
 * @param {string} options.userId - Recipient user ID
 * @param {string} options.type - Notification type
 * @param {string} options.title - Notification title
 * @param {string} options.message - Notification message
 * @param {Object} [options.meta] - Additional metadata
 * @returns {Object} Created notification
 */
function createNotification({ userId, type, title, message, meta = {} }) {
  const notification = {
    id: require('uuid').v4(),
    userId,
    type,
    title,
    message,
    meta,
    read: false,
    readAt: null,
    createdAt: new Date().toISOString(),
  };
  return db.create('notifications', notification);
}

/**
 * Get all notifications for a user.
 *
 * @param {string} userId - User ID
 * @param {Object} [options] - Options
 * @param {boolean} [options.unreadOnly] - Only return unread notifications
 * @param {number} [options.limit] - Maximum number to return
 * @returns {Object[]} Notifications sorted by createdAt descending
 */
function getUserNotifications(userId, options = {}) {
  const { unreadOnly = false, limit = 50 } = options;

  let notifications = db.findMany('notifications', (n) => {
    if (n.userId !== userId) { return false; }
    if (unreadOnly && n.read) { return false; }
    return true;
  });

  // Sort newest first
  notifications.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  return notifications.slice(0, limit);
}

/**
 * Mark a notification as read.
 *
 * @param {string} notificationId - Notification ID
 * @param {string} userId - User ID (for ownership verification)
 * @returns {Object|null} Updated notification
 */
function markAsRead(notificationId, userId) {
  const notification = db.findById('notifications', notificationId);
  if (!notification || notification.userId !== userId) { return null; }

  return db.update('notifications', notificationId, {
    read: true,
    readAt: new Date().toISOString(),
  });
}

/**
 * Mark all notifications for a user as read.
 *
 * @param {string} userId - User ID
 * @returns {number} Number of notifications marked as read
 */
function markAllAsRead(userId) {
  const notifications = db.findMany('notifications', (n) => n.userId === userId && !n.read);
  notifications.forEach((n) => {
    db.update('notifications', n.id, {
      read: true,
      readAt: new Date().toISOString(),
    });
  });
  return notifications.length;
}

/**
 * Get unread notification count for a user.
 *
 * @param {string} userId - User ID
 * @returns {number} Unread count
 */
function getUnreadCount(userId) {
  return db.count('notifications', (n) => n.userId === userId && !n.read);
}

/**
 * Delete old notifications for a user (older than 30 days).
 *
 * @param {string} userId - User ID
 * @returns {number} Number deleted
 */
function cleanupOldNotifications(userId) {
  const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const old = db.findMany('notifications', (n) => n.userId === userId && n.createdAt < cutoff);
  old.forEach((n) => db.delete('notifications', n.id));
  return old.length;
}

// ─── Event-Triggered Notifications ─────────────────────────────────────────────

/**
 * Notify the assignee when a task is assigned to them.
 *
 * @param {Object} task - Task entity
 * @param {string} assignedById - ID of the user who made the assignment
 * @returns {Promise<void>}
 */
async function notifyTaskAssigned(task, assignedById) {
  if (!task.assigneeId || task.assigneeId === assignedById) { return; }

  const assignee = db.findById('users', task.assigneeId);
  const assignedBy = db.findById('users', assignedById);
  const project = db.findById('projects', task.projectId);

  if (!assignee) { return; }

  const assignedByName = assignedBy
    ? `${assignedBy.firstName} ${assignedBy.lastName}`
    : 'Someone';
  const projectName = project ? project.name : 'Unknown Project';

  createNotification({
    userId: task.assigneeId,
    type: NOTIFICATION_TYPES.TASK_ASSIGNED,
    title: 'Task assigned to you',
    message: `"${task.title}" has been assigned to you in ${projectName}`,
    meta: { taskId: task.id, projectId: task.projectId, assignedById },
  });

  try {
    await emailService.sendTaskAssignedEmail(assignee, task, assignedByName, projectName);
  } catch (err) {
    logger.error('Failed to send task assignment email', { error: err.message, taskId: task.id });
  }
}

/**
 * Notify task participants when a comment is added.
 *
 * @param {Object} comment - Comment entity
 * @param {Object} task - Task entity
 * @returns {Promise<void>}
 */
async function notifyTaskCommented(comment, task) {
  const author = db.findById('users', comment.authorId);
  const authorName = author ? `${author.firstName} ${author.lastName}` : 'Someone';

  // Notify task assignee (if different from commenter)
  const recipientIds = new Set();
  if (task.assigneeId && task.assigneeId !== comment.authorId) {
    recipientIds.add(task.assigneeId);
  }
  if (task.createdBy && task.createdBy !== comment.authorId) {
    recipientIds.add(task.createdBy);
  }

  // Notify mentioned users
  (comment.mentions || []).forEach((userId) => {
    if (userId !== comment.authorId) {
      recipientIds.add(userId);
    }
  });

  for (const recipientId of recipientIds) {
    const recipient = db.findById('users', recipientId);
    if (!recipient) { continue; }

    createNotification({
      userId: recipientId,
      type: NOTIFICATION_TYPES.TASK_COMMENTED,
      title: `New comment on "${task.title}"`,
      message: `${authorName}: ${comment.body.slice(0, 100)}`,
      meta: { taskId: task.id, commentId: comment.id, authorId: comment.authorId },
    });

    try {
      await emailService.sendCommentNotificationEmail(recipient, task, comment, authorName);
    } catch (err) {
      logger.error('Failed to send comment notification email', { error: err.message });
    }
  }
}

/**
 * Notify the task assignee when a task status changes.
 *
 * @param {Object} task - Updated task entity
 * @param {string} previousStatus - Previous status
 * @param {string} changedById - User who changed the status
 * @returns {void}
 */
function notifyTaskStatusChanged(task, previousStatus, changedById) {
  if (!task.assigneeId || task.assigneeId === changedById) { return; }

  createNotification({
    userId: task.assigneeId,
    type: NOTIFICATION_TYPES.TASK_STATUS_CHANGED,
    title: 'Task status updated',
    message: `"${task.title}" status changed: ${previousStatus} → ${task.status}`,
    meta: { taskId: task.id, previousStatus, newStatus: task.status, changedById },
  });
}

module.exports = {
  NOTIFICATION_TYPES,
  createNotification,
  getUserNotifications,
  markAsRead,
  markAllAsRead,
  getUnreadCount,
  cleanupOldNotifications,
  notifyTaskAssigned,
  notifyTaskCommented,
  notifyTaskStatusChanged,
};
