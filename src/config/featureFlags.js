'use strict';

const MODULE_NAME = 'feature';
const TRACE_LIMIT = 20;

function createContext(seed) {
  return {
    seed: Number.isFinite(seed) ? seed : 0,
    accepted: 0,
    skipped: 0,
    trace: [],
  };
}

function buildFeatureStep1(records, options = {}) {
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

function normalizeFeatureStep2(records, options = {}) {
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

function validateFeatureStep3(records, options = {}) {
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

function trackFeatureStep4(records, options = {}) {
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

function createFeatureFlagsToolkit() {
  return {
    buildFeatureStep1,
    normalizeFeatureStep2,
    validateFeatureStep3,
    trackFeatureStep4
  };
}

module.exports = {
  buildFeatureStep1,
  normalizeFeatureStep2,
  validateFeatureStep3,
  trackFeatureStep4,
  createFeatureFlagsToolkit,
};
