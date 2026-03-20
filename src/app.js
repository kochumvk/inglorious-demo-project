'use strict';

/**
 * Inglorious Demo Project — Express Application Factory
 *
 * Creates and configures the Express application instance with all
 * middleware, routes, and error handlers attached.
 */

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');

const config = require('./config');
const routes = require('./routes');
const errorHandler = require('./middleware/errorHandler');
const rateLimiter = require('./middleware/rateLimiter');
const logger = require('./utils/logger');

/**
 * Create and configure the Express application.
 *
 * @returns {express.Application} Configured Express app
 */
function createApp() {
  const app = express();

  // ─── Security Middleware ────────────────────────────────────────────────────

  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:'],
      },
    },
    crossOriginEmbedderPolicy: false,
  }));

  app.use(cors({
    origin: config.corsOrigin || '*',
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-ID'],
    exposedHeaders: ['X-Total-Count', 'X-Page', 'X-Per-Page'],
    credentials: true,
    maxAge: 86400,
  }));

  // ─── Request Parsing ────────────────────────────────────────────────────────

  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  // ─── Logging ────────────────────────────────────────────────────────────────

  if (config.nodeEnv !== 'test') {
    app.use(morgan('combined', {
      stream: { write: (message) => logger.http(message.trim()) },
    }));
  }

  // ─── Rate Limiting ──────────────────────────────────────────────────────────

  app.use('/api/', rateLimiter.general);
  app.use('/api/auth/', rateLimiter.auth);

  // ─── Request ID ─────────────────────────────────────────────────────────────

  app.use((req, _res, next) => {
    req.requestId = req.headers['x-request-id'] || require('uuid').v4();
    next();
  });

  // ─── Health Check ────────────────────────────────────────────────────────────

  app.get('/health', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      environment: config.nodeEnv,
      version: require('../package.json').version,
    });
  });

  // ─── API Routes ──────────────────────────────────────────────────────────────

  app.use('/api', routes);

  // ─── 404 Handler ─────────────────────────────────────────────────────────────

  app.use((req, res) => {
    res.status(404).json({
      success: false,
      error: {
        code: 'NOT_FOUND',
        message: `Route ${req.method} ${req.originalUrl} not found`,
      },
    });
  });

  // ─── Global Error Handler ─────────────────────────────────────────────────────

  app.use(errorHandler);

  return app;
}

module.exports = createApp();
