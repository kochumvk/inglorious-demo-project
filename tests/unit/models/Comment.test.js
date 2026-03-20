'use strict';

const {
  createComment,
  applyEdit,
  softDelete,
  validateCreateInput,
  validateUpdateInput,
  toPublicComment,
} = require('../../../src/models/Comment');

describe('Comment model', () => {
  const validInput = {
    taskId: 'task-uuid-123',
    authorId: 'user-uuid-456',
    body: 'This is a test comment.',
  };

  // ─── createComment ─────────────────────────────────────────────────────────
  describe('createComment()', () => {
    it('creates a comment with required fields', () => {
      const comment = createComment(validInput);
      expect(comment.id).toBeDefined();
      expect(comment.taskId).toBe('task-uuid-123');
      expect(comment.authorId).toBe('user-uuid-456');
      expect(comment.body).toBe('This is a test comment.');
      expect(comment.mentions).toEqual([]);
      expect(comment.attachments).toEqual([]);
      expect(comment.editHistory).toEqual([]);
      expect(comment.isDeleted).toBe(false);
      expect(comment.deletedAt).toBeNull();
    });

    it('trims whitespace from body', () => {
      const comment = createComment({ ...validInput, body: '  trimmed  ' });
      expect(comment.body).toBe('trimmed');
    });

    it('sets mentions and attachments from input', () => {
      const comment = createComment({
        ...validInput,
        mentions: ['user-1', 'user-2'],
        attachments: ['https://example.com/file.pdf'],
      });
      expect(comment.mentions).toEqual(['user-1', 'user-2']);
      expect(comment.attachments).toHaveLength(1);
    });
  });

  // ─── applyEdit ─────────────────────────────────────────────────────────────
  describe('applyEdit()', () => {
    it('returns updated body and adds to editHistory', () => {
      const comment = createComment(validInput);
      const updates = applyEdit(comment, 'Updated body text');
      expect(updates.body).toBe('Updated body text');
      expect(updates.editHistory).toHaveLength(1);
      expect(updates.editHistory[0].body).toBe(validInput.body);
    });

    it('preserves previous edits in history', () => {
      const comment = createComment(validInput);
      const firstEdit = applyEdit(comment, 'First edit');
      const commentAfterFirst = { ...comment, ...firstEdit };
      const secondEdit = applyEdit(commentAfterFirst, 'Second edit');
      expect(secondEdit.editHistory).toHaveLength(2);
    });

    it('updates mentions when provided', () => {
      const comment = createComment(validInput);
      const updates = applyEdit(comment, 'New body', ['user-mentioned']);
      expect(updates.mentions).toEqual(['user-mentioned']);
    });

    it('preserves existing mentions when not provided', () => {
      const comment = createComment({ ...validInput, mentions: ['user-1'] });
      const updates = applyEdit(comment, 'New body');
      expect(updates.mentions).toEqual(['user-1']);
    });

    it('sets updatedAt', () => {
      const comment = createComment(validInput);
      const updates = applyEdit(comment, 'Updated');
      expect(updates.updatedAt).toBeDefined();
    });
  });

  // ─── softDelete ────────────────────────────────────────────────────────────
  describe('softDelete()', () => {
    it('marks comment as deleted', () => {
      const comment = createComment(validInput);
      const updates = softDelete(comment);
      expect(updates.isDeleted).toBe(true);
      expect(updates.deletedAt).toBeDefined();
      expect(updates.body).toBe('[Comment deleted]');
    });
  });

  // ─── validateCreateInput ───────────────────────────────────────────────────
  describe('validateCreateInput()', () => {
    it('passes for valid input', () => {
      expect(validateCreateInput(validInput).valid).toBe(true);
    });

    it('fails for missing body', () => {
      const result = validateCreateInput({ ...validInput, body: '' });
      expect(result.valid).toBe(false);
    });

    it('fails for body exceeding max length', () => {
      const result = validateCreateInput({ ...validInput, body: 'x'.repeat(10001) });
      expect(result.valid).toBe(false);
    });

    it('fails for missing taskId', () => {
      const result = validateCreateInput({ authorId: 'user', body: 'Hello' });
      expect(result.valid).toBe(false);
    });

    it('fails for mentions that is not an array', () => {
      const result = validateCreateInput({ ...validInput, mentions: 'user-id' });
      expect(result.valid).toBe(false);
    });
  });

  // ─── validateUpdateInput ───────────────────────────────────────────────────
  describe('validateUpdateInput()', () => {
    it('passes for valid body', () => {
      expect(validateUpdateInput({ body: 'Updated comment' }).valid).toBe(true);
    });

    it('fails for empty body', () => {
      expect(validateUpdateInput({ body: '' }).valid).toBe(false);
    });

    it('fails for body too long', () => {
      expect(validateUpdateInput({ body: 'x'.repeat(10001) }).valid).toBe(false);
    });
  });

  // ─── toPublicComment ───────────────────────────────────────────────────────
  describe('toPublicComment()', () => {
    it('returns comment as-is when not deleted', () => {
      const comment = createComment(validInput);
      const result = toPublicComment(comment);
      expect(result.body).toBe(validInput.body);
      expect(result.isDeleted).toBe(false);
    });

    it('hides content for deleted comment by default', () => {
      const comment = { ...createComment(validInput), ...softDelete(createComment(validInput)) };
      const result = toPublicComment(comment);
      expect(result.body).toBe('[Comment deleted]');
      expect(result.mentions).toEqual([]);
    });

    it('shows content for deleted comment when showDeletedContent is true', () => {
      const comment = createComment(validInput);
      const deletedUpdates = softDelete(comment);
      const deletedComment = { ...comment, ...deletedUpdates };
      // Override body back to original to test
      deletedComment.body = validInput.body;
      const result = toPublicComment(deletedComment, true);
      expect(result.body).toBe(validInput.body);
    });
  });
});
