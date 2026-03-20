'use strict';

/**
 * Inglorious Demo Project — User & Auth Routes
 */

const { Router } = require('express');
const userController = require('../controllers/userController');
const { authenticate, adminOnly } = require('../middleware/auth');
const { validators, handleValidationErrors } = require('../middleware/validator');

// ─── Auth Routes ──────────────────────────────────────────────────────────────

const authRouter = Router();

authRouter.post(
  '/register',
  validators.createUser,
  handleValidationErrors,
  userController.register,
);

authRouter.post(
  '/login',
  validators.login,
  handleValidationErrors,
  userController.login,
);

authRouter.post(
  '/logout',
  authenticate,
  userController.logout,
);

// ─── User Routes ──────────────────────────────────────────────────────────────

const usersRouter = Router();

usersRouter.get(
  '/',
  authenticate,
  adminOnly,
  userController.listUsers,
);

usersRouter.get(
  '/me',
  authenticate,
  userController.getMe,
);

usersRouter.post(
  '/me/change-password',
  authenticate,
  userController.changePassword,
);

usersRouter.get(
  '/:id',
  authenticate,
  validators.uuidParam('id'),
  handleValidationErrors,
  userController.getUser,
);

usersRouter.put(
  '/:id',
  authenticate,
  validators.uuidParam('id'),
  validators.updateUser,
  handleValidationErrors,
  userController.updateUser,
);

usersRouter.delete(
  '/:id',
  authenticate,
  validators.uuidParam('id'),
  handleValidationErrors,
  userController.deleteUser,
);

module.exports = {
  auth: authRouter,
  users: usersRouter,
};
