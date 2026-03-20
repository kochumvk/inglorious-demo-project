'use strict';

const {
  TASK_STATUS,
  TASK_PRIORITY,
  createTask,
  isValidTransition,
  applyStatusTransition,
  isOverdue,
  validateCreateInput,
  validateUpdateInput,
} = require('../../../src/models/Task');

describe('Task model', () => {
  const validInput = {
    title: 'Fix the login bug',
    projectId: 'project-uuid-123',
    createdBy: 'user-uuid-456',
  };

  // ─── createTask ────────────────────────────────────────────────────────────
  describe('createTask()', () => {
    it('creates a task with required fields', () => {
      const task = createTask(validInput);
      expect(task.id).toBeDefined();
      expect(task.title).toBe('Fix the login bug');
      expect(task.projectId).toBe('project-uuid-123');
      expect(task.status).toBe(TASK_STATUS.TODO);
      expect(task.priority).toBe(TASK_PRIORITY.MEDIUM);
      expect(task.labels).toEqual([]);
      expect(task.dependsOn).toEqual([]);
    });

    it('trims whitespace from title', () => {
      const task = createTask({ ...validInput, title: '  Trimmed Title  ' });
      expect(task.title).toBe('Trimmed Title');
    });

    it('uses provided status and priority', () => {
      const task = createTask({
        ...validInput,
        status: TASK_STATUS.IN_PROGRESS,
        priority: TASK_PRIORITY.HIGH,
      });
      expect(task.status).toBe(TASK_STATUS.IN_PROGRESS);
      expect(task.priority).toBe(TASK_PRIORITY.HIGH);
    });

    it('sets timestamps', () => {
      const task = createTask(validInput);
      expect(task.createdAt).toBeDefined();
      expect(task.updatedAt).toBeDefined();
    });
  });

  // ─── isValidTransition ────────────────────────────────────────────────────
  describe('isValidTransition()', () => {
    it('allows backlog → todo', () => {
      expect(isValidTransition(TASK_STATUS.BACKLOG, TASK_STATUS.TODO)).toBe(true);
    });

    it('allows todo → in_progress', () => {
      expect(isValidTransition(TASK_STATUS.TODO, TASK_STATUS.IN_PROGRESS)).toBe(true);
    });

    it('allows in_progress → in_review', () => {
      expect(isValidTransition(TASK_STATUS.IN_PROGRESS, TASK_STATUS.IN_REVIEW)).toBe(true);
    });

    it('allows in_review → done', () => {
      expect(isValidTransition(TASK_STATUS.IN_REVIEW, TASK_STATUS.DONE)).toBe(true);
    });

    it('disallows todo → done directly', () => {
      expect(isValidTransition(TASK_STATUS.TODO, TASK_STATUS.DONE)).toBe(false);
    });

    it('disallows backlog → done directly', () => {
      expect(isValidTransition(TASK_STATUS.BACKLOG, TASK_STATUS.DONE)).toBe(false);
    });

    it('allows cancelled → backlog (reopen)', () => {
      expect(isValidTransition(TASK_STATUS.CANCELLED, TASK_STATUS.BACKLOG)).toBe(true);
    });
  });

  // ─── applyStatusTransition ────────────────────────────────────────────────
  describe('applyStatusTransition()', () => {
    it('returns correct status update', () => {
      const task = createTask({ ...validInput, status: TASK_STATUS.TODO });
      const updates = applyStatusTransition(task, TASK_STATUS.IN_PROGRESS);
      expect(updates.status).toBe(TASK_STATUS.IN_PROGRESS);
    });

    it('sets completedAt when transitioning to done', () => {
      const task = createTask({ ...validInput, status: TASK_STATUS.IN_REVIEW });
      const updates = applyStatusTransition(task, TASK_STATUS.DONE);
      expect(updates.completedAt).toBeDefined();
    });

    it('sets cancelledAt when transitioning to cancelled', () => {
      const task = createTask({ ...validInput, status: TASK_STATUS.TODO });
      const updates = applyStatusTransition(task, TASK_STATUS.CANCELLED);
      expect(updates.cancelledAt).toBeDefined();
    });

    it('throws for invalid transitions', () => {
      const task = createTask({ ...validInput, status: TASK_STATUS.TODO });
      expect(() => applyStatusTransition(task, TASK_STATUS.DONE)).toThrow();
    });

    it('clears completedAt when moving back from done', () => {
      const task = createTask({
        ...validInput,
        status: TASK_STATUS.DONE,
        completedAt: new Date().toISOString(),
      });
      const updates = applyStatusTransition(task, TASK_STATUS.IN_PROGRESS);
      expect(updates.completedAt).toBeNull();
    });
  });

  // ─── isOverdue ────────────────────────────────────────────────────────────
  describe('isOverdue()', () => {
    it('returns true for past due date on active task', () => {
      const task = createTask({
        ...validInput,
        dueDate: new Date(Date.now() - 86400000).toISOString(),
      });
      expect(isOverdue(task)).toBe(true);
    });

    it('returns false for future due date', () => {
      const task = createTask({
        ...validInput,
        dueDate: new Date(Date.now() + 86400000).toISOString(),
      });
      expect(isOverdue(task)).toBe(false);
    });

    it('returns false for task with no due date', () => {
      const task = createTask(validInput);
      expect(isOverdue(task)).toBe(false);
    });

    it('returns false for completed task', () => {
      const task = createTask({
        ...validInput,
        dueDate: new Date(Date.now() - 86400000).toISOString(),
        status: TASK_STATUS.DONE,
      });
      expect(isOverdue(task)).toBe(false);
    });

    it('returns false for cancelled task', () => {
      const task = createTask({
        ...validInput,
        dueDate: new Date(Date.now() - 86400000).toISOString(),
        status: TASK_STATUS.CANCELLED,
      });
      expect(isOverdue(task)).toBe(false);
    });
  });

  // ─── validateCreateInput ──────────────────────────────────────────────────
  describe('validateCreateInput()', () => {
    it('passes for valid input', () => {
      expect(validateCreateInput(validInput).valid).toBe(true);
    });

    it('fails for missing title', () => {
      const result = validateCreateInput({ ...validInput, title: '' });
      expect(result.valid).toBe(false);
    });

    it('fails for title too long', () => {
      const result = validateCreateInput({ ...validInput, title: 'a'.repeat(256) });
      expect(result.valid).toBe(false);
    });

    it('fails for missing projectId', () => {
      const result = validateCreateInput({ title: 'Test' });
      expect(result.valid).toBe(false);
    });

    it('fails for invalid status', () => {
      const result = validateCreateInput({ ...validInput, status: 'flying' });
      expect(result.valid).toBe(false);
    });

    it('fails for invalid priority', () => {
      const result = validateCreateInput({ ...validInput, priority: 'extreme' });
      expect(result.valid).toBe(false);
    });

    it('fails for invalid dueDate', () => {
      const result = validateCreateInput({ ...validInput, dueDate: 'not-a-date' });
      expect(result.valid).toBe(false);
    });

    it('fails for negative estimateHours', () => {
      const result = validateCreateInput({ ...validInput, estimateHours: -1 });
      expect(result.valid).toBe(false);
    });
  });

  // ─── validateUpdateInput ──────────────────────────────────────────────────
  describe('validateUpdateInput()', () => {
    it('passes for empty update', () => {
      expect(validateUpdateInput({}).valid).toBe(true);
    });

    it('passes for valid partial update', () => {
      expect(validateUpdateInput({ title: 'New Title', priority: 'high' }).valid).toBe(true);
    });

    it('fails for empty title', () => {
      expect(validateUpdateInput({ title: '' }).valid).toBe(false);
    });

    it('fails for invalid priority', () => {
      expect(validateUpdateInput({ priority: 'extreme' }).valid).toBe(false);
    });
  });
});
