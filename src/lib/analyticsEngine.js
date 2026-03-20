'use strict';

/**
 * analyticsEngine.js
 * Core analytics computation engine: event ingestion, metric calculation,
 * funnel analysis, cohort tracking, and retention modelling.
 */

// ── constants ─────────────────────────────────────────────────────────────────

const ENGINE_VERSION = '2.0.0';
const MAX_EVENTS = 50000;
const MAX_PROPERTIES = 100;
const RETENTION_WINDOWS = [1, 7, 14, 30, 60, 90];
const FUNNEL_TIMEOUT_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

// ── tiny utilities ────────────────────────────────────────────────────────────

function assert(cond, msg) {
  if (!cond) throw new Error(`[analyticsEngine] ${msg}`);
}

function isString(v) { return typeof v === 'string'; }
function isNumber(v) { return typeof v === 'number' && isFinite(v); }
function isObject(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }

function pick(obj, keys) {
  return keys.reduce((acc, k) => { if (k in obj) acc[k] = obj[k]; return acc; }, {});
}

function omit(obj, keys) {
  const set = new Set(keys);
  return Object.fromEntries(Object.entries(obj).filter(([k]) => !set.has(k)));
}

function flatten(arr) { return [].concat(...arr); }

function unique(arr) { return [...new Set(arr)]; }

function sortAsc(arr, fn) { return [...arr].sort((a, b) => fn(a) - fn(b)); }

function clamp(v, lo, hi) { return Math.min(Math.max(v, lo), hi); }

function msToDay(ms) { return Math.floor(ms / 86400000); }

function dayKey(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function weekKey(ts) {
  const d = new Date(ts);
  const dow = d.getDay();
  const monday = new Date(d);
  monday.setDate(d.getDate() - ((dow + 6) % 7));
  return `W${dayKey(monday.getTime())}`;
}

function monthKey(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = clamp(Math.ceil((p / 100) * sorted.length) - 1, 0, sorted.length - 1);
  return sorted[idx];
}

function stddev(arr, mean) {
  if (arr.length < 2) return 0;
  const variance = arr.reduce((acc, v) => acc + (v - mean) ** 2, 0) / (arr.length - 1);
  return Math.sqrt(variance);
}

// ── event validation ──────────────────────────────────────────────────────────

const REQUIRED_EVENT_FIELDS = ['eventId', 'userId', 'eventName', 'ts'];

function validateEvent(raw) {
  const errors = [];
  for (const f of REQUIRED_EVENT_FIELDS) {
    if (raw[f] === undefined || raw[f] === null) errors.push(`missing field: ${f}`);
  }
  if (raw.eventId && !isString(raw.eventId)) errors.push('eventId must be a string');
  if (raw.userId && !isString(raw.userId)) errors.push('userId must be a string');
  if (raw.eventName && !isString(raw.eventName)) errors.push('eventName must be a string');
  if (raw.ts !== undefined && !isNumber(raw.ts)) errors.push('ts must be a number');
  if (raw.properties && !isObject(raw.properties)) errors.push('properties must be an object');
  if (raw.properties && Object.keys(raw.properties).length > MAX_PROPERTIES) {
    errors.push(`too many properties (max ${MAX_PROPERTIES})`);
  }
  return errors;
}

function normalizeEvent(raw) {
  return {
    eventId:    String(raw.eventId),
    userId:     String(raw.userId),
    sessionId:  raw.sessionId ? String(raw.sessionId) : null,
    eventName:  String(raw.eventName),
    ts:         Number(raw.ts),
    day:        dayKey(raw.ts),
    week:       weekKey(raw.ts),
    month:      monthKey(raw.ts),
    properties: raw.properties ? { ...raw.properties } : {},
    source:     raw.source || 'sdk',
  };
}

// ── event store ───────────────────────────────────────────────────────────────

function createEventStore() {
  return {
    events: [],
    byUser: {},       // userId → [eventIndex]
    byName: {},       // eventName → [eventIndex]
    byDay: {},        // dayKey → [eventIndex]
    idSet: new Set(),
    dropped: 0,
    invalid: 0,
  };
}

function ingestEvent(store, raw) {
  if (store.events.length >= MAX_EVENTS) { store.dropped++; return null; }

  const errors = validateEvent(raw);
  if (errors.length) { store.invalid++; return { errors }; }
  if (store.idSet.has(raw.eventId)) return null; // deduplicate

  const event = normalizeEvent(raw);
  const idx = store.events.length;
  store.events.push(event);
  store.idSet.add(event.eventId);

  if (!store.byUser[event.userId]) store.byUser[event.userId] = [];
  store.byUser[event.userId].push(idx);

  if (!store.byName[event.eventName]) store.byName[event.eventName] = [];
  store.byName[event.eventName].push(idx);

  if (!store.byDay[event.day]) store.byDay[event.day] = [];
  store.byDay[event.day].push(idx);

  return event;
}

function ingestBatch(store, raws) {
  const results = { ingested: 0, dropped: 0, invalid: 0, errors: [] };
  for (const raw of raws) {
    const r = ingestEvent(store, raw);
    if (!r) { results.dropped++; continue; }
    if (r.errors) { results.invalid++; results.errors.push({ raw, errors: r.errors }); continue; }
    results.ingested++;
  }
  return results;
}

function getEventsForUser(store, userId) {
  const indices = store.byUser[userId] || [];
  return sortAsc(indices.map((i) => store.events[i]), (e) => e.ts);
}

function getEventsForName(store, eventName) {
  const indices = store.byName[eventName] || [];
  return sortAsc(indices.map((i) => store.events[i]), (e) => e.ts);
}

function getEventsInRange(store, fromTs, toTs) {
  return store.events.filter((e) => e.ts >= fromTs && e.ts <= toTs);
}

function storeStats(store) {
  return {
    total: store.events.length,
    dropped: store.dropped,
    invalid: store.invalid,
    uniqueUsers: Object.keys(store.byUser).length,
    uniqueEventNames: Object.keys(store.byName).length,
    daysWithData: Object.keys(store.byDay).length,
  };
}

// ── metric calculation ────────────────────────────────────────────────────────

function countEvents(events, filters = {}) {
  let result = events;
  if (filters.eventName) result = result.filter((e) => e.eventName === filters.eventName);
  if (filters.userId) result = result.filter((e) => e.userId === filters.userId);
  if (filters.from) result = result.filter((e) => e.ts >= filters.from);
  if (filters.to) result = result.filter((e) => e.ts <= filters.to);
  if (filters.property) {
    const { key, value } = filters.property;
    result = result.filter((e) => e.properties[key] === value);
  }
  return result.length;
}

function uniqueUsers(events, filters = {}) {
  let result = events;
  if (filters.eventName) result = result.filter((e) => e.eventName === filters.eventName);
  if (filters.from) result = result.filter((e) => e.ts >= filters.from);
  if (filters.to) result = result.filter((e) => e.ts <= filters.to);
  return new Set(result.map((e) => e.userId)).size;
}

function eventRate(events, windowMs) {
  if (!events.length) return 0;
  const sorted = sortAsc(events, (e) => e.ts);
  const span = sorted[sorted.length - 1].ts - sorted[0].ts;
  if (span === 0) return events.length;
  return (events.length / span) * windowMs;
}

function numericPropertyStats(events, propKey) {
  const values = events
    .map((e) => e.properties[propKey])
    .filter((v) => isNumber(v))
    .sort((a, b) => a - b);

  if (!values.length) return null;

  const total = values.reduce((a, b) => a + b, 0);
  const mean = total / values.length;

  return {
    count: values.length,
    sum: total,
    mean,
    median: percentile(values, 50),
    p75: percentile(values, 75),
    p90: percentile(values, 90),
    p95: percentile(values, 95),
    p99: percentile(values, 99),
    min: values[0],
    max: values[values.length - 1],
    stddev: stddev(values, mean),
  };
}

function topPropertyValues(events, propKey, limit = 10) {
  const counts = {};
  for (const e of events) {
    const v = e.properties[propKey];
    if (v === undefined) continue;
    const key = String(v);
    counts[key] = (counts[key] || 0) + 1;
  }
  return Object.entries(counts)
    .sort(([, a], [, b]) => b - a)
    .slice(0, limit)
    .map(([value, count]) => ({ value, count }));
}

// ── time-series ───────────────────────────────────────────────────────────────

function timeSeries(events, granularity = 'day') {
  const keyFn = granularity === 'month' ? monthKey : granularity === 'week' ? weekKey : dayKey;
  const buckets = {};
  for (const e of events) {
    const k = keyFn(e.ts);
    if (!buckets[k]) buckets[k] = { period: k, count: 0, users: new Set() };
    buckets[k].count++;
    buckets[k].users.add(e.userId);
  }
  return Object.values(buckets)
    .sort((a, b) => a.period.localeCompare(b.period))
    .map((b) => ({ period: b.period, count: b.count, uniqueUsers: b.users.size }));
}

function rollingAverage(series, window = 7) {
  return series.map((point, i) => {
    const start = Math.max(0, i - window + 1);
    const slice = series.slice(start, i + 1);
    const avg = slice.reduce((s, p) => s + p.count, 0) / slice.length;
    return { ...point, rollingAvg: Math.round(avg * 100) / 100 };
  });
}

function fillGaps(series, granularity = 'day') {
  if (series.length < 2) return series;
  const result = [series[0]];
  for (let i = 1; i < series.length; i++) {
    const prev = new Date(series[i - 1].period);
    const curr = new Date(series[i].period);
    const diffDays = msToDay(curr - prev);
    for (let d = 1; d < diffDays; d++) {
      const fill = new Date(prev);
      fill.setDate(prev.getDate() + d);
      result.push({ period: dayKey(fill.getTime()), count: 0, uniqueUsers: 0 });
    }
    result.push(series[i]);
  }
  return result;
}

// ── funnel analysis ───────────────────────────────────────────────────────────

function analyzeFunnel(store, steps, options = {}) {
  assert(Array.isArray(steps) && steps.length >= 2, 'funnel requires at least 2 steps');
  const timeoutMs = options.timeoutMs || FUNNEL_TIMEOUT_MS;
  const userIds = options.userIds
    ? options.userIds
    : unique(store.events.map((e) => e.userId));

  const stepCounts = steps.map(() => 0);
  const stepUsers = steps.map(() => new Set());
  const conversionTimes = steps.slice(1).map(() => []);

  for (const userId of userIds) {
    const userEvents = getEventsForUser(store, userId);
    let stepIdx = 0;
    let stepTs = null;

    for (const event of userEvents) {
      if (stepIdx >= steps.length) break;

      const step = steps[stepIdx];
      const matches = event.eventName === step.eventName &&
        (!step.property || event.properties[step.property.key] === step.property.value);

      if (!matches) continue;

      if (stepIdx === 0) {
        if (options.from && event.ts < options.from) continue;
        if (options.to && event.ts > options.to) continue;
        stepTs = event.ts;
        stepCounts[0]++;
        stepUsers[0].add(userId);
        stepIdx = 1;
      } else {
        if (event.ts - stepTs > timeoutMs) { stepIdx = 0; continue; }
        const elapsed = event.ts - stepTs;
        stepCounts[stepIdx]++;
        stepUsers[stepIdx].add(userId);
        conversionTimes[stepIdx - 1].push(elapsed);
        stepTs = event.ts;
        stepIdx++;
      }
    }
  }

  return steps.map((step, i) => ({
    step: i + 1,
    name: step.eventName,
    count: stepCounts[i],
    uniqueUsers: stepUsers[i].size,
    conversionRate: i === 0 ? 1 : stepCounts[0] ? stepCounts[i] / stepCounts[0] : 0,
    dropoffRate: i === 0 ? 0 : stepCounts[i - 1] ? 1 - stepCounts[i] / stepCounts[i - 1] : 1,
    avgTimeToConvertMs: conversionTimes[i - 1]
      ? (conversionTimes[i - 1].length
        ? conversionTimes[i - 1].reduce((a, b) => a + b, 0) / conversionTimes[i - 1].length
        : null)
      : null,
  }));
}

// ── cohort analysis ───────────────────────────────────────────────────────────

function buildCohorts(store, cohortEvent, returnEvent, options = {}) {
  const granularity = options.granularity || 'week';
  const keyFn = granularity === 'month' ? monthKey : granularity === 'week' ? weekKey : dayKey;

  // Map userId → first occurrence of cohortEvent
  const cohortMap = {};
  for (const event of store.events) {
    if (event.eventName !== cohortEvent) continue;
    if (!cohortMap[event.userId] || event.ts < cohortMap[event.userId].ts) {
      cohortMap[event.userId] = { ts: event.ts, period: keyFn(event.ts) };
    }
  }

  // For each cohort period, track which users returned in each subsequent period
  const cohorts = {};
  for (const [userId, cohort] of Object.entries(cohortMap)) {
    if (!cohorts[cohort.period]) {
      cohorts[cohort.period] = { period: cohort.period, users: new Set(), retention: {} };
    }
    cohorts[cohort.period].users.add(userId);
  }

  for (const event of store.events) {
    if (event.eventName !== returnEvent) continue;
    const cohort = cohortMap[event.userId];
    if (!cohort) continue;
    const cohortEntry = cohorts[cohort.period];
    const returnPeriod = keyFn(event.ts);
    if (returnPeriod === cohort.period) continue;
    if (!cohortEntry.retention[returnPeriod]) cohortEntry.retention[returnPeriod] = new Set();
    cohortEntry.retention[returnPeriod].add(event.userId);
  }

  return Object.values(cohorts)
    .sort((a, b) => a.period.localeCompare(b.period))
    .map((c) => ({
      cohortPeriod: c.period,
      cohortSize: c.users.size,
      retention: Object.fromEntries(
        Object.entries(c.retention).map(([period, users]) => [
          period,
          { count: users.size, rate: c.users.size ? users.size / c.users.size : 0 },
        ])
      ),
    }));
}

// ── retention analysis ────────────────────────────────────────────────────────

function retentionCurve(store, activationEvent, options = {}) {
  const windows = options.windows || RETENTION_WINDOWS;
  const maxDayMs = Math.max(...windows) * 86400000;

  // activation day per user
  const activations = {};
  for (const event of store.events) {
    if (event.eventName !== activationEvent) continue;
    if (!activations[event.userId] || event.ts < activations[event.userId]) {
      activations[event.userId] = event.ts;
    }
  }

  const userIds = Object.keys(activations);
  const retained = windows.map(() => 0);

  for (const userId of userIds) {
    const activationTs = activations[userId];
    const userEvents = getEventsForUser(store, userId).filter(
      (e) => e.ts > activationTs && e.ts <= activationTs + maxDayMs
    );

    for (let wi = 0; wi < windows.length; wi++) {
      const windowStart = (wi === 0 ? 0 : windows[wi - 1]) * 86400000;
      const windowEnd = windows[wi] * 86400000;
      const active = userEvents.some(
        (e) => e.ts - activationTs >= windowStart && e.ts - activationTs <= windowEnd
      );
      if (active) retained[wi]++;
    }
  }

  return windows.map((day, i) => ({
    day,
    retained: retained[i],
    total: userIds.length,
    rate: userIds.length ? retained[i] / userIds.length : 0,
  }));
}

// ── session analysis ──────────────────────────────────────────────────────────

function sessionize(userEvents, gapMs = 30 * 60 * 1000) {
  if (!userEvents.length) return [];
  const sorted = sortAsc(userEvents, (e) => e.ts);
  const sessions = [];
  let current = { events: [sorted[0]], startTs: sorted[0].ts, endTs: sorted[0].ts };

  for (let i = 1; i < sorted.length; i++) {
    const e = sorted[i];
    if (e.ts - current.endTs > gapMs) {
      sessions.push(current);
      current = { events: [e], startTs: e.ts, endTs: e.ts };
    } else {
      current.events.push(e);
      current.endTs = e.ts;
    }
  }
  sessions.push(current);
  return sessions.map((s, i) => ({
    sessionIndex: i,
    startTs: s.startTs,
    endTs: s.endTs,
    durationMs: s.endTs - s.startTs,
    eventCount: s.events.length,
    events: s.events,
  }));
}

function sessionMetrics(store, userId) {
  const userEvents = getEventsForUser(store, userId);
  const sessions = sessionize(userEvents);
  if (!sessions.length) return null;
  const durations = sessions.map((s) => s.durationMs).sort((a, b) => a - b);
  const mean = durations.reduce((a, b) => a + b, 0) / durations.length;
  return {
    userId,
    sessionCount: sessions.length,
    totalDurationMs: durations.reduce((a, b) => a + b, 0),
    avgDurationMs: mean,
    medianDurationMs: percentile(durations, 50),
    avgEventsPerSession: sessions.reduce((s, sess) => s + sess.eventCount, 0) / sessions.length,
  };
}

// ── path analysis ─────────────────────────────────────────────────────────────

function topPaths(store, options = {}) {
  const depth = clamp(options.depth || 3, 2, 10);
  const limit = options.limit || 20;
  const pathCounts = {};

  const userIds = unique(store.events.map((e) => e.userId));
  for (const userId of userIds) {
    const events = getEventsForUser(store, userId);
    for (let i = 0; i <= events.length - depth; i++) {
      const path = events.slice(i, i + depth).map((e) => e.eventName).join(' → ');
      pathCounts[path] = (pathCounts[path] || 0) + 1;
    }
  }

  return Object.entries(pathCounts)
    .sort(([, a], [, b]) => b - a)
    .slice(0, limit)
    .map(([path, count]) => ({ path, count }));
}

// ── anomaly detection ─────────────────────────────────────────────────────────

function detectAnomalies(series, options = {}) {
  const sensitivity = options.sensitivity || 2.5;
  if (series.length < 7) return [];

  const counts = series.map((p) => p.count);
  const mean = counts.reduce((a, b) => a + b, 0) / counts.length;
  const sd = stddev(counts, mean);
  const threshold = sensitivity * sd;

  return series
    .map((point, i) => {
      const deviation = Math.abs(point.count - mean);
      return deviation > threshold
        ? { ...point, mean: Math.round(mean), stddev: Math.round(sd), deviation, anomaly: true }
        : null;
    })
    .filter(Boolean);
}

// ── engine factory ────────────────────────────────────────────────────────────

function createEngine(options = {}) {
  const store = createEventStore();

  return {
    version: ENGINE_VERSION,

    ingest(raw) { return ingestEvent(store, raw); },
    ingestBatch(raws) { return ingestBatch(store, raws); },
    stats() { return storeStats(store); },

    count(filters) { return countEvents(store.events, filters); },
    uniqueUsers(filters) { return uniqueUsers(store.events, filters); },
    eventRate(eventName, windowMs) {
      return eventRate(getEventsForName(store, eventName), windowMs);
    },
    propertyStats(eventName, propKey) {
      return numericPropertyStats(getEventsForName(store, eventName), propKey);
    },
    topValues(eventName, propKey, limit) {
      return topPropertyValues(getEventsForName(store, eventName), propKey, limit);
    },

    timeSeries(eventName, granularity, fillGapsOpt) {
      const events = eventName ? getEventsForName(store, eventName) : store.events;
      const series = timeSeries(events, granularity);
      return fillGapsOpt ? fillGaps(series, granularity) : series;
    },
    rollingAverage(series, window) { return rollingAverage(series, window); },
    anomalies(series, opts) { return detectAnomalies(series, opts); },

    funnel(steps, opts) { return analyzeFunnel(store, steps, opts); },
    cohorts(cohortEvent, returnEvent, opts) { return buildCohorts(store, cohortEvent, returnEvent, opts); },
    retention(activationEvent, opts) { return retentionCurve(store, activationEvent, opts); },

    sessions(userId) { return sessionize(getEventsForUser(store, userId)); },
    sessionMetrics(userId) { return sessionMetrics(store, userId); },
    topPaths(opts) { return topPaths(store, opts); },

    range(fromTs, toTs) { return getEventsInRange(store, fromTs, toTs); },
    userEvents(userId) { return getEventsForUser(store, userId); },
  };
}

// ── exports ───────────────────────────────────────────────────────────────────

module.exports = {
  ENGINE_VERSION,
  createEngine,
  // low-level exports for testing
  validateEvent,
  normalizeEvent,
  createEventStore,
  ingestEvent,
  ingestBatch,
  countEvents,
  uniqueUsers,
  timeSeries,
  rollingAverage,
  fillGaps,
  detectAnomalies,
  analyzeFunnel,
  buildCohorts,
  retentionCurve,
  sessionize,
  sessionMetrics,
  topPaths,
  numericPropertyStats,
  topPropertyValues,
};
