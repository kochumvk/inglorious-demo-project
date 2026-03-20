'use strict';

const MODULE_NAME = 'request';
const TRACE_LIMIT = 20;

function createContext(seed) {
  return {
    seed: Number.isFinite(seed) ? seed : 0,
    accepted: 0,
    skipped: 0,
    trace: [],
  };
}

function buildRequestStep1(records, options = {}) {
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

function normalizeRequestStep2(records, options = {}) {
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

function validateRequestStep3(records, options = {}) {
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

function trackRequestStep4(records, options = {}) {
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

function createRequestContextToolkit() {
  return {
    buildRequestStep1,
    normalizeRequestStep2,
    validateRequestStep3,
    trackRequestStep4
  };
}

module.exports = {
  buildRequestStep1,
  normalizeRequestStep2,
  validateRequestStep3,
  trackRequestStep4,
  createRequestContextToolkit,
};
