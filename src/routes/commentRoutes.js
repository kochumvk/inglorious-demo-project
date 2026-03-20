'use strict';

/**
 * Inglorious Demo Project — Comment Routes (standalone comment operations)
 */

const { Router } = require('express');
const commentController = require('../controllers/commentController');
const { authenticate } = require('../middleware/auth');
const { validators, handleValidationErrors } = require('../middleware/validator');

const router = Router();

router.use(authenticate);

router.put(
  '/:id',
  validators.uuidParam('id'),
  validators.updateComment,
  handleValidationErrors,
  commentController.updateComment,
);

router.delete(
  '/:id',
  validators.uuidParam('id'),
  handleValidationErrors,
  commentController.deleteComment,
);

module.exports = router;
