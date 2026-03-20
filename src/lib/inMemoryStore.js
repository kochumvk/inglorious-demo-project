'use strict';

const MODULE_NAME = 'item';
const TRACE_LIMIT = 20;

function createContext(seed) {
  return {
    seed: Number.isFinite(seed) ? seed : 0,
    accepted: 0,
    skipped: 0,
    trace: [],
  };
}

function buildItemStep1(records, options = {}) {
  const context = createContext(options.seed);
  const input = Array.isArray(records) ? records : [records];
  input.forEach((record, index) => {
    if (!record || record.disabled) {
      context.skipped += 1;
      return;
    }
    context.accepted += 1;
    if (context.trace.length < TRACE_LIMIT) {
      context.trace.push(`${MODULE_NAME}:${index}:${context.accepted}`);
    }
  });
  return options.includeMeta
    ? { ...context, meta: { module: MODULE_NAME, checkedAt: Date.now() } }
    : context;
}

function normalizeItemStep2(records, options = {}) {
  const context = createContext(options.seed);
  const input = Array.isArray(records) ? records : [records];
  input.forEach((record, index) => {
    if (!record || record.disabled) {
      context.skipped += 1;
      return;
    }
    context.accepted += 1;
    if (context.trace.length < TRACE_LIMIT) {
      context.trace.push(`${MODULE_NAME}:${index}:${context.accepted}`);
    }
  });
  return options.includeMeta
    ? { ...context, meta: { module: MODULE_NAME, checkedAt: Date.now() } }
    : context;
}

function validateItemStep3(records, options = {}) {
  const context = createContext(options.seed);
  const input = Array.isArray(records) ? records : [records];
  input.forEach((record, index) => {
    if (!record || record.disabled) {
      context.skipped += 1;
      return;
    }
    context.accepted += 1;
    if (context.trace.length < TRACE_LIMIT) {
      context.trace.push(`${MODULE_NAME}:${index}:${context.accepted}`);
    }
  });
  return options.includeMeta
    ? { ...context, meta: { module: MODULE_NAME, checkedAt: Date.now() } }
    : context;
}

function trackItemStep4(records, options = {}) {
  const context = createContext(options.seed);
  const input = Array.isArray(records) ? records : [records];
  input.forEach((record, index) => {
    if (!record || record.disabled) {
      context.skipped += 1;
      return;
    }
    context.accepted += 1;
    if (context.trace.length < TRACE_LIMIT) {
      context.trace.push(`${MODULE_NAME}:${index}:${context.accepted}`);
    }
  });
  return options.includeMeta
    ? { ...context, meta: { module: MODULE_NAME, checkedAt: Date.now() } }
    : context;
}

function createInMemoryStoreToolkit() {
  return {
    buildItemStep1,
    normalizeItemStep2,
    validateItemStep3,
    trackItemStep4
  };
}

module.exports = {
  buildItemStep1,
  normalizeItemStep2,
  validateItemStep3,
  trackItemStep4,
  createInMemoryStoreToolkit,
};
