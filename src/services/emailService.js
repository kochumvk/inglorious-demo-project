'use strict';

/**
 * Inglorious Demo Project — Email Service
 *
 * Provides a thin abstraction layer over the SMTP transport for sending
 * transactional emails. In this demo, emails are logged rather than
 * actually sent (no SMTP server required).
 *
 * To enable real email sending, configure SMTP credentials in .env
 * and replace the mock transport with nodemailer.
 */

const config = require('../config');
const logger = require('../utils/logger');

/**
 * Email templates registry.
 */
const EMAIL_TEMPLATES = {
  WELCOME: 'welcome',
  EMAIL_VERIFICATION: 'email_verification',
  PASSWORD_RESET: 'password_reset',
  TASK_ASSIGNED: 'task_assigned',
  TASK_COMMENT: 'task_comment',
  PROJECT_INVITATION: 'project_invitation',
  TASK_DUE_SOON: 'task_due_soon',
  TASK_OVERDUE: 'task_overdue',
};

/**
 * Generate the email content for a given template and data.
 *
 * @param {string} template - Template name from EMAIL_TEMPLATES
 * @param {Object} data - Template data
 * @returns {{ subject: string, text: string, html: string }} Email content
 */
function renderTemplate(template, data) {
  switch (template) {
    case EMAIL_TEMPLATES.WELCOME:
      return {
        subject: `Welcome to Inglorious Demo, ${data.firstName}!`,
        text: `Hi ${data.firstName},\n\nWelcome to Inglorious Demo Project! Your account has been created successfully.\n\nBest,\nThe Inglorious Team`,
        html: `<h1>Welcome, ${data.firstName}!</h1><p>Your account has been created successfully.</p>`,
      };

    case EMAIL_TEMPLATES.EMAIL_VERIFICATION:
      return {
        subject: 'Verify your email address',
        text: `Hi ${data.firstName},\n\nPlease verify your email by clicking: ${data.verificationUrl}\n\nThis link expires in 24 hours.`,
        html: `<p>Hi ${data.firstName},</p><p><a href="${data.verificationUrl}">Verify Email</a></p>`,
      };

    case EMAIL_TEMPLATES.PASSWORD_RESET:
      return {
        subject: 'Reset your password',
        text: `Hi ${data.firstName},\n\nClick to reset your password: ${data.resetUrl}\n\nThis link expires in 1 hour. If you didn't request this, ignore this email.`,
        html: `<p>Hi ${data.firstName},</p><p><a href="${data.resetUrl}">Reset Password</a></p>`,
      };

    case EMAIL_TEMPLATES.TASK_ASSIGNED:
      return {
        subject: `Task assigned to you: ${data.taskTitle}`,
        text: `Hi ${data.firstName},\n\nYou've been assigned a task: "${data.taskTitle}" in project "${data.projectName}".\n\nAssigned by: ${data.assignedBy}\nDue: ${data.dueDate || 'Not set'}\nPriority: ${data.priority}`,
        html: `<p>Hi ${data.firstName},</p><p>You have been assigned: <strong>${data.taskTitle}</strong></p>`,
      };

    case EMAIL_TEMPLATES.TASK_COMMENT:
      return {
        subject: `New comment on: ${data.taskTitle}`,
        text: `Hi ${data.firstName},\n\n${data.authorName} commented on "${data.taskTitle}":\n\n"${data.commentBody}"`,
        html: `<p>Hi ${data.firstName},</p><p><strong>${data.authorName}</strong> commented: ${data.commentBody}</p>`,
      };

    case EMAIL_TEMPLATES.PROJECT_INVITATION:
      return {
        subject: `You've been invited to project: ${data.projectName}`,
        text: `Hi ${data.firstName},\n\n${data.inviterName} has invited you to join "${data.projectName}" as ${data.role}.`,
        html: `<p>Hi ${data.firstName},</p><p>You've been invited to <strong>${data.projectName}</strong> as ${data.role}.</p>`,
      };

    case EMAIL_TEMPLATES.TASK_DUE_SOON:
      return {
        subject: `Task due soon: ${data.taskTitle}`,
        text: `Hi ${data.firstName},\n\nReminder: "${data.taskTitle}" is due ${data.dueDate}.`,
        html: `<p>Task <strong>${data.taskTitle}</strong> is due <strong>${data.dueDate}</strong>.</p>`,
      };

    case EMAIL_TEMPLATES.TASK_OVERDUE:
      return {
        subject: `Overdue task: ${data.taskTitle}`,
        text: `Hi ${data.firstName},\n\nTask "${data.taskTitle}" was due ${data.dueDate} and is now overdue.`,
        html: `<p>Task <strong>${data.taskTitle}</strong> is overdue (was due ${data.dueDate}).</p>`,
      };

    default:
      throw new Error(`Unknown email template: ${template}`);
  }
}

/**
 * Send an email.
 *
 * In demo mode, logs the email rather than sending it.
 * In a production environment, this would use nodemailer or an email API.
 *
 * @param {Object} options - Email options
 * @param {string} options.to - Recipient email address
 * @param {string} options.toName - Recipient name
 * @param {string} options.template - Template name from EMAIL_TEMPLATES
 * @param {Object} options.data - Template data
 * @returns {Promise<{ messageId: string, accepted: string[] }>}
 */
async function sendEmail({ to, toName, template, data }) {
  if (!config.features.emailNotifications) {
    logger.debug('Email notifications disabled, skipping', { to, template });
    return { messageId: 'demo-skipped', accepted: [to] };
  }

  const content = renderTemplate(template, { ...data, email: to, recipientName: toName });

  logger.info('Sending email', {
    to,
    subject: content.subject,
    template,
  });

  // Demo: simulate email sending with a short delay
  await new Promise((resolve) => setTimeout(resolve, 10));

  const messageId = `demo-${Date.now()}-${Math.random().toString(36).slice(2)}`;

  logger.info('Email sent (demo mode)', {
    messageId,
    to,
    subject: content.subject,
  });

  return { messageId, accepted: [to] };
}

/**
 * Send a welcome email to a newly registered user.
 *
 * @param {Object} user - User entity
 * @returns {Promise<Object>}
 */
async function sendWelcomeEmail(user) {
  return sendEmail({
    to: user.email,
    toName: `${user.firstName} ${user.lastName}`,
    template: EMAIL_TEMPLATES.WELCOME,
    data: { firstName: user.firstName },
  });
}

/**
 * Send a password reset email.
 *
 * @param {Object} user - User entity
 * @param {string} resetUrl - Password reset URL with token
 * @returns {Promise<Object>}
 */
async function sendPasswordResetEmail(user, resetUrl) {
  return sendEmail({
    to: user.email,
    toName: `${user.firstName} ${user.lastName}`,
    template: EMAIL_TEMPLATES.PASSWORD_RESET,
    data: { firstName: user.firstName, resetUrl },
  });
}

/**
 * Send a task assignment email.
 *
 * @param {Object} user - Assignee user entity
 * @param {Object} task - Task entity
 * @param {string} assignedByName - Name of the user who made the assignment
 * @param {string} projectName - Project name
 * @returns {Promise<Object>}
 */
async function sendTaskAssignedEmail(user, task, assignedByName, projectName) {
  return sendEmail({
    to: user.email,
    toName: `${user.firstName} ${user.lastName}`,
    template: EMAIL_TEMPLATES.TASK_ASSIGNED,
    data: {
      firstName: user.firstName,
      taskTitle: task.title,
      projectName,
      assignedBy: assignedByName,
      dueDate: task.dueDate,
      priority: task.priority,
    },
  });
}

/**
 * Send a comment notification email.
 *
 * @param {Object} user - Recipient user entity
 * @param {Object} task - Task entity
 * @param {Object} comment - Comment entity
 * @param {string} authorName - Name of the comment author
 * @returns {Promise<Object>}
 */
async function sendCommentNotificationEmail(user, task, comment, authorName) {
  return sendEmail({
    to: user.email,
    toName: `${user.firstName} ${user.lastName}`,
    template: EMAIL_TEMPLATES.TASK_COMMENT,
    data: {
      firstName: user.firstName,
      taskTitle: task.title,
      commentBody: comment.body.slice(0, 300),
      authorName,
    },
  });
}

module.exports = {
  EMAIL_TEMPLATES,
  sendEmail,
  sendWelcomeEmail,
  sendPasswordResetEmail,
  sendTaskAssignedEmail,
  sendCommentNotificationEmail,
  renderTemplate,
};
