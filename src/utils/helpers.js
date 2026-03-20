'use strict';

/**
 * Inglorious Demo Project — General Helper Utilities
 *
 * A collection of pure utility functions used throughout the application.
 * All functions are stateless and side-effect free.
 */

/**
 * Omit specified keys from an object, returning a new object.
 *
 * @param {Object} obj - Source object
 * @param {string[]} keys - Keys to omit
 * @returns {Object} New object without the specified keys
 *
 * @example
 * omit({ a: 1, b: 2, c: 3 }, ['b', 'c']) // => { a: 1 }
 */
function omit(obj, keys) {
  if (!obj || typeof obj !== 'object') {
    return {};
  }
  const keySet = new Set(keys);
  return Object.fromEntries(
    Object.entries(obj).filter(([k]) => !keySet.has(k)),
  );
}

/**
 * Pick specified keys from an object, returning a new object.
 *
 * @param {Object} obj - Source object
 * @param {string[]} keys - Keys to include
 * @returns {Object} New object with only the specified keys
 *
 * @example
 * pick({ a: 1, b: 2, c: 3 }, ['a', 'c']) // => { a: 1, c: 3 }
 */
function pick(obj, keys) {
  if (!obj || typeof obj !== 'object') {
    return {};
  }
  return Object.fromEntries(
    keys.filter((k) => Object.prototype.hasOwnProperty.call(obj, k)).map((k) => [k, obj[k]]),
  );
}

/**
 * Deep clone a plain object or array using JSON serialization.
 * Note: Does not support Dates, Functions, undefined, Infinity, or circular refs.
 *
 * @param {*} value - The value to clone
 * @returns {*} Deep clone of the value
 */
function deepClone(value) {
  return JSON.parse(JSON.stringify(value));
}

/**
 * Deeply merge two objects. The second object's values take precedence.
 * Arrays are replaced, not merged.
 *
 * @param {Object} target - Base object
 * @param {Object} source - Object to merge into target
 * @returns {Object} New merged object
 */
function deepMerge(target, source) {
  const result = { ...target };
  for (const [key, value] of Object.entries(source)) {
    if (value !== null && typeof value === 'object' && !Array.isArray(value)
      && typeof target[key] === 'object' && target[key] !== null && !Array.isArray(target[key])) {
      result[key] = deepMerge(target[key], value);
    } else {
      result[key] = value;
    }
  }
  return result;
}

/**
 * Capitalize the first letter of a string.
 *
 * @param {string} str - Input string
 * @returns {string} String with first letter capitalized
 */
function capitalize(str) {
  if (!str || typeof str !== 'string') {
    return '';
  }
  return str.charAt(0).toUpperCase() + str.slice(1);
}

/**
 * Convert a camelCase or PascalCase string to snake_case.
 *
 * @param {string} str - Input string
 * @returns {string} snake_case string
 *
 * @example
 * toSnakeCase('camelCaseString') // => 'camel_case_string'
 */
function toSnakeCase(str) {
  return str
    .replace(/([A-Z])/g, '_$1')
    .toLowerCase()
    .replace(/^_/, '');
}

/**
 * Convert a snake_case string to camelCase.
 *
 * @param {string} str - Input string
 * @returns {string} camelCase string
 *
 * @example
 * toCamelCase('snake_case_string') // => 'snakeCaseString'
 */
function toCamelCase(str) {
  return str.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());
}

/**
 * Truncate a string to a maximum length, appending an ellipsis if truncated.
 *
 * @param {string} str - Input string
 * @param {number} maxLength - Maximum allowed length
 * @param {string} [suffix='...'] - Suffix to append when truncated
 * @returns {string} Truncated string
 */
function truncate(str, maxLength, suffix = '...') {
  if (!str || str.length <= maxLength) {
    return str;
  }
  return str.slice(0, maxLength - suffix.length) + suffix;
}

/**
 * Sleep for a given number of milliseconds (returns a Promise).
 *
 * @param {number} ms - Milliseconds to sleep
 * @returns {Promise<void>}
 */
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Retry an async function up to `maxRetries` times with exponential backoff.
 *
 * @param {Function} fn - Async function to retry
 * @param {number} [maxRetries=3] - Maximum number of retry attempts
 * @param {number} [baseDelayMs=500] - Base delay in milliseconds
 * @returns {Promise<*>} Result of the function
 * @throws {Error} Last error if all retries fail
 */
async function retry(fn, maxRetries = 3, baseDelayMs = 500) {
  let lastError;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt < maxRetries) {
        const delay = baseDelayMs * Math.pow(2, attempt);
        await sleep(delay);
      }
    }
  }
  throw lastError;
}

/**
 * Check whether a value is a non-empty string.
 *
 * @param {*} value - Value to check
 * @returns {boolean}
 */
function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

/**
 * Check whether a value is a plain object (not null, not array, not class instance).
 *
 * @param {*} value - Value to check
 * @returns {boolean}
 */
function isPlainObject(value) {
  return value !== null
    && typeof value === 'object'
    && !Array.isArray(value)
    && Object.getPrototypeOf(value) === Object.prototype;
}

/**
 * Flatten a nested object into a flat key-value map using dot notation.
 *
 * @param {Object} obj - Source object
 * @param {string} [prefix=''] - Key prefix
 * @returns {Object} Flat object
 *
 * @example
 * flattenObject({ a: { b: { c: 1 } } }) // => { 'a.b.c': 1 }
 */
function flattenObject(obj, prefix = '') {
  const result = {};
  for (const [key, value] of Object.entries(obj)) {
    const newKey = prefix ? `${prefix}.${key}` : key;
    if (isPlainObject(value)) {
      Object.assign(result, flattenObject(value, newKey));
    } else {
      result[newKey] = value;
    }
  }
  return result;
}

/**
 * Group an array of objects by the value of a given key.
 *
 * @param {Object[]} arr - Array of objects
 * @param {string} key - Key to group by
 * @returns {Object} Map of key value → array of objects
 *
 * @example
 * groupBy([{a:1,b:'x'},{a:2,b:'x'},{a:3,b:'y'}], 'b')
 * // => { x: [{a:1,b:'x'},{a:2,b:'x'}], y: [{a:3,b:'y'}] }
 */
function groupBy(arr, key) {
  return arr.reduce((acc, item) => {
    const groupKey = item[key];
    if (!acc[groupKey]) {
      acc[groupKey] = [];
    }
    acc[groupKey].push(item);
    return acc;
  }, {});
}

/**
 * Create a debounced version of a function.
 *
 * @param {Function} fn - Function to debounce
 * @param {number} waitMs - Debounce delay in milliseconds
 * @returns {Function} Debounced function
 */
function debounce(fn, waitMs) {
  let timer;
  return function (...args) {
    clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), waitMs);
  };
}

/**
 * Sanitize a string for use as a URL slug.
 *
 * @param {string} str - Input string
 * @returns {string} URL-safe slug
 *
 * @example
 * slugify('Hello World! How are you?') // => 'hello-world-how-are-you'
 */
function slugify(str) {
  return str
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Safely parse a JSON string, returning a default value on error.
 *
 * @param {string} jsonString - JSON string to parse
 * @param {*} [defaultValue=null] - Value to return if parsing fails
 * @returns {*} Parsed value or default
 */
function safeJsonParse(jsonString, defaultValue = null) {
  try {
    return JSON.parse(jsonString);
  } catch {
    return defaultValue;
  }
}

module.exports = {
  omit,
  pick,
  deepClone,
  deepMerge,
  capitalize,
  toSnakeCase,
  toCamelCase,
  truncate,
  sleep,
  retry,
  isNonEmptyString,
  isPlainObject,
  flattenObject,
  groupBy,
  debounce,
  slugify,
  safeJsonParse,
};
