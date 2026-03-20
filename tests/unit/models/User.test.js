'use strict';

const {
  USER_ROLES,
  USER_STATUS,
  createUser,
  getFullName,
  toPublicUser,
  validateCreateInput,
  validateUpdateInput,
  hasRole,
  isActive,
} = require('../../../src/models/User');

describe('User model', () => {
  const validInput = {
    email: 'alice@example.com',
    password: 'securePassword123',
    firstName: 'Alice',
    lastName: 'Smith',
    passwordHash: '$2b$12$hashedpassword',
  };

  // ─── createUser ────────────────────────────────────────────────────────────
  describe('createUser()', () => {
    it('creates a user with all required fields', () => {
      const user = createUser(validInput);
      expect(user.id).toBeDefined();
      expect(user.email).toBe('alice@example.com');
      expect(user.firstName).toBe('Alice');
      expect(user.lastName).toBe('Smith');
      expect(user.role).toBe(USER_ROLES.MEMBER);
      expect(user.status).toBe(USER_STATUS.PENDING_VERIFICATION);
      expect(user.createdAt).toBeDefined();
      expect(user.updatedAt).toBeDefined();
    });

    it('normalizes email to lowercase', () => {
      const user = createUser({ ...validInput, email: 'ALICE@EXAMPLE.COM' });
      expect(user.email).toBe('alice@example.com');
    });

    it('uses provided id if supplied', () => {
      const user = createUser({ ...validInput, id: 'my-custom-id' });
      expect(user.id).toBe('my-custom-id');
    });

    it('defaults labels and projectIds to empty arrays', () => {
      const user = createUser(validInput);
      expect(user.projectIds).toEqual([]);
    });

    it('sets emailVerified to false by default', () => {
      const user = createUser(validInput);
      expect(user.emailVerified).toBe(false);
    });
  });

  // ─── getFullName ───────────────────────────────────────────────────────────
  describe('getFullName()', () => {
    it('returns full name', () => {
      const user = createUser(validInput);
      expect(getFullName(user)).toBe('Alice Smith');
    });
  });

  // ─── toPublicUser ──────────────────────────────────────────────────────────
  describe('toPublicUser()', () => {
    it('excludes sensitive fields', () => {
      const user = createUser(validInput);
      const publicUser = toPublicUser(user);
      expect(publicUser.passwordHash).toBeUndefined();
      expect(publicUser.emailVerificationToken).toBeUndefined();
      expect(publicUser.passwordResetToken).toBeUndefined();
    });

    it('includes public fields', () => {
      const user = createUser(validInput);
      const publicUser = toPublicUser(user);
      expect(publicUser.id).toBeDefined();
      expect(publicUser.email).toBe('alice@example.com');
      expect(publicUser.fullName).toBe('Alice Smith');
      expect(publicUser.role).toBeDefined();
    });
  });

  // ─── validateCreateInput ──────────────────────────────────────────────────
  describe('validateCreateInput()', () => {
    it('passes for valid input', () => {
      const result = validateCreateInput(validInput);
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('fails for missing email', () => {
      const result = validateCreateInput({ ...validInput, email: '' });
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.includes('Email'))).toBe(true);
    });

    it('fails for invalid email format', () => {
      const result = validateCreateInput({ ...validInput, email: 'not-an-email' });
      expect(result.valid).toBe(false);
    });

    it('fails for password too short', () => {
      const result = validateCreateInput({ ...validInput, password: 'short' });
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.includes('8'))).toBe(true);
    });

    it('fails for password too long', () => {
      const result = validateCreateInput({ ...validInput, password: 'a'.repeat(129) });
      expect(result.valid).toBe(false);
    });

    it('fails for missing firstName', () => {
      const result = validateCreateInput({ ...validInput, firstName: '' });
      expect(result.valid).toBe(false);
    });

    it('fails for invalid role', () => {
      const result = validateCreateInput({ ...validInput, role: 'superuser' });
      expect(result.valid).toBe(false);
    });

    it('fails for bio too long', () => {
      const result = validateCreateInput({ ...validInput, bio: 'x'.repeat(501) });
      expect(result.valid).toBe(false);
    });
  });

  // ─── validateUpdateInput ──────────────────────────────────────────────────
  describe('validateUpdateInput()', () => {
    it('passes for empty update (all optional)', () => {
      expect(validateUpdateInput({}).valid).toBe(true);
    });

    it('passes for valid partial update', () => {
      expect(validateUpdateInput({ firstName: 'Bob' }).valid).toBe(true);
    });

    it('fails for invalid email in update', () => {
      expect(validateUpdateInput({ email: 'bad-email' }).valid).toBe(false);
    });

    it('fails for empty firstName in update', () => {
      expect(validateUpdateInput({ firstName: '' }).valid).toBe(false);
    });

    it('fails for invalid status in update', () => {
      expect(validateUpdateInput({ status: 'ghosted' }).valid).toBe(false);
    });
  });

  // ─── hasRole ──────────────────────────────────────────────────────────────
  describe('hasRole()', () => {
    it('returns true when user has required role', () => {
      const user = createUser({ ...validInput, role: USER_ROLES.ADMIN });
      expect(hasRole(user, USER_ROLES.ADMIN)).toBe(true);
    });

    it('returns true when user has higher role than required', () => {
      const user = createUser({ ...validInput, role: USER_ROLES.ADMIN });
      expect(hasRole(user, USER_ROLES.MEMBER)).toBe(true);
    });

    it('returns false when user has lower role than required', () => {
      const user = createUser({ ...validInput, role: USER_ROLES.MEMBER });
      expect(hasRole(user, USER_ROLES.ADMIN)).toBe(false);
    });

    it('returns false for unknown roles', () => {
      const user = createUser(validInput);
      expect(hasRole(user, 'superuser')).toBe(false);
    });
  });

  // ─── isActive ─────────────────────────────────────────────────────────────
  describe('isActive()', () => {
    it('returns true for active users', () => {
      const user = createUser({ ...validInput, status: USER_STATUS.ACTIVE });
      expect(isActive(user)).toBe(true);
    });

    it('returns false for inactive users', () => {
      const user = createUser({ ...validInput, status: USER_STATUS.INACTIVE });
      expect(isActive(user)).toBe(false);
    });

    it('returns false for suspended users', () => {
      const user = createUser({ ...validInput, status: USER_STATUS.SUSPENDED });
      expect(isActive(user)).toBe(false);
    });
  });
});
