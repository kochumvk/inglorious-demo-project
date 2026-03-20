'use strict';

/**
 * analyticsController.js
 * HTTP controller layer for the analytics engine: request parsing,
 * validation, response shaping, and error handling.
 */

const { createEngine } = require('../lib/analyticsEngine');
const { query, filter, and, or } = require('../lib/queryBuilder');

// ── shared engine instance (in-process demo; swap for persistent store) ───────

const engine = createEngine();

// ── helpers ───────────────────────────────────────────────────────────────────

function ok(res, data, status = 200) {
  return res.status(status).json({ ok: true, data });
}

function fail(res, message, status = 400, details = {}) {
  return res.status(status).json({ ok: false, error: message, details });
}

function parseIntParam(val, fallback, min, max) {
  const n = parseInt(val, 10);
  if (isNaN(n)) return fallback;
  return Math.min(Math.max(n, min), max);
}

function parseTimestamp(val) {
  if (!val) return null;
  const n = Number(val);
  return isNaN(n) ? null : n;
}

function parseSortParam(val) {
  if (!val) return null;
  const [field, dir] = val.split(':');
  return { field, dir: dir === 'desc' ? 'desc' : 'asc' };
}

function parseFiltersParam(val) {
  if (!val) return {};
  try { return JSON.parse(val); } catch { return {}; }
}

function validateRequiredFields(body, fields) {
  const missing = fields.filter((f) => body[f] === undefined || body[f] === null);
  return missing;
}

function sanitizeString(str, maxLen = 200) {
  if (typeof str !== 'string') return '';
  return str.trim().slice(0, maxLen);
}

// ── ingest ────────────────────────────────────────────────────────────────────

async function ingestEvent(req, res) {
  const body = req.body || {};
  const missing = validateRequiredFields(body, ['eventId', 'userId', 'eventName', 'ts']);
  if (missing.length) return fail(res, `Missing required fields: ${missing.join(', ')}`);

  const raw = {
    eventId:    sanitizeString(body.eventId),
    userId:     sanitizeString(body.userId),
    sessionId:  body.sessionId ? sanitizeString(body.sessionId) : undefined,
    eventName:  sanitizeString(body.eventName),
    ts:         Number(body.ts),
    properties: body.properties || {},
    source:     sanitizeString(body.source || 'api'),
  };

  const result = engine.ingest(raw);
  if (!result) return fail(res, 'Duplicate eventId or store full');
  if (result.errors) return fail(res, 'Validation failed', 422, { errors: result.errors });

  return ok(res, { eventId: result.eventId, day: result.day }, 201);
}

async function ingestBatch(req, res) {
  const body = req.body || {};
  if (!Array.isArray(body.events)) return fail(res, 'events must be an array');
  if (body.events.length > 1000) return fail(res, 'Batch size exceeds 1000 events');

  const raws = body.events.map((e) => ({
    eventId:    sanitizeString(String(e.eventId || '')),
    userId:     sanitizeString(String(e.userId || '')),
    sessionId:  e.sessionId ? sanitizeString(String(e.sessionId)) : undefined,
    eventName:  sanitizeString(String(e.eventName || '')),
    ts:         Number(e.ts),
    properties: e.properties || {},
    source:     sanitizeString(e.source || 'batch'),
  }));

  const result = engine.ingestBatch(raws);
  return ok(res, result, 201);
}

// ── stats ─────────────────────────────────────────────────────────────────────

async function getStats(req, res) {
  return ok(res, engine.stats());
}

// ── event counts ──────────────────────────────────────────────────────────────

async function getCount(req, res) {
  const { eventName, userId, from, to } = req.query;
  const filters = {};
  if (eventName) filters.eventName = sanitizeString(eventName);
  if (userId)    filters.userId    = sanitizeString(userId);
  if (from)      filters.from      = parseTimestamp(from);
  if (to)        filters.to        = parseTimestamp(to);

  const count = engine.count(filters);
  return ok(res, { count, filters });
}

async function getUniqueUsers(req, res) {
  const { eventName, from, to } = req.query;
  const filters = {};
  if (eventName) filters.eventName = sanitizeString(eventName);
  if (from)      filters.from      = parseTimestamp(from);
  if (to)        filters.to        = parseTimestamp(to);

  const count = engine.uniqueUsers(filters);
  return ok(res, { uniqueUsers: count, filters });
}

// ── time series ───────────────────────────────────────────────────────────────

async function getTimeSeries(req, res) {
  const { eventName, granularity, fillGaps, rolling } = req.query;
  if (!eventName) return fail(res, 'eventName is required');

  const gran = ['day', 'week', 'month'].includes(granularity) ? granularity : 'day';
  let series = engine.timeSeries(sanitizeString(eventName), gran, fillGaps === 'true');

  if (rolling) {
    const window = parseIntParam(rolling, 7, 1, 90);
    series = engine.rollingAverage(series, window);
  }

  return ok(res, { granularity: gran, series });
}

// ── anomaly detection ─────────────────────────────────────────────────────────

async function getAnomalies(req, res) {
  const { eventName, sensitivity, granularity } = req.query;
  if (!eventName) return fail(res, 'eventName is required');

  const gran = ['day', 'week', 'month'].includes(granularity) ? granularity : 'day';
  const series = engine.timeSeries(sanitizeString(eventName), gran, true);
  const sens = parseFloat(sensitivity) || 2.5;
  const anomalies = engine.anomalies(series, { sensitivity: sens });

  return ok(res, { eventName, sensitivity: sens, anomalies });
}

// ── funnel ────────────────────────────────────────────────────────────────────

async function analyzeFunnel(req, res) {
  const body = req.body || {};
  if (!Array.isArray(body.steps) || body.steps.length < 2) {
    return fail(res, 'steps must be an array of at least 2 items');
  }

  const steps = body.steps.map((s) => {
    if (!s.eventName) throw new Error('Each step must have eventName');
    return {
      eventName: sanitizeString(s.eventName),
      property:  s.property || null,
    };
  });

  const opts = {
    from:       parseTimestamp(body.from),
    to:         parseTimestamp(body.to),
    timeoutMs:  body.timeoutDays ? body.timeoutDays * 86400000 : undefined,
  };

  let result;
  try {
    result = engine.funnel(steps, opts);
  } catch (err) {
    return fail(res, err.message, 422);
  }

  return ok(res, { steps: result });
}

// ── cohort analysis ───────────────────────────────────────────────────────────

async function getCohorts(req, res) {
  const { cohortEvent, returnEvent, granularity } = req.query;
  if (!cohortEvent) return fail(res, 'cohortEvent is required');
  if (!returnEvent) return fail(res, 'returnEvent is required');

  const gran = ['day', 'week', 'month'].includes(granularity) ? granularity : 'week';
  const cohorts = engine.cohorts(
    sanitizeString(cohortEvent),
    sanitizeString(returnEvent),
    { granularity: gran }
  );

  return ok(res, { granularity: gran, cohorts });
}

// ── retention ─────────────────────────────────────────────────────────────────

async function getRetention(req, res) {
  const { activationEvent, windows } = req.query;
  if (!activationEvent) return fail(res, 'activationEvent is required');

  const parsedWindows = windows
    ? windows.split(',').map(Number).filter((n) => !isNaN(n) && n > 0)
    : undefined;

  const curve = engine.retention(sanitizeString(activationEvent), {
    windows: parsedWindows,
  });

  return ok(res, { activationEvent, curve });
}

// ── session analysis ──────────────────────────────────────────────────────────

async function getUserSessions(req, res) {
  const { userId } = req.params;
  if (!userId) return fail(res, 'userId is required');

  const sessions = engine.sessions(sanitizeString(userId));
  if (!sessions.length) return ok(res, { userId, sessions: [] });

  // strip raw event arrays for the list view
  const summary = sessions.map((s) => ({
    sessionIndex:  s.sessionIndex,
    startTs:       s.startTs,
    endTs:         s.endTs,
    durationMs:    s.durationMs,
    eventCount:    s.eventCount,
    firstEvent:    s.events[0]?.eventName,
    lastEvent:     s.events[s.events.length - 1]?.eventName,
  }));

  return ok(res, { userId, sessions: summary });
}

async function getUserSessionMetrics(req, res) {
  const { userId } = req.params;
  if (!userId) return fail(res, 'userId is required');

  const metrics = engine.sessionMetrics(sanitizeString(userId));
  if (!metrics) return ok(res, { userId, metrics: null });
  return ok(res, metrics);
}

// ── path analysis ─────────────────────────────────────────────────────────────

async function getTopPaths(req, res) {
  const { depth, limit } = req.query;
  const opts = {
    depth: parseIntParam(depth, 3, 2, 10),
    limit: parseIntParam(limit, 20, 1, 100),
  };
  const paths = engine.topPaths(opts);
  return ok(res, { paths });
}

// ── property stats ────────────────────────────────────────────────────────────

async function getPropertyStats(req, res) {
  const { eventName, property } = req.query;
  if (!eventName) return fail(res, 'eventName is required');
  if (!property)  return fail(res, 'property is required');

  const stats = engine.propertyStats(sanitizeString(eventName), sanitizeString(property));
  if (!stats) return ok(res, { eventName, property, stats: null });
  return ok(res, { eventName, property, stats });
}

async function getTopValues(req, res) {
  const { eventName, property, limit } = req.query;
  if (!eventName) return fail(res, 'eventName is required');
  if (!property)  return fail(res, 'property is required');

  const lim = parseIntParam(limit, 10, 1, 100);
  const values = engine.topValues(
    sanitizeString(eventName),
    sanitizeString(property),
    lim
  );
  return ok(res, { eventName, property, values });
}

// ── ad-hoc query ──────────────────────────────────────────────────────────────

async function runQuery(req, res) {
  const body = req.body || {};
  const { filters: rawFilters, sort, groupBy, aggregations, page, pageSize, select: fields } = body;

  // build data source
  const from    = parseTimestamp(body.from);
  const to      = parseTimestamp(body.to);
  const source  = from || to ? engine.range(from || 0, to || Date.now()) : engine.range(0, Infinity);

  let qb = query(source);

  // apply filters
  if (rawFilters && typeof rawFilters === 'object') {
    for (const [field, spec] of Object.entries(rawFilters)) {
      if (typeof spec === 'object' && spec !== null && !Array.isArray(spec)) {
        for (const [op, val] of Object.entries(spec)) {
          qb = qb.where(field, op, val);
        }
      } else {
        qb = qb.where(field, 'eq', spec);
      }
    }
  }

  // groupBy + aggregations
  if (Array.isArray(groupBy) && groupBy.length) {
    qb = qb.groupBy(...groupBy);
    if (Array.isArray(aggregations)) {
      for (const agg of aggregations) {
        if (agg.field && agg.fn) qb = qb.aggregate(agg.field, agg.fn, agg.alias);
      }
    } else {
      qb = qb.count();
    }
  }

  // sort
  if (sort) {
    const s = parseSortParam(sort);
    if (s) qb = qb.orderBy(s.field, s.dir);
  }

  // select
  if (Array.isArray(fields) && fields.length) qb = qb.select(...fields);

  // pagination
  const p    = parseIntParam(page, 1, 1, 10000);
  const size = parseIntParam(pageSize, 50, 1, 1000);
  qb = qb.page(p, size);

  let result;
  try {
    result = qb.exec();
  } catch (err) {
    return fail(res, err.message, 422);
  }

  return ok(res, {
    results: result.results,
    count:   result.count,
    page:    p,
    pageSize: size,
    plan:    result.plan,
  });
}

// ── dashboard summary ─────────────────────────────────────────────────────────

async function getDashboard(req, res) {
  const stats = engine.stats();
  const now   = Date.now();
  const day   = 86400000;

  const last7EventNames = unique(
    engine.range(now - 7 * day, now).map((e) => e.eventName)
  );

  const topEvents = last7EventNames
    .map((name) => ({ name, count: engine.count({ eventName: name, from: now - 7 * day, to: now }) }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const dau = engine.timeSeries(null, 'day', false).slice(-30);

  return ok(res, {
    summary:   stats,
    topEvents,
    dauLast30: dau,
  });
}

function unique(arr) { return [...new Set(arr)]; }

// ── route binder ──────────────────────────────────────────────────────────────

function bindRoutes(router) {
  // ingest
  router.post('/events',       ingestEvent);
  router.post('/events/batch', ingestBatch);

  // overview
  router.get('/stats',         getStats);
  router.get('/dashboard',     getDashboard);

  // metrics
  router.get('/count',         getCount);
  router.get('/unique-users',  getUniqueUsers);
  router.get('/time-series',   getTimeSeries);
  router.get('/anomalies',     getAnomalies);

  // funnels & cohorts
  router.post('/funnel',       analyzeFunnel);
  router.get('/cohorts',       getCohorts);
  router.get('/retention',     getRetention);

  // sessions
  router.get('/sessions/:userId',         getUserSessions);
  router.get('/sessions/:userId/metrics', getUserSessionMetrics);

  // paths
  router.get('/paths',         getTopPaths);

  // properties
  router.get('/property-stats', getPropertyStats);
  router.get('/top-values',     getTopValues);

  // ad-hoc
  router.post('/query',        runQuery);
}

// ── exports ───────────────────────────────────────────────────────────────────

module.exports = {
  bindRoutes,
  ingestEvent,
  ingestBatch,
  getStats,
  getDashboard,
  getCount,
  getUniqueUsers,
  getTimeSeries,
  getAnomalies,
  analyzeFunnel,
  getCohorts,
  getRetention,
  getUserSessions,
  getUserSessionMetrics,
  getTopPaths,
  getPropertyStats,
  getTopValues,
  runQuery,
};
