'use strict';

/**
 * Inglorious Demo Project — Task Routes
 */

const { Router } = require('express');
const taskController = require('../controllers/taskController');
const commentController = require('../controllers/commentController');
const { authenticate } = require('../middleware/auth');
const { validators, handleValidationErrors, body, param } = require('../middleware/validator');

const router = Router();

router.use(authenticate);

router.get('/', taskController.listTasks);

router.post(
  '/',
  validators.createTask,
  handleValidationErrors,
  taskController.createTask,
);

router.get(
  '/:id',
  validators.uuidParam('id'),
  handleValidationErrors,
  taskController.getTask,
);

router.put(
  '/:id',
  validators.uuidParam('id'),
  handleValidationErrors,
  taskController.updateTask,
);

router.patch(
  '/:id/status',
  validators.uuidParam('id'),
  validators.updateTaskStatus,
  handleValidationErrors,
  taskController.updateTaskStatus,
);

router.post(
  '/:id/assign',
  validators.uuidParam('id'),
  [
    body('assigneeId')
      .optional({ nullable: true })
      .isUUID(4)
      .withMessage('Assignee ID must be a valid UUID or null'),
  ],
  handleValidationErrors,
  taskController.assignTask,
);

router.delete(
  '/:id',
  validators.uuidParam('id'),
  handleValidationErrors,
  taskController.deleteTask,
);

// ─── Task Comments ────────────────────────────────────────────────────────────

router.get(
  '/:taskId/comments',
  param('taskId').isUUID(4).withMessage('Task ID must be a valid UUID'),
  handleValidationErrors,
  commentController.listComments,
);

router.post(
  '/:taskId/comments',
  param('taskId').isUUID(4).withMessage('Task ID must be a valid UUID'),
  validators.createComment,
  handleValidationErrors,
  commentController.createComment,
);

module.exports = router;
