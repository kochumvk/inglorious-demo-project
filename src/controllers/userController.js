'use strict';

/**
 * Inglorious Demo Project — User Controller
 *
 * Handles HTTP requests for user-related endpoints. Delegates all
 * business logic to the user service and formats the response.
 */

const userService = require('../services/userService');
const { revokeToken } = require('../middleware/auth');
const logger = require('../utils/logger');

/**
 * POST /api/auth/register
 * Register a new user account.
 */
async function register(req, res, next) {
  try {
    const result = await userService.register(req.body);
    res.status(201).json({
      success: true,
      message: 'Account created successfully',
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/auth/login
 * Authenticate and return tokens.
 */
async function login(req, res, next) {
  try {
    const { email, password } = req.body;
    const result = await userService.login(email, password);
    res.status(200).json({
      success: true,
      message: 'Login successful',
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/auth/logout
 * Revoke the current access token.
 */
function logout(req, res) {
  if (req.token) {
    revokeToken(req.token);
  }
  res.status(200).json({
    success: true,
    message: 'Logged out successfully',
  });
}

/**
 * GET /api/users
 * List all users (admin only).
 */
function listUsers(req, res, next) {
  try {
    const result = userService.getAllUsers(req.query);
    res.status(200).json({
      success: true,
      ...result,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/users/:id
 * Get a user by ID.
 */
function getUser(req, res, next) {
  try {
    const user = userService.getUserById(req.params.id);
    res.status(200).json({
      success: true,
      data: user,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/users/me
 * Get the currently authenticated user's profile.
 */
function getMe(req, res, next) {
  try {
    const user = userService.getUserById(req.user.sub);
    res.status(200).json({
      success: true,
      data: user,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * PUT /api/users/:id
 * Update a user's profile.
 */
async function updateUser(req, res, next) {
  try {
    const user = await userService.updateUser(
      req.params.id,
      req.body,
      req.user.sub,
      req.user.role,
    );
    res.status(200).json({
      success: true,
      message: 'User updated successfully',
      data: user,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/users/me/change-password
 * Change the current user's password.
 */
async function changePassword(req, res, next) {
  try {
    const { currentPassword, newPassword } = req.body;
    await userService.changePassword(req.user.sub, currentPassword, newPassword);
    res.status(200).json({
      success: true,
      message: 'Password changed successfully',
    });
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/users/:id
 * Delete a user account.
 */
function deleteUser(req, res, next) {
  try {
    userService.deleteUser(req.params.id, req.user.sub, req.user.role);
    res.status(200).json({
      success: true,
      message: 'User deleted successfully',
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  register,
  login,
  logout,
  listUsers,
  getUser,
  getMe,
  updateUser,
  changePassword,
  deleteUser,
};
