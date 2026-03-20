'use strict';

/**
 * Inglorious Demo Project — Comment Controller
 *
 * Handles HTTP requests for comment-related endpoints.
 */

const db = require('../config/database');
const {
  createComment,
  applyEdit,
  softDelete,
  validateCreateInput,
  validateUpdateInput,
  toPublicComment,
} = require('../models/Comment');
const { isMember } = require('../models/Project');
const { queryCollection, parsePaginationParams } = require('../utils/pagination');
const notificationService = require('../services/notificationService');
const { Errors } = require('../middleware/errorHandler');
const logger = require('../utils/logger');

/**
 * GET /api/tasks/:taskId/comments
 * List comments for a task.
 */
function listComments(req, res, next) {
  try {
    const { taskId } = req.params;
    const task = db.findById('tasks', taskId);
    if (!task) { throw Errors.notFound('Task'); }

    const project = db.findById('projects', task.projectId);
    if (!project || !isMember(project, req.user.sub)) {
      throw Errors.forbidden('You do not have access to this task');
    }

    const { page, limit } = parsePaginationParams(req.query);
    const isAdmin = req.user.role === 'admin';
    const allComments = db.findMany('comments', (c) => c.taskId === taskId)
      .map((c) => toPublicComment(c, isAdmin))
      .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));

    const result = queryCollection(allComments, { page, limit, sortBy: 'createdAt', order: 'asc' });
    res.status(200).json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/tasks/:taskId/comments
 * Add a comment to a task.
 */
async function createCommentHandler(req, res, next) {
  try {
    const { taskId } = req.params;
    const task = db.findById('tasks', taskId);
    if (!task) { throw Errors.notFound('Task'); }

    const project = db.findById('projects', task.projectId);
    if (!project || !isMember(project, req.user.sub)) {
      throw Errors.forbidden('You do not have access to this task');
    }

    const input = { ...req.body, taskId, authorId: req.user.sub };
    const validation = validateCreateInput(input);
    if (!validation.valid) { throw Errors.validationError(validation.errors); }

    const comment = createComment(input);
    const saved = db.create('comments', comment);

    logger.info('Comment created', { commentId: saved.id, taskId, authorId: req.user.sub });

    // Async notifications
    notificationService.notifyTaskCommented(saved, task).catch((err) => {
      logger.error('Failed to send comment notification', { error: err.message });
    });

    res.status(201).json({
      success: true,
      message: 'Comment added',
      data: toPublicComment(saved),
    });
  } catch (err) {
    next(err);
  }
}

/**
 * PUT /api/comments/:id
 * Update a comment (author only).
 */
function updateComment(req, res, next) {
  try {
    const comment = db.findById('comments', req.params.id);
    if (!comment || comment.isDeleted) { throw Errors.notFound('Comment'); }

    if (comment.authorId !== req.user.sub) {
      throw Errors.forbidden('You can only edit your own comments');
    }

    const validation = validateUpdateInput(req.body);
    if (!validation.valid) { throw Errors.validationError(validation.errors); }

    const updates = applyEdit(comment, req.body.body, req.body.mentions);
    const updated = db.update('comments', comment.id, updates);

    res.status(200).json({
      success: true,
      message: 'Comment updated',
      data: toPublicComment(updated),
    });
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/comments/:id
 * Delete a comment (soft delete; author or admin).
 */
function deleteComment(req, res, next) {
  try {
    const comment = db.findById('comments', req.params.id);
    if (!comment || comment.isDeleted) { throw Errors.notFound('Comment'); }

    const isAuthor = comment.authorId === req.user.sub;
    const isAdmin = req.user.role === 'admin';
    if (!isAuthor && !isAdmin) {
      throw Errors.forbidden('You can only delete your own comments');
    }

    const updates = softDelete(comment);
    const updated = db.update('comments', comment.id, updates);

    logger.info('Comment deleted', { commentId: comment.id, by: req.user.sub });

    res.status(200).json({
      success: true,
      message: 'Comment deleted',
      data: toPublicComment(updated),
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listComments,
  createComment: createCommentHandler,
  updateComment,
  deleteComment,
};
