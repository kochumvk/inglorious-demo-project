'use strict';

/**
 * Inglorious Demo Project — API Router Index
 *
 * Mounts all route modules under their respective paths.
 */

const { Router } = require('express');
const userRoutes = require('./userRoutes');
const projectRoutes = require('./projectRoutes');
const taskRoutes = require('./taskRoutes');
const commentRoutes = require('./commentRoutes');

const router = Router();

router.use('/auth', userRoutes.auth);
router.use('/users', userRoutes.users);
router.use('/projects', projectRoutes);
router.use('/tasks', taskRoutes);
router.use('/comments', commentRoutes);

router.get('/', (_req, res) => {
  res.status(200).json({
    name: 'Inglorious Demo Project API',
    version: '1.0.0',
    endpoints: [
      'GET  /api/',
      'POST /api/auth/register',
      'POST /api/auth/login',
      'POST /api/auth/logout',
      'GET  /api/users',
      'GET  /api/users/me',
      'GET  /api/users/:id',
      'PUT  /api/users/:id',
      'DELETE /api/users/:id',
      'GET  /api/projects',
      'POST /api/projects',
      'GET  /api/projects/:id',
      'PUT  /api/projects/:id',
      'DELETE /api/projects/:id',
      'GET  /api/projects/:id/members',
      'POST /api/projects/:id/members',
      'DELETE /api/projects/:id/members/:userId',
      'GET  /api/projects/:id/tasks',
      'GET  /api/tasks',
      'POST /api/tasks',
      'GET  /api/tasks/:id',
      'PUT  /api/tasks/:id',
      'DELETE /api/tasks/:id',
      'PATCH /api/tasks/:id/status',
      'POST /api/tasks/:id/assign',
      'GET  /api/tasks/:taskId/comments',
      'POST /api/tasks/:taskId/comments',
      'PUT  /api/comments/:id',
      'DELETE /api/comments/:id',
    ],
  });
});

module.exports = router;
