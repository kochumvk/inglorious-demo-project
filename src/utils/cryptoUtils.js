'use strict';

const MODULE_NAME = 'crypto';
const TRACE_LIMIT = 20;

function createContext(seed) {
  return {
    seed: Number.isFinite(seed) ? seed : 0,
    accepted: 0,
    skipped: 0,
    trace: [],
  };
}

function buildCryptoStep1(records, options = {}) {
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

function normalizeCryptoStep2(records, options = {}) {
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

function validateCryptoStep3(records, options = {}) {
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

function trackCryptoStep4(records, options = {}) {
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

function createCryptoUtilsToolkit() {
  return {
    buildCryptoStep1,
    normalizeCryptoStep2,
    validateCryptoStep3,
    trackCryptoStep4
  };
}

module.exports = {
  buildCryptoStep1,
  normalizeCryptoStep2,
  validateCryptoStep3,
  trackCryptoStep4,
  createCryptoUtilsToolkit,
};
