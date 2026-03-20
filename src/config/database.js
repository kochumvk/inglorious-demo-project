'use strict';

/**
 * Inglorious Demo Project — Database Configuration
 *
 * In this demo project, we use an in-memory data store (plain JS Maps/Arrays)
 * to avoid external database dependencies. This module exports the store
 * initialization and helper functions.
 *
 * In a production project, this would be replaced with a proper database
 * driver (e.g., pg for PostgreSQL, mongoose for MongoDB).
 */

const { v4: uuidv4 } = require('uuid');

/**
 * In-memory data store.
 * Keyed by entity type; each value is a Map<id, entity>.
 */
const store = {
  users: new Map(),
  projects: new Map(),
  tasks: new Map(),
  comments: new Map(),
  refreshTokens: new Map(),
  notifications: new Map(),
};

/**
 * Generic CRUD operations for the in-memory store.
 */
const db = {
  /**
   * Create a new entity in the store.
   *
   * @param {string} collection - The store collection name
   * @param {Object} data - Entity data (id will be generated if not provided)
   * @returns {Object} The created entity
   */
  create(collection, data) {
    const id = data.id || uuidv4();
    const now = new Date().toISOString();
    const entity = {
      ...data,
      id,
      createdAt: data.createdAt || now,
      updatedAt: now,
    };
    store[collection].set(id, entity);
    return { ...entity };
  },

  /**
   * Find an entity by ID.
   *
   * @param {string} collection - The store collection name
   * @param {string} id - Entity ID
   * @returns {Object|null} The entity, or null if not found
   */
  findById(collection, id) {
    const entity = store[collection].get(id);
    return entity ? { ...entity } : null;
  },

  /**
   * Find entities matching a filter predicate.
   *
   * @param {string} collection - The store collection name
   * @param {Function} predicate - Filter function (entity) => boolean
   * @returns {Object[]} Matching entities
   */
  findMany(collection, predicate = () => true) {
    const results = [];
    for (const entity of store[collection].values()) {
      if (predicate(entity)) {
        results.push({ ...entity });
      }
    }
    return results;
  },

  /**
   * Find the first entity matching a filter predicate.
   *
   * @param {string} collection - The store collection name
   * @param {Function} predicate - Filter function (entity) => boolean
   * @returns {Object|null} The first matching entity, or null
   */
  findOne(collection, predicate) {
    for (const entity of store[collection].values()) {
      if (predicate(entity)) {
        return { ...entity };
      }
    }
    return null;
  },

  /**
   * Update an entity by ID.
   *
   * @param {string} collection - The store collection name
   * @param {string} id - Entity ID
   * @param {Object} updates - Fields to update
   * @returns {Object|null} Updated entity, or null if not found
   */
  update(collection, id, updates) {
    const entity = store[collection].get(id);
    if (!entity) {
      return null;
    }
    const updated = {
      ...entity,
      ...updates,
      id,
      createdAt: entity.createdAt,
      updatedAt: new Date().toISOString(),
    };
    store[collection].set(id, updated);
    return { ...updated };
  },

  /**
   * Delete an entity by ID.
   *
   * @param {string} collection - The store collection name
   * @param {string} id - Entity ID
   * @returns {boolean} True if deleted, false if not found
   */
  delete(collection, id) {
    return store[collection].delete(id);
  },

  /**
   * Count entities matching a filter predicate.
   *
   * @param {string} collection - The store collection name
   * @param {Function} predicate - Filter function (entity) => boolean
   * @returns {number} Count of matching entities
   */
  count(collection, predicate = () => true) {
    let count = 0;
    for (const entity of store[collection].values()) {
      if (predicate(entity)) {
        count++;
      }
    }
    return count;
  },

  /**
   * Clear all data from a collection (useful for testing).
   *
   * @param {string} collection - The store collection name
   */
  clearCollection(collection) {
    if (store[collection]) {
      store[collection].clear();
    }
  },

  /**
   * Clear all collections (useful for testing).
   */
  clearAll() {
    Object.keys(store).forEach((collection) => {
      store[collection].clear();
    });
  },

  /**
   * Get the raw store (for debugging).
   *
   * @returns {Object} The store object
   */
  _getStore() {
    return store;
  },
};

module.exports = db;
