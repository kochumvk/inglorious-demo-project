'use strict';

const {
  omit,
  pick,
  deepClone,
  deepMerge,
  capitalize,
  toSnakeCase,
  toCamelCase,
  truncate,
  isNonEmptyString,
  isPlainObject,
  flattenObject,
  groupBy,
  slugify,
  safeJsonParse,
} = require('../../../src/utils/helpers');

describe('helpers', () => {
  // ─── omit ─────────────────────────────────────────────────────────────────
  describe('omit()', () => {
    it('returns a new object without the specified keys', () => {
      const result = omit({ a: 1, b: 2, c: 3 }, ['b', 'c']);
      expect(result).toEqual({ a: 1 });
    });

    it('returns the original object if no keys match', () => {
      const obj = { a: 1, b: 2 };
      expect(omit(obj, ['c', 'd'])).toEqual({ a: 1, b: 2 });
    });

    it('returns empty object for null input', () => {
      expect(omit(null, ['a'])).toEqual({});
    });

    it('returns empty object for non-object input', () => {
      expect(omit('string', ['a'])).toEqual({});
    });

    it('does not mutate the original object', () => {
      const original = { a: 1, b: 2 };
      omit(original, ['a']);
      expect(original).toEqual({ a: 1, b: 2 });
    });
  });

  // ─── pick ─────────────────────────────────────────────────────────────────
  describe('pick()', () => {
    it('returns only specified keys', () => {
      expect(pick({ a: 1, b: 2, c: 3 }, ['a', 'c'])).toEqual({ a: 1, c: 3 });
    });

    it('ignores keys not in the object', () => {
      expect(pick({ a: 1 }, ['a', 'b'])).toEqual({ a: 1 });
    });

    it('returns empty object for null input', () => {
      expect(pick(null, ['a'])).toEqual({});
    });

    it('returns empty object when no keys match', () => {
      expect(pick({ a: 1 }, ['b'])).toEqual({});
    });
  });

  // ─── deepClone ────────────────────────────────────────────────────────────
  describe('deepClone()', () => {
    it('creates a deep copy of an object', () => {
      const original = { a: { b: { c: 42 } } };
      const clone = deepClone(original);
      expect(clone).toEqual(original);
      expect(clone).not.toBe(original);
      expect(clone.a).not.toBe(original.a);
    });

    it('clones arrays correctly', () => {
      const original = [1, [2, 3], { a: 4 }];
      const clone = deepClone(original);
      expect(clone).toEqual(original);
      expect(clone).not.toBe(original);
    });
  });

  // ─── deepMerge ────────────────────────────────────────────────────────────
  describe('deepMerge()', () => {
    it('deeply merges two objects', () => {
      const target = { a: 1, b: { c: 2, d: 3 } };
      const source = { b: { c: 99, e: 5 }, f: 6 };
      expect(deepMerge(target, source)).toEqual({ a: 1, b: { c: 99, d: 3, e: 5 }, f: 6 });
    });

    it('source values take precedence over target values', () => {
      expect(deepMerge({ a: 1 }, { a: 2 })).toEqual({ a: 2 });
    });

    it('replaces arrays (does not merge them)', () => {
      expect(deepMerge({ a: [1, 2] }, { a: [3] })).toEqual({ a: [3] });
    });

    it('does not mutate either input', () => {
      const target = { a: 1 };
      const source = { b: 2 };
      deepMerge(target, source);
      expect(target).toEqual({ a: 1 });
      expect(source).toEqual({ b: 2 });
    });
  });

  // ─── capitalize ───────────────────────────────────────────────────────────
  describe('capitalize()', () => {
    it('capitalizes the first letter', () => {
      expect(capitalize('hello world')).toBe('Hello world');
    });

    it('handles single characters', () => {
      expect(capitalize('a')).toBe('A');
    });

    it('returns empty string for empty input', () => {
      expect(capitalize('')).toBe('');
      expect(capitalize(null)).toBe('');
    });
  });

  // ─── toSnakeCase ──────────────────────────────────────────────────────────
  describe('toSnakeCase()', () => {
    it('converts camelCase to snake_case', () => {
      expect(toSnakeCase('camelCaseString')).toBe('camel_case_string');
    });

    it('converts PascalCase to snake_case', () => {
      expect(toSnakeCase('PascalCase')).toBe('pascal_case');
    });

    it('handles already lowercase strings', () => {
      expect(toSnakeCase('hello')).toBe('hello');
    });
  });

  // ─── toCamelCase ──────────────────────────────────────────────────────────
  describe('toCamelCase()', () => {
    it('converts snake_case to camelCase', () => {
      expect(toCamelCase('snake_case_string')).toBe('snakeCaseString');
    });

    it('handles strings without underscores', () => {
      expect(toCamelCase('hello')).toBe('hello');
    });
  });

  // ─── truncate ─────────────────────────────────────────────────────────────
  describe('truncate()', () => {
    it('truncates long strings', () => {
      expect(truncate('Hello World', 8)).toBe('Hello...');
    });

    it('does not truncate strings within limit', () => {
      expect(truncate('Hello', 10)).toBe('Hello');
    });

    it('uses custom suffix', () => {
      expect(truncate('Hello World', 8, '~')).toBe('Hello W~');
    });
  });

  // ─── isNonEmptyString ─────────────────────────────────────────────────────
  describe('isNonEmptyString()', () => {
    it('returns true for non-empty strings', () => {
      expect(isNonEmptyString('hello')).toBe(true);
    });

    it('returns false for empty string', () => {
      expect(isNonEmptyString('')).toBe(false);
    });

    it('returns false for whitespace-only string', () => {
      expect(isNonEmptyString('   ')).toBe(false);
    });

    it('returns false for non-strings', () => {
      expect(isNonEmptyString(42)).toBe(false);
      expect(isNonEmptyString(null)).toBe(false);
    });
  });

  // ─── isPlainObject ────────────────────────────────────────────────────────
  describe('isPlainObject()', () => {
    it('returns true for plain objects', () => {
      expect(isPlainObject({ a: 1 })).toBe(true);
      expect(isPlainObject({})).toBe(true);
    });

    it('returns false for arrays', () => {
      expect(isPlainObject([1, 2])).toBe(false);
    });

    it('returns false for null', () => {
      expect(isPlainObject(null)).toBe(false);
    });

    it('returns false for class instances', () => {
      expect(isPlainObject(new Date())).toBe(false);
    });
  });

  // ─── flattenObject ────────────────────────────────────────────────────────
  describe('flattenObject()', () => {
    it('flattens nested objects with dot notation', () => {
      expect(flattenObject({ a: { b: { c: 1 } } })).toEqual({ 'a.b.c': 1 });
    });

    it('handles flat objects unchanged', () => {
      expect(flattenObject({ a: 1, b: 2 })).toEqual({ a: 1, b: 2 });
    });

    it('handles mixed nesting', () => {
      const result = flattenObject({ a: 1, b: { c: 2 } });
      expect(result).toEqual({ a: 1, 'b.c': 2 });
    });
  });

  // ─── groupBy ──────────────────────────────────────────────────────────────
  describe('groupBy()', () => {
    it('groups array items by key', () => {
      const items = [
        { id: 1, type: 'a' },
        { id: 2, type: 'b' },
        { id: 3, type: 'a' },
      ];
      const result = groupBy(items, 'type');
      expect(result.a).toHaveLength(2);
      expect(result.b).toHaveLength(1);
    });

    it('returns empty object for empty array', () => {
      expect(groupBy([], 'key')).toEqual({});
    });
  });

  // ─── slugify ──────────────────────────────────────────────────────────────
  describe('slugify()', () => {
    it('converts strings to URL slugs', () => {
      expect(slugify('Hello World!')).toBe('hello-world');
    });

    it('removes special characters', () => {
      expect(slugify('foo@bar.baz')).toBe('foobarbaz');
    });

    it('handles multiple spaces and dashes', () => {
      expect(slugify('hello   world--test')).toBe('hello-world-test');
    });
  });

  // ─── safeJsonParse ────────────────────────────────────────────────────────
  describe('safeJsonParse()', () => {
    it('parses valid JSON', () => {
      expect(safeJsonParse('{"a":1}')).toEqual({ a: 1 });
    });

    it('returns default value for invalid JSON', () => {
      expect(safeJsonParse('not-json', null)).toBeNull();
      expect(safeJsonParse('not-json', {})).toEqual({});
    });
  });
});
