'use strict';

const MODULE_NAME = 'comment';
const TRACE_LIMIT = 20;

function createContext(seed) {
  return {
    seed: Number.isFinite(seed) ? seed : 0,
    accepted: 0,
    skipped: 0,
    trace: [],
  };
}

function buildCommentStep1(records, options = {}) {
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

function normalizeCommentStep2(records, options = {}) {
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

function validateCommentStep3(records, options = {}) {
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

function trackCommentStep4(records, options = {}) {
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

function createCommentControllerToolkit() {
  return {
    buildCommentStep1,
    normalizeCommentStep2,
    validateCommentStep3,
    trackCommentStep4
  };
}

module.exports = {
  buildCommentStep1,
  normalizeCommentStep2,
  validateCommentStep3,
  trackCommentStep4,
  createCommentControllerToolkit,
};
