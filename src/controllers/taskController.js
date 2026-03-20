'use strict';

/**
 * Inglorious Demo Project — Task Controller
 *
 * Handles HTTP requests for task-related endpoints.
 */

const taskService = require('../services/taskService');

/**
 * POST /api/tasks
 * Create a new task.
 */
function createTask(req, res, next) {
  try {
    const task = taskService.createNewTask(req.body, req.user.sub);
    res.status(201).json({
      success: true,
      message: 'Task created successfully',
      data: task,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/tasks
 * List tasks accessible to the requesting user.
 */
function listTasks(req, res, next) {
  try {
    const result = taskService.getAllTasks(req.query, req.user.sub);
    res.status(200).json({
      success: true,
      ...result,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/tasks/:id
 * Get a task by ID.
 */
function getTask(req, res, next) {
  try {
    const task = taskService.getTaskById(req.params.id, req.user.sub);
    res.status(200).json({
      success: true,
      data: task,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * PUT /api/tasks/:id
 * Update a task.
 */
function updateTask(req, res, next) {
  try {
    const task = taskService.updateTask(req.params.id, req.body, req.user.sub);
    res.status(200).json({
      success: true,
      message: 'Task updated successfully',
      data: task,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * PATCH /api/tasks/:id/status
 * Update a task's status.
 */
function updateTaskStatus(req, res, next) {
  try {
    const task = taskService.updateTaskStatus(req.params.id, req.body.status, req.user.sub);
    res.status(200).json({
      success: true,
      message: 'Task status updated successfully',
      data: task,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/tasks/:id/assign
 * Assign a task to a user.
 */
function assignTask(req, res, next) {
  try {
    const task = taskService.assignTask(req.params.id, req.body.assigneeId, req.user.sub);
    res.status(200).json({
      success: true,
      message: req.body.assigneeId ? 'Task assigned successfully' : 'Task unassigned',
      data: task,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/tasks/:id
 * Delete a task.
 */
function deleteTask(req, res, next) {
  try {
    taskService.deleteTask(req.params.id, req.user.sub);
    res.status(200).json({
      success: true,
      message: 'Task deleted successfully',
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/projects/:projectId/tasks
 * List all tasks in a project.
 */
function listProjectTasks(req, res, next) {
  try {
    const result = taskService.getProjectTasks(req.params.projectId, req.query, req.user.sub);
    res.status(200).json({
      success: true,
      ...result,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  createTask,
  listTasks,
  getTask,
  updateTask,
  updateTaskStatus,
  assignTask,
  deleteTask,
  listProjectTasks,
};
