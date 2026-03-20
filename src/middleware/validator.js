'use strict';

/**
 * Inglorious Demo Project — Request Validation Middleware
 *
 * Provides reusable validation chains using express-validator and
 * a middleware that checks the validation result and returns 422 on failure.
 */

const { validationResult, body, param, query } = require('express-validator');
const { AppError } = require('./errorHandler');

/**
 * Express middleware that checks the validation result from express-validator.
 * If any validation errors exist, returns a 422 Unprocessable Entity response.
 *
 * @param {express.Request} req
 * @param {express.Response} res
 * @param {express.NextFunction} next
 */
function handleValidationErrors(req, res, next) {
  const result = validationResult(req);
  if (!result.isEmpty()) {
    const errors = result.array().map((err) => ({
      field: err.path || err.param,
      message: err.msg,
      value: err.value,
    }));

    return res.status(422).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Validation failed',
        details: { errors },
      },
    });
  }
  next();
}

/**
 * Common validation chains for reuse across route files.
 */
const validators = {
  // ─── Pagination ────────────────────────────────────────────────────────────

  pagination: [
    query('page')
      .optional()
      .isInt({ min: 1 })
      .withMessage('Page must be a positive integer')
      .toInt(),
    query('limit')
      .optional()
      .isInt({ min: 1, max: 100 })
      .withMessage('Limit must be between 1 and 100')
      .toInt(),
  ],

  // ─── Sort ──────────────────────────────────────────────────────────────────

  sort: [
    query('order')
      .optional()
      .isIn(['asc', 'desc'])
      .withMessage('Order must be "asc" or "desc"'),
  ],

  // ─── ID params ─────────────────────────────────────────────────────────────

  uuidParam: (paramName) => [
    param(paramName)
      .isUUID(4)
      .withMessage(`${paramName} must be a valid UUID v4`),
  ],

  // ─── User ──────────────────────────────────────────────────────────────────

  createUser: [
    body('email')
      .isEmail()
      .withMessage('Must be a valid email address')
      .normalizeEmail(),
    body('password')
      .isLength({ min: 8, max: 128 })
      .withMessage('Password must be 8–128 characters'),
    body('firstName')
      .trim()
      .notEmpty()
      .withMessage('First name is required')
      .isLength({ max: 100 })
      .withMessage('First name must not exceed 100 characters'),
    body('lastName')
      .trim()
      .notEmpty()
      .withMessage('Last name is required')
      .isLength({ max: 100 })
      .withMessage('Last name must not exceed 100 characters'),
    body('role')
      .optional()
      .isIn(['admin', 'manager', 'member', 'viewer'])
      .withMessage('Role must be one of: admin, manager, member, viewer'),
    body('bio')
      .optional()
      .isLength({ max: 500 })
      .withMessage('Bio must not exceed 500 characters'),
  ],

  login: [
    body('email')
      .isEmail()
      .withMessage('Must be a valid email address')
      .normalizeEmail(),
    body('password')
      .notEmpty()
      .withMessage('Password is required'),
  ],

  updateUser: [
    body('email')
      .optional()
      .isEmail()
      .withMessage('Must be a valid email address')
      .normalizeEmail(),
    body('firstName')
      .optional()
      .trim()
      .notEmpty()
      .withMessage('First name cannot be empty')
      .isLength({ max: 100 }),
    body('lastName')
      .optional()
      .trim()
      .notEmpty()
      .withMessage('Last name cannot be empty')
      .isLength({ max: 100 }),
    body('bio')
      .optional()
      .isLength({ max: 500 })
      .withMessage('Bio must not exceed 500 characters'),
  ],

  // ─── Project ───────────────────────────────────────────────────────────────

  createProject: [
    body('name')
      .trim()
      .notEmpty()
      .withMessage('Project name is required')
      .isLength({ max: 100 })
      .withMessage('Project name must not exceed 100 characters'),
    body('description')
      .optional()
      .isLength({ max: 2000 })
      .withMessage('Description must not exceed 2000 characters'),
    body('visibility')
      .optional()
      .isIn(['public', 'private', 'internal'])
      .withMessage('Visibility must be one of: public, private, internal'),
    body('color')
      .optional()
      .matches(/^#[0-9A-Fa-f]{6}$/)
      .withMessage('Color must be a valid hex color (e.g. #6366f1)'),
    body('startDate')
      .optional()
      .isISO8601()
      .withMessage('Start date must be a valid ISO 8601 date'),
    body('endDate')
      .optional()
      .isISO8601()
      .withMessage('End date must be a valid ISO 8601 date'),
  ],

  // ─── Task ──────────────────────────────────────────────────────────────────

  createTask: [
    body('title')
      .trim()
      .notEmpty()
      .withMessage('Title is required')
      .isLength({ max: 255 })
      .withMessage('Title must not exceed 255 characters'),
    body('projectId')
      .isUUID(4)
      .withMessage('Project ID must be a valid UUID'),
    body('status')
      .optional()
      .isIn(['backlog', 'todo', 'in_progress', 'in_review', 'done', 'cancelled'])
      .withMessage('Invalid status value'),
    body('priority')
      .optional()
      .isIn(['critical', 'high', 'medium', 'low'])
      .withMessage('Priority must be one of: critical, high, medium, low'),
    body('dueDate')
      .optional()
      .isISO8601()
      .withMessage('Due date must be a valid ISO 8601 date'),
    body('estimateHours')
      .optional()
      .isFloat({ min: 0 })
      .withMessage('Estimate hours must be a non-negative number'),
    body('labels')
      .optional()
      .isArray()
      .withMessage('Labels must be an array'),
    body('assigneeId')
      .optional()
      .isUUID(4)
      .withMessage('Assignee ID must be a valid UUID'),
  ],

  updateTaskStatus: [
    body('status')
      .notEmpty()
      .withMessage('Status is required')
      .isIn(['backlog', 'todo', 'in_progress', 'in_review', 'done', 'cancelled'])
      .withMessage('Invalid status value'),
  ],

  // ─── Comment ───────────────────────────────────────────────────────────────

  createComment: [
    body('body')
      .trim()
      .notEmpty()
      .withMessage('Comment body is required')
      .isLength({ max: 10000 })
      .withMessage('Comment body must not exceed 10,000 characters'),
    body('mentions')
      .optional()
      .isArray()
      .withMessage('Mentions must be an array'),
  ],

  updateComment: [
    body('body')
      .trim()
      .notEmpty()
      .withMessage('Comment body is required')
      .isLength({ max: 10000 })
      .withMessage('Comment body must not exceed 10,000 characters'),
  ],
};

module.exports = {
  handleValidationErrors,
  validators,
  body,
  param,
  query,
};
