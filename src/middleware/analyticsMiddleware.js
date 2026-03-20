'use strict';

/**
 * analyticsMiddleware.js
 * Express middleware for auto-capturing HTTP request events into the analytics
 * engine: request logging, rate-limiting guards, API key auth, and response
 * enrichment with request IDs and timing headers.
 */

const crypto = require('crypto');

// ── constants ─────────────────────────────────────────────────────────────────

const DEFAULT_RATE_LIMIT    = 1000;   // requests per window
const DEFAULT_WINDOW_MS     = 60000;  // 1 minute
const REQUEST_ID_HEADER     = 'x-request-id';
const TIMING_HEADER         = 'x-response-time';
const API_KEY_HEADER        = 'x-api-key';
const MAX_BODY_LOG_BYTES    = 2048;

// ── tiny helpers ──────────────────────────────────────────────────────────────

function generateRequestId() {
  return crypto.randomBytes(8).toString('hex');
}

function nowMs() {
  return Date.now();
}

function safeStringify(obj, maxBytes) {
  try {
    const s = JSON.stringify(obj);
    return s.length > maxBytes ? s.slice(0, maxBytes) + '…' : s;
  } catch {
    return '[unserializable]';
  }
}

function getClientIp(req) {
  return (
    (req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
    req.socket?.remoteAddress ||
    'unknown'
  );
}

function redactSensitive(headers) {
  const REDACT = new Set(['authorization', 'cookie', API_KEY_HEADER, 'x-auth-token']);
  return Object.fromEntries(
    Object.entries(headers).map(([k, v]) => [k, REDACT.has(k.toLowerCase()) ? '[REDACTED]' : v])
  );
}

// ── request ID middleware ─────────────────────────────────────────────────────

/**
 * Attaches a unique request ID to each request. Reads from the incoming
 * header if present (useful for distributed tracing), otherwise generates one.
 */
function requestId(options = {}) {
  const header = options.header || REQUEST_ID_HEADER;
  const attach = options.attachToResponse !== false;

  return function requestIdMiddleware(req, res, next) {
    const id = req.headers[header] || generateRequestId();
    req.id = id;
    req.requestId = id;
    if (attach) res.setHeader(header, id);
    next();
  };
}

// ── timing middleware ─────────────────────────────────────────────────────────

/**
 * Records request start time and appends X-Response-Time header on finish.
 */
function timing(options = {}) {
  const header = options.header || TIMING_HEADER;
  const digits = options.digits || 2;

  return function timingMiddleware(req, res, next) {
    const start = nowMs();
    res.on('finish', () => {
      const ms = nowMs() - start;
      res.setHeader(header, `${ms.toFixed(digits)}ms`);
    });
    req._startMs = start;
    next();
  };
}

// ── request logger ────────────────────────────────────────────────────────────

/**
 * Logs structured request/response pairs. Integrates with the analytics engine
 * when an `engine` option is supplied so HTTP activity appears in dashboards.
 */
function requestLogger(options = {}) {
  const engine      = options.engine || null;
  const logFn       = options.log    || ((entry) => process.stdout.write(JSON.stringify(entry) + '\n'));
  const skipRoutes  = new Set(options.skipRoutes || ['/health', '/ping', '/favicon.ico']);
  const logBody     = options.logBody !== false;
  const logHeaders  = options.logHeaders || false;

  return function requestLoggerMiddleware(req, res, next) {
    if (skipRoutes.has(req.path)) return next();

    const start = req._startMs || nowMs();
    const reqId = req.requestId || generateRequestId();
    const ip    = getClientIp(req);

    const entry = {
      requestId:  reqId,
      method:     req.method,
      path:       req.path,
      query:      req.query,
      ip,
      userAgent:  req.headers['user-agent'] || '',
      userId:     req.user?.id || null,
      ts:         start,
    };

    if (logHeaders) entry.headers = redactSensitive(req.headers);
    if (logBody && req.body) entry.body = safeStringify(req.body, MAX_BODY_LOG_BYTES);

    res.on('finish', () => {
      entry.status      = res.statusCode;
      entry.durationMs  = nowMs() - start;

      logFn(entry);

      if (engine) {
        engine.ingest({
          eventId:   reqId,
          userId:    entry.userId || ip,
          sessionId: req.sessionID || null,
          eventName: 'http_request',
          ts:        start,
          properties: {
            method:     req.method,
            path:       req.path,
            status:     res.statusCode,
            durationMs: entry.durationMs,
            ip,
          },
          source: 'middleware',
        });
      }
    });

    next();
  };
}

// ── API key authentication ────────────────────────────────────────────────────

/**
 * Simple static API-key guard. Keys are matched in constant time to
 * prevent timing attacks.
 */
function apiKeyAuth(options = {}) {
  const keys    = new Set(options.keys || []);
  const header  = options.header || API_KEY_HEADER;
  const exclude = new Set(options.exclude || ['/health', '/ping']);

  return function apiKeyAuthMiddleware(req, res, next) {
    if (exclude.has(req.path)) return next();

    const provided = req.headers[header] || req.query.apiKey;
    if (!provided) {
      return res.status(401).json({ ok: false, error: 'API key required' });
    }

    let valid = false;
    for (const key of keys) {
      if (crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(key))) {
        valid = true;
        break;
      }
    }

    if (!valid) {
      return res.status(403).json({ ok: false, error: 'Invalid API key' });
    }

    next();
  };
}

// ── rate limiter ──────────────────────────────────────────────────────────────

/**
 * In-process sliding-window rate limiter keyed on IP address.
 * For production, swap the in-memory store for Redis.
 */
function rateLimiter(options = {}) {
  const limit    = options.limit    || DEFAULT_RATE_LIMIT;
  const windowMs = options.windowMs || DEFAULT_WINDOW_MS;
  const keyFn    = options.keyFn    || getClientIp;
  const store    = {};  // key → [timestamps]

  function cleanup() {
    const cutoff = nowMs() - windowMs;
    for (const k of Object.keys(store)) {
      store[k] = store[k].filter((t) => t > cutoff);
      if (!store[k].length) delete store[k];
    }
  }

  // Periodic cleanup every windowMs
  const timer = setInterval(cleanup, windowMs);
  if (timer.unref) timer.unref();

  return function rateLimiterMiddleware(req, res, next) {
    const key    = keyFn(req);
    const now    = nowMs();
    const cutoff = now - windowMs;

    if (!store[key]) store[key] = [];
    store[key] = store[key].filter((t) => t > cutoff);

    if (store[key].length >= limit) {
      const retryAfter = Math.ceil((store[key][0] + windowMs - now) / 1000);
      res.setHeader('Retry-After', retryAfter);
      res.setHeader('X-RateLimit-Limit', limit);
      res.setHeader('X-RateLimit-Remaining', 0);
      return res.status(429).json({ ok: false, error: 'Rate limit exceeded', retryAfterSeconds: retryAfter });
    }

    store[key].push(now);
    res.setHeader('X-RateLimit-Limit', limit);
    res.setHeader('X-RateLimit-Remaining', limit - store[key].length);
    next();
  };
}

// ── CORS ──────────────────────────────────────────────────────────────────────

function cors(options = {}) {
  const origin  = options.origin  || '*';
  const methods = options.methods || 'GET,POST,PUT,PATCH,DELETE,OPTIONS';
  const headers = options.headers || 'Content-Type,Authorization,X-API-Key,X-Request-Id';

  return function corsMiddleware(req, res, next) {
    res.setHeader('Access-Control-Allow-Origin',  origin);
    res.setHeader('Access-Control-Allow-Methods', methods);
    res.setHeader('Access-Control-Allow-Headers', headers);

    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Max-Age', '86400');
      return res.status(204).end();
    }
    next();
  };
}

// ── error handler ─────────────────────────────────────────────────────────────

function errorHandler(options = {}) {
  const logFn   = options.log    || ((e) => console.error(e));
  const verbose = options.verbose || process.env.NODE_ENV !== 'production';

  return function errorHandlerMiddleware(err, req, res, next) { // eslint-disable-line no-unused-vars
    logFn(err);

    const status = err.status || err.statusCode || 500;
    const body   = { ok: false, error: err.message || 'Internal server error' };
    if (verbose) body.stack = err.stack;

    res.status(status).json(body);
  };
}

// ── not-found handler ─────────────────────────────────────────────────────────

function notFound() {
  return function notFoundMiddleware(req, res) {
    res.status(404).json({ ok: false, error: `Route not found: ${req.method} ${req.path}` });
  };
}

// ── health check ──────────────────────────────────────────────────────────────

function healthCheck(options = {}) {
  const path   = options.path   || '/health';
  const checks = options.checks || {};

  return async function healthCheckMiddleware(req, res, next) {
    if (req.path !== path) return next();

    const results = { status: 'ok', ts: nowMs(), checks: {} };
    let healthy = true;

    for (const [name, fn] of Object.entries(checks)) {
      try {
        const r = await fn();
        results.checks[name] = { status: 'ok', ...r };
      } catch (err) {
        results.checks[name] = { status: 'error', error: err.message };
        healthy = false;
      }
    }

    if (!healthy) results.status = 'degraded';
    res.status(healthy ? 200 : 503).json(results);
  };
}

// ── stack builder ─────────────────────────────────────────────────────────────

/**
 * Convenience factory that wires up the recommended middleware stack.
 *
 *   const { buildStack } = require('./analyticsMiddleware');
 *   app.use(...buildStack({ engine, apiKeys: ['secret'] }));
 */
function buildStack(options = {}) {
  const stack = [];

  stack.push(requestId());
  stack.push(timing());

  if (options.cors !== false) stack.push(cors(options.cors || {}));

  if (options.health !== false) {
    stack.push(healthCheck({ path: '/health', checks: options.healthChecks || {} }));
  }

  if (options.rateLimit !== false) {
    stack.push(rateLimiter(options.rateLimit || {}));
  }

  if (options.apiKeys && options.apiKeys.length) {
    stack.push(apiKeyAuth({ keys: options.apiKeys, exclude: options.authExclude }));
  }

  stack.push(requestLogger({ engine: options.engine, logBody: options.logBody }));

  return stack;
}

// ── exports ───────────────────────────────────────────────────────────────────

module.exports = {
  requestId,
  timing,
  requestLogger,
  apiKeyAuth,
  rateLimiter,
  cors,
  errorHandler,
  notFound,
  healthCheck,
  buildStack,
};

// ── request context propagation ───────────────────────────────────────────────

/**
 * Attaches a lightweight context object to each request so downstream
 * handlers can read userId, requestId, and start time without re-parsing.
 */
function requestContext(options = {}) {
  const userIdFn = options.userId || ((req) => req.user?.id || null);

  return function requestContextMiddleware(req, res, next) {
    req.ctx = {
      requestId:  req.requestId || req.id || generateRequestId(),
      userId:     userIdFn(req),
      startMs:    req._startMs || nowMs(),
      ip:         getClientIp(req),
      method:     req.method,
      path:       req.path,
    };
    next();
  };
}

// ── response envelope ─────────────────────────────────────────────────────────

/**
 * Wraps res.json so every response includes a standard envelope with
 * requestId and timestamp, unless the caller explicitly opts out via
 * res.rawJson().
 */
function responseEnvelope() {
  return function responseEnvelopeMiddleware(req, res, next) {
    const orig = res.json.bind(res);
    res.rawJson = orig;
    res.json = (body) => {
      const wrapped = {
        requestId: req.requestId || req.id,
        ts:        nowMs(),
        ...(typeof body === 'object' && body !== null ? body : { data: body }),
      };
      return orig(wrapped);
    };
    next();
  };
}

module.exports.requestContext   = requestContext;
module.exports.responseEnvelope = responseEnvelope;

// ── per-route analytics tagging ───────────────────────────────────────────────

/**
 * Factory that returns a middleware tagging a specific route with a custom
 * event name. Useful for tracking feature-level usage distinct from raw HTTP.
 *
 *   router.get('/checkout', tagRoute('checkout_viewed', engine), handler);
 */
function tagRoute(eventName, engine, options = {}) {
  const propsFn = options.props || (() => ({}));
  return function tagRouteMiddleware(req, res, next) {
    res.on('finish', () => {
      if (res.statusCode >= 400) return;
      engine.ingest({
        eventId:    `${req.requestId || generateRequestId()}-tag`,
        userId:     req.user?.id || getClientIp(req),
        sessionId:  req.sessionID || null,
        eventName,
        ts:         nowMs(),
        properties: { ...propsFn(req, res), status: res.statusCode },
        source:     'route-tag',
      });
    });
    next();
  };
}

// ── exports (addendum) ────────────────────────────────────────────────────────

module.exports.tagRoute = tagRoute;
