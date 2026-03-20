'use strict';

/**
 * Inglorious Demo Project — Project Controller
 *
 * Handles HTTP requests for project-related endpoints.
 */

const projectService = require('../services/projectService');

/**
 * POST /api/projects
 * Create a new project.
 */
function createProject(req, res, next) {
  try {
    const project = projectService.createNewProject(req.body, req.user.sub);
    res.status(201).json({
      success: true,
      message: 'Project created successfully',
      data: project,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/projects
 * List all accessible projects.
 */
function listProjects(req, res, next) {
  try {
    const result = projectService.getAllProjects(req.query, req.user.sub);
    res.status(200).json({
      success: true,
      ...result,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/projects/:id
 * Get a project by ID.
 */
function getProject(req, res, next) {
  try {
    const project = projectService.getProjectById(req.params.id, req.user.sub);
    res.status(200).json({
      success: true,
      data: project,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * PUT /api/projects/:id
 * Update a project.
 */
function updateProject(req, res, next) {
  try {
    const project = projectService.updateProject(req.params.id, req.body, req.user.sub);
    res.status(200).json({
      success: true,
      message: 'Project updated successfully',
      data: project,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/projects/:id
 * Delete a project.
 */
function deleteProject(req, res, next) {
  try {
    projectService.deleteProject(req.params.id, req.user.sub);
    res.status(200).json({
      success: true,
      message: 'Project deleted successfully',
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/projects/:id/members
 * List project members.
 */
function listMembers(req, res, next) {
  try {
    const members = projectService.getProjectMembers(req.params.id, req.user.sub);
    res.status(200).json({
      success: true,
      data: members,
      total: members.length,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/projects/:id/members
 * Add a member to a project.
 */
function addMember(req, res, next) {
  try {
    const { userId, role } = req.body;
    const members = projectService.addProjectMember(req.params.id, userId, role, req.user.sub);
    res.status(201).json({
      success: true,
      message: 'Member added successfully',
      data: members,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/projects/:id/members/:userId
 * Remove a member from a project.
 */
function removeMember(req, res, next) {
  try {
    const members = projectService.removeProjectMember(
      req.params.id,
      req.params.userId,
      req.user.sub,
    );
    res.status(200).json({
      success: true,
      message: 'Member removed successfully',
      data: members,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  createProject,
  listProjects,
  getProject,
  updateProject,
  deleteProject,
  listMembers,
  addMember,
  removeMember,
};
