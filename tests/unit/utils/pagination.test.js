'use strict';

const {
  parsePaginationParams,
  parseSortParams,
  applyPagination,
  applySort,
  applySearch,
  buildPaginatedResponse,
  queryCollection,
} = require('../../../src/utils/pagination');

describe('pagination', () => {
  // ─── parsePaginationParams ────────────────────────────────────────────────
  describe('parsePaginationParams()', () => {
    it('returns default values for empty query', () => {
      const result = parsePaginationParams({});
      expect(result.page).toBe(1);
      expect(result.limit).toBe(20);
      expect(result.offset).toBe(0);
    });

    it('parses page and limit from query', () => {
      const result = parsePaginationParams({ page: '3', limit: '10' });
      expect(result.page).toBe(3);
      expect(result.limit).toBe(10);
      expect(result.offset).toBe(20);
    });

    it('clamps page to minimum of 1', () => {
      const result = parsePaginationParams({ page: '-1' });
      expect(result.page).toBe(1);
    });

    it('clamps limit to maximum of 100', () => {
      const result = parsePaginationParams({ limit: '999' });
      expect(result.limit).toBe(100);
    });

    it('clamps limit to minimum of 1', () => {
      const result = parsePaginationParams({ limit: '0' });
      expect(result.limit).toBe(1);
    });
  });

  // ─── parseSortParams ──────────────────────────────────────────────────────
  describe('parseSortParams()', () => {
    it('returns defaults when no sort params provided', () => {
      const result = parseSortParams({}, ['name', 'createdAt'], 'createdAt', 'desc');
      expect(result.sortBy).toBe('createdAt');
      expect(result.order).toBe('desc');
    });

    it('accepts valid sort params', () => {
      const result = parseSortParams({ sortBy: 'name', order: 'asc' }, ['name', 'createdAt']);
      expect(result.sortBy).toBe('name');
      expect(result.order).toBe('asc');
    });

    it('falls back to default when sortBy is not in allowed fields', () => {
      const result = parseSortParams({ sortBy: 'invalid' }, ['name'], 'createdAt');
      expect(result.sortBy).toBe('createdAt');
    });

    it('falls back to default order when order is invalid', () => {
      const result = parseSortParams({ order: 'random' }, ['name'], 'createdAt', 'asc');
      expect(result.order).toBe('asc');
    });
  });

  // ─── applyPagination ──────────────────────────────────────────────────────
  describe('applyPagination()', () => {
    const items = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

    it('returns the correct slice for page 1', () => {
      expect(applyPagination(items, 0, 3)).toEqual([1, 2, 3]);
    });

    it('returns the correct slice for page 2', () => {
      expect(applyPagination(items, 3, 3)).toEqual([4, 5, 6]);
    });

    it('returns an empty array when offset exceeds length', () => {
      expect(applyPagination(items, 100, 3)).toEqual([]);
    });
  });

  // ─── applySort ────────────────────────────────────────────────────────────
  describe('applySort()', () => {
    const items = [
      { name: 'Charlie', age: 30 },
      { name: 'Alice', age: 25 },
      { name: 'Bob', age: 35 },
    ];

    it('sorts strings ascending', () => {
      const sorted = applySort(items, 'name', 'asc');
      expect(sorted.map((i) => i.name)).toEqual(['Alice', 'Bob', 'Charlie']);
    });

    it('sorts strings descending', () => {
      const sorted = applySort(items, 'name', 'desc');
      expect(sorted.map((i) => i.name)).toEqual(['Charlie', 'Bob', 'Alice']);
    });

    it('sorts numbers ascending', () => {
      const sorted = applySort(items, 'age', 'asc');
      expect(sorted.map((i) => i.age)).toEqual([25, 30, 35]);
    });

    it('does not mutate the original array', () => {
      const original = [...items];
      applySort(items, 'name', 'asc');
      expect(items).toEqual(original);
    });

    it('returns copy of array when no sortBy provided', () => {
      const result = applySort(items, null);
      expect(result).toEqual(items);
      expect(result).not.toBe(items);
    });
  });

  // ─── applySearch ──────────────────────────────────────────────────────────
  describe('applySearch()', () => {
    const items = [
      { title: 'Fix login bug', description: 'The login form breaks' },
      { title: 'Add search feature', description: 'Implement full-text search' },
      { title: 'Update README', description: 'Add installation instructions' },
    ];

    it('filters items by search query across fields', () => {
      const result = applySearch(items, 'login', ['title', 'description']);
      expect(result).toHaveLength(1);
      expect(result[0].title).toBe('Fix login bug');
    });

    it('search is case-insensitive', () => {
      const result = applySearch(items, 'LOGIN', ['title', 'description']);
      expect(result).toHaveLength(1);
    });

    it('returns all items when query is empty', () => {
      const result = applySearch(items, '', ['title']);
      expect(result).toHaveLength(3);
    });

    it('returns all items when no fields provided', () => {
      const result = applySearch(items, 'login', []);
      expect(result).toHaveLength(3);
    });

    it('matches across multiple fields', () => {
      const result = applySearch(items, 'search', ['title', 'description']);
      expect(result).toHaveLength(2); // 'Add search feature' title + 'Implement full-text search' description
    });
  });

  // ─── buildPaginatedResponse ───────────────────────────────────────────────
  describe('buildPaginatedResponse()', () => {
    it('builds correct pagination metadata', () => {
      const result = buildPaginatedResponse(['a', 'b', 'c'], 50, 2, 10);
      expect(result.pagination.total).toBe(50);
      expect(result.pagination.page).toBe(2);
      expect(result.pagination.limit).toBe(10);
      expect(result.pagination.totalPages).toBe(5);
      expect(result.pagination.hasNextPage).toBe(true);
      expect(result.pagination.hasPrevPage).toBe(true);
      expect(result.pagination.nextPage).toBe(3);
      expect(result.pagination.prevPage).toBe(1);
    });

    it('sets hasNextPage to false on last page', () => {
      const result = buildPaginatedResponse(['a'], 5, 5, 1);
      expect(result.pagination.hasNextPage).toBe(false);
      expect(result.pagination.nextPage).toBeNull();
    });

    it('sets hasPrevPage to false on first page', () => {
      const result = buildPaginatedResponse(['a'], 5, 1, 5);
      expect(result.pagination.hasPrevPage).toBe(false);
      expect(result.pagination.prevPage).toBeNull();
    });
  });

  // ─── queryCollection ──────────────────────────────────────────────────────
  describe('queryCollection()', () => {
    const items = Array.from({ length: 25 }, (_, i) => ({
      id: i + 1,
      name: `Item ${i + 1}`,
      status: i % 2 === 0 ? 'active' : 'inactive',
    }));

    it('returns paginated results', () => {
      const result = queryCollection(items, { page: 1, limit: 10 });
      expect(result.data).toHaveLength(10);
      expect(result.pagination.total).toBe(25);
    });

    it('applies filter function', () => {
      const result = queryCollection(items, {
        filter: (item) => item.status === 'active',
        page: 1,
        limit: 100,
      });
      expect(result.data.every((i) => i.status === 'active')).toBe(true);
    });

    it('applies search', () => {
      const result = queryCollection(items, {
        search: 'Item 1',
        searchFields: ['name'],
        page: 1,
        limit: 100,
      });
      // Matches "Item 1", "Item 10", "Item 11", ... "Item 19"
      expect(result.data.length).toBeGreaterThan(0);
      expect(result.data.every((i) => i.name.includes('1'))).toBe(true);
    });
  });
});
