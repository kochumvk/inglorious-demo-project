'use strict';

const db = require('../../../src/config/database');
const userService = require('../../../src/services/userService');

describe('userService', () => {
  beforeEach(() => {
    db.clearAll();
  });

  const validRegistration = {
    email: 'alice@example.com',
    password: 'password123',
    firstName: 'Alice',
    lastName: 'Smith',
  };

  // ─── register ──────────────────────────────────────────────────────────────
  describe('register()', () => {
    it('creates a new user and returns tokens', async () => {
      const result = await userService.register(validRegistration);
      expect(result.user).toBeDefined();
      expect(result.user.email).toBe('alice@example.com');
      expect(result.accessToken).toBeDefined();
      expect(result.refreshToken).toBeDefined();
    });

    it('does not expose passwordHash in result', async () => {
      const result = await userService.register(validRegistration);
      expect(result.user.passwordHash).toBeUndefined();
    });

    it('throws CONFLICT for duplicate email', async () => {
      await userService.register(validRegistration);
      await expect(userService.register(validRegistration)).rejects.toMatchObject({
        code: 'CONFLICT',
      });
    });

    it('throws VALIDATION_ERROR for invalid input', async () => {
      await expect(userService.register({ email: 'bad', password: '123' })).rejects.toMatchObject({
        code: 'VALIDATION_ERROR',
      });
    });

    it('normalizes email to lowercase', async () => {
      const result = await userService.register({
        ...validRegistration,
        email: 'ALICE@EXAMPLE.COM',
      });
      expect(result.user.email).toBe('alice@example.com');
    });
  });

  // ─── login ─────────────────────────────────────────────────────────────────
  describe('login()', () => {
    beforeEach(async () => {
      await userService.register(validRegistration);
    });

    it('authenticates with correct credentials', async () => {
      const result = await userService.login('alice@example.com', 'password123');
      expect(result.user).toBeDefined();
      expect(result.accessToken).toBeDefined();
    });

    it('throws INVALID_CREDENTIALS for wrong password', async () => {
      await expect(userService.login('alice@example.com', 'wrongpassword')).rejects.toMatchObject({
        code: 'INVALID_CREDENTIALS',
      });
    });

    it('throws INVALID_CREDENTIALS for non-existent email', async () => {
      await expect(userService.login('nobody@example.com', 'password')).rejects.toMatchObject({
        code: 'INVALID_CREDENTIALS',
      });
    });

    it('updates lastLoginAt on successful login', async () => {
      await userService.login('alice@example.com', 'password123');
      const users = db.findMany('users');
      expect(users[0].lastLoginAt).toBeDefined();
    });

    it('increments loginCount on successful login', async () => {
      await userService.login('alice@example.com', 'password123');
      await userService.login('alice@example.com', 'password123');
      const user = db.findMany('users')[0];
      expect(user.loginCount).toBe(2);
    });
  });

  // ─── getUserById ───────────────────────────────────────────────────────────
  describe('getUserById()', () => {
    it('returns user for valid ID', async () => {
      const registered = await userService.register(validRegistration);
      const user = userService.getUserById(registered.user.id);
      expect(user.id).toBe(registered.user.id);
    });

    it('throws NOT_FOUND for unknown ID', () => {
      expect(() => userService.getUserById('nonexistent-id')).toThrow(
        expect.objectContaining({ code: 'NOT_FOUND' }),
      );
    });
  });

  // ─── getAllUsers ────────────────────────────────────────────────────────────
  describe('getAllUsers()', () => {
    beforeEach(async () => {
      await userService.register(validRegistration);
      await userService.register({
        email: 'bob@example.com',
        password: 'password123',
        firstName: 'Bob',
        lastName: 'Jones',
      });
    });

    it('returns paginated list of users', () => {
      const result = userService.getAllUsers({});
      expect(result.data).toHaveLength(2);
      expect(result.pagination.total).toBe(2);
    });

    it('supports search', () => {
      const result = userService.getAllUsers({ search: 'Alice' });
      expect(result.data).toHaveLength(1);
      expect(result.data[0].firstName).toBe('Alice');
    });

    it('supports pagination', () => {
      const result = userService.getAllUsers({ page: '1', limit: '1' });
      expect(result.data).toHaveLength(1);
      expect(result.pagination.totalPages).toBe(2);
    });
  });

  // ─── updateUser ────────────────────────────────────────────────────────────
  describe('updateUser()', () => {
    let userId;

    beforeEach(async () => {
      const result = await userService.register(validRegistration);
      userId = result.user.id;
    });

    it('updates user fields', async () => {
      const updated = await userService.updateUser(
        userId,
        { firstName: 'Alicia' },
        userId,
        'member',
      );
      expect(updated.firstName).toBe('Alicia');
    });

    it('throws FORBIDDEN when non-admin updates another user', async () => {
      await expect(
        userService.updateUser(userId, { firstName: 'Hacker' }, 'other-user-id', 'member'),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    });

    it('throws NOT_FOUND for non-existent user', async () => {
      await expect(
        userService.updateUser('nonexistent', {}, 'nonexistent', 'admin'),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    });
  });

  // ─── deleteUser ────────────────────────────────────────────────────────────
  describe('deleteUser()', () => {
    let userId;

    beforeEach(async () => {
      const result = await userService.register(validRegistration);
      userId = result.user.id;
    });

    it('deletes the user', () => {
      userService.deleteUser(userId, userId, 'member');
      expect(() => userService.getUserById(userId)).toThrow();
    });

    it('throws FORBIDDEN when non-admin deletes another user', () => {
      expect(() =>
        userService.deleteUser(userId, 'other-user', 'member'),
      ).toThrow(expect.objectContaining({ code: 'FORBIDDEN' }));
    });

    it('allows admin to delete any user', () => {
      expect(() =>
        userService.deleteUser(userId, 'admin-user', 'admin'),
      ).not.toThrow();
    });
  });

  // ─── userExists ────────────────────────────────────────────────────────────
  describe('userExists()', () => {
    it('returns true for existing user', async () => {
      const result = await userService.register(validRegistration);
      expect(userService.userExists(result.user.id)).toBe(true);
    });

    it('returns false for non-existent user', () => {
      expect(userService.userExists('nonexistent')).toBe(false);
    });
  });
});
