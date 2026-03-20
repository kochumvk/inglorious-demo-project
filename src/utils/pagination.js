'use strict';

/**
 * Inglorious Demo Project — Pagination Utility
 *
 * Provides helper functions for applying cursor-based and offset-based
 * pagination to in-memory result sets, and for building paginated response
 * envelopes.
 */

const config = require('../config');

/**
 * Parse and validate pagination parameters from an Express request query.
 *
 * @param {Object} query - Express req.query object
 * @returns {{ page: number, limit: number, offset: number }} Validated pagination params
 */
function parsePaginationParams(query) {
  const { defaultPage, defaultLimit, maxLimit } = config.pagination;

  let page = parseInt(query.page, 10) || defaultPage;
  let limit = parseInt(query.limit, 10) || defaultLimit;

  if (page < 1) { page = 1; }
  if (limit < 1) { limit = 1; }
  if (limit > maxLimit) { limit = maxLimit; }

  const offset = (page - 1) * limit;

  return { page, limit, offset };
}

/**
 * Apply pagination to an in-memory array.
 *
 * @param {any[]} items - Full array of items
 * @param {number} offset - Number of items to skip
 * @param {number} limit - Maximum number of items to return
 * @returns {any[]} Paginated slice
 */
function applyPagination(items, offset, limit) {
  return items.slice(offset, offset + limit);
}

/**
 * Apply sorting to an in-memory array.
 *
 * @param {Object[]} items - Array of objects to sort
 * @param {string} sortBy - Field name to sort by
 * @param {string} [order='asc'] - Sort order: 'asc' or 'desc'
 * @returns {Object[]} Sorted array (new array, original unmodified)
 */
function applySort(items, sortBy, order = 'asc') {
  if (!sortBy) {
    return [...items];
  }
  return [...items].sort((a, b) => {
    const aVal = a[sortBy];
    const bVal = b[sortBy];

    if (aVal === undefined || aVal === null) { return order === 'asc' ? 1 : -1; }
    if (bVal === undefined || bVal === null) { return order === 'asc' ? -1 : 1; }

    if (typeof aVal === 'string' && typeof bVal === 'string') {
      return order === 'asc' ? aVal.localeCompare(bVal) : bVal.localeCompare(aVal);
    }

    if (aVal < bVal) { return order === 'asc' ? -1 : 1; }
    if (aVal > bVal) { return order === 'asc' ? 1 : -1; }
    return 0;
  });
}

/**
 * Apply text search filtering to an in-memory array.
 * Searches across specified fields using case-insensitive substring matching.
 *
 * @param {Object[]} items - Array of objects to filter
 * @param {string} query - Search query
 * @param {string[]} fields - Fields to search in
 * @returns {Object[]} Filtered array
 */
function applySearch(items, query, fields) {
  if (!query || !fields || fields.length === 0) {
    return items;
  }
  const lowerQuery = query.toLowerCase();
  return items.filter((item) =>
    fields.some((field) => {
      const value = item[field];
      return value && String(value).toLowerCase().includes(lowerQuery);
    }),
  );
}

/**
 * Build a paginated response envelope.
 *
 * @param {any[]} data - Paginated data items
 * @param {number} total - Total count of all matching items (before pagination)
 * @param {number} page - Current page number
 * @param {number} limit - Items per page
 * @returns {Object} Pagination response object
 */
function buildPaginatedResponse(data, total, page, limit) {
  const totalPages = Math.ceil(total / limit);
  const hasNextPage = page < totalPages;
  const hasPrevPage = page > 1;

  return {
    data,
    pagination: {
      total,
      page,
      limit,
      totalPages,
      hasNextPage,
      hasPrevPage,
      nextPage: hasNextPage ? page + 1 : null,
      prevPage: hasPrevPage ? page - 1 : null,
    },
  };
}

/**
 * Parse and validate sort parameters from Express req.query.
 *
 * @param {Object} query - Express req.query object
 * @param {string[]} allowedFields - Whitelist of sortable fields
 * @param {string} [defaultField='createdAt'] - Default sort field
 * @param {string} [defaultOrder='desc'] - Default sort order
 * @returns {{ sortBy: string, order: string }} Validated sort params
 */
function parseSortParams(query, allowedFields, defaultField = 'createdAt', defaultOrder = 'desc') {
  const sortBy = allowedFields.includes(query.sortBy) ? query.sortBy : defaultField;
  const order = ['asc', 'desc'].includes(query.order) ? query.order : defaultOrder;
  return { sortBy, order };
}

/**
 * All-in-one: filter, sort, and paginate an in-memory collection.
 *
 * @param {Object[]} items - Full item collection
 * @param {Object} options - Options object
 * @param {Function} [options.filter] - Filter predicate (item) => boolean
 * @param {string} [options.search] - Search query string
 * @param {string[]} [options.searchFields] - Fields to search
 * @param {string} [options.sortBy] - Sort field
 * @param {string} [options.order] - Sort order
 * @param {number} [options.page] - Page number
 * @param {number} [options.limit] - Items per page
 * @returns {Object} Paginated response with data and pagination metadata
 */
function queryCollection(items, options = {}) {
  const {
    filter,
    search,
    searchFields = [],
    sortBy,
    order = 'desc',
    page = 1,
    limit = config.pagination.defaultLimit,
  } = options;

  let result = filter ? items.filter(filter) : [...items];

  if (search && searchFields.length > 0) {
    result = applySearch(result, search, searchFields);
  }

  result = applySort(result, sortBy, order);

  const total = result.length;
  const offset = (page - 1) * limit;
  const paginated = applyPagination(result, offset, limit);

  return buildPaginatedResponse(paginated, total, page, limit);
}

module.exports = {
  parsePaginationParams,
  parseSortParams,
  applyPagination,
  applySort,
  applySearch,
  buildPaginatedResponse,
  queryCollection,
};
