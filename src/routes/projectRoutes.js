'use strict';

/**
 * Inglorious Demo Project — Project Routes
 */

const { Router } = require('express');
const projectController = require('../controllers/projectController');
const taskController = require('../controllers/taskController');
const { authenticate } = require('../middleware/auth');
const { validators, handleValidationErrors, body, param } = require('../middleware/validator');

const router = Router();

router.use(authenticate);

router.get('/', projectController.listProjects);

router.post(
  '/',
  validators.createProject,
  handleValidationErrors,
  projectController.createProject,
);

router.get(
  '/:id',
  validators.uuidParam('id'),
  handleValidationErrors,
  projectController.getProject,
);

router.put(
  '/:id',
  validators.uuidParam('id'),
  handleValidationErrors,
  projectController.updateProject,
);

router.delete(
  '/:id',
  validators.uuidParam('id'),
  handleValidationErrors,
  projectController.deleteProject,
);

// ─── Member Sub-routes ────────────────────────────────────────────────────────

router.get(
  '/:id/members',
  validators.uuidParam('id'),
  handleValidationErrors,
  projectController.listMembers,
);

router.post(
  '/:id/members',
  validators.uuidParam('id'),
  [
    body('userId').isUUID(4).withMessage('User ID must be a valid UUID'),
    body('role')
      .optional()
      .isIn(['owner', 'admin', 'member', 'viewer'])
      .withMessage('Role must be one of: owner, admin, member, viewer'),
  ],
  handleValidationErrors,
  projectController.addMember,
);

router.delete(
  '/:id/members/:userId',
  validators.uuidParam('id'),
  validators.uuidParam('userId'),
  handleValidationErrors,
  projectController.removeMember,
);

// ─── Project Tasks Sub-route ──────────────────────────────────────────────────

router.get(
  '/:projectId/tasks',
  param('projectId').isUUID(4).withMessage('Project ID must be a valid UUID'),
  handleValidationErrors,
  taskController.listProjectTasks,
);

module.exports = router;
