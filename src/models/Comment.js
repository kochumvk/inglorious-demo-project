'use strict';

/**
 * Inglorious Demo Project — Comment Model
 *
 * Defines the Comment entity. Comments belong to tasks and are authored by users.
 * Supports editing history and soft deletion.
 */

const { v4: uuidv4 } = require('uuid');

/**
 * Create a new Comment entity object.
 *
 * @param {Object} data - Comment data
 * @param {string} [data.id] - UUID (generated if omitted)
 * @param {string} data.taskId - ID of the parent task
 * @param {string} data.authorId - ID of the user who wrote the comment
 * @param {string} data.body - Comment body (markdown)
 * @param {string[]} [data.mentions] - Array of user IDs mentioned in the comment
 * @param {string[]} [data.attachments] - Array of attachment URLs
 * @returns {Object} Comment entity
 */
function createComment(data) {
  const now = new Date().toISOString();
  return {
    id: data.id || uuidv4(),
    taskId: data.taskId,
    authorId: data.authorId,
    body: data.body.trim(),
    mentions: data.mentions || [],
    attachments: data.attachments || [],
    editHistory: [],
    isDeleted: false,
    deletedAt: null,
    createdAt: data.createdAt || now,
    updatedAt: now,
  };
}

/**
 * Apply an edit to a comment, preserving the previous version in editHistory.
 *
 * @param {Object} comment - Comment entity
 * @param {string} newBody - Updated comment body
 * @param {string[]} [newMentions] - Updated mentions array
 * @returns {Object} Partial update object to apply
 */
function applyEdit(comment, newBody, newMentions) {
  const now = new Date().toISOString();
  const historyEntry = {
    body: comment.body,
    mentions: [...comment.mentions],
    editedAt: now,
  };
  return {
    body: newBody.trim(),
    mentions: newMentions !== undefined ? newMentions : comment.mentions,
    editHistory: [...comment.editHistory, historyEntry],
    updatedAt: now,
  };
}

/**
 * Mark a comment as deleted (soft delete).
 *
 * @param {Object} comment - Comment entity (unused, for consistency)
 * @returns {Object} Partial update object to apply
 */
function softDelete(_comment) {
  const now = new Date().toISOString();
  return {
    isDeleted: true,
    deletedAt: now,
    body: '[Comment deleted]',
    updatedAt: now,
  };
}

/**
 * Validate comment creation input.
 *
 * @param {Object} data - Raw comment input
 * @returns {{ valid: boolean, errors: string[] }}
 */
function validateCreateInput(data) {
  const errors = [];

  if (!data.body || typeof data.body !== 'string' || !data.body.trim()) {
    errors.push('Comment body is required');
  } else if (data.body.trim().length > 10000) {
    errors.push('Comment body must not exceed 10,000 characters');
  }

  if (!data.taskId) {
    errors.push('Task ID is required');
  }

  if (data.mentions && !Array.isArray(data.mentions)) {
    errors.push('Mentions must be an array of user IDs');
  }

  if (data.attachments && !Array.isArray(data.attachments)) {
    errors.push('Attachments must be an array of URLs');
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Validate comment update input.
 *
 * @param {Object} data - Raw update input
 * @returns {{ valid: boolean, errors: string[] }}
 */
function validateUpdateInput(data) {
  const errors = [];

  if (data.body !== undefined) {
    if (!data.body || !data.body.trim()) {
      errors.push('Comment body cannot be empty');
    } else if (data.body.trim().length > 10000) {
      errors.push('Comment body must not exceed 10,000 characters');
    }
  }

  if (data.mentions !== undefined && !Array.isArray(data.mentions)) {
    errors.push('Mentions must be an array of user IDs');
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Return a safe public view of a comment.
 * Hides deleted content details from non-admins.
 *
 * @param {Object} comment - Comment entity
 * @param {boolean} [showDeletedContent=false] - Whether to show original deleted content
 * @returns {Object} Public comment object
 */
function toPublicComment(comment, showDeletedContent = false) {
  if (comment.isDeleted && !showDeletedContent) {
    return {
      id: comment.id,
      taskId: comment.taskId,
      authorId: comment.authorId,
      body: '[Comment deleted]',
      mentions: [],
      attachments: [],
      editHistory: [],
      isDeleted: true,
      deletedAt: comment.deletedAt,
      createdAt: comment.createdAt,
      updatedAt: comment.updatedAt,
    };
  }
  return { ...comment };
}

module.exports = {
  createComment,
  applyEdit,
  softDelete,
  validateCreateInput,
  validateUpdateInput,
  toPublicComment,
};
