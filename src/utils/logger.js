'use strict';

/**
 * Inglorious Demo Project — Logger Utility
 *
 * Provides a structured Winston logger with configurable log levels
 * and formats. In production, logs are emitted as JSON. In development,
 * a colorized, human-readable format is used instead.
 */

const winston = require('winston');
const config = require('../config');

const { combine, timestamp, errors, json, colorize, printf, splat } = winston.format;

/**
 * Human-readable format for development.
 */
const devFormat = printf(({ level, message, timestamp: ts, stack, ...meta }) => {
  let log = `${ts} [${level}]: ${message}`;
  if (stack) {
    log += `\n${stack}`;
  }
  const metaKeys = Object.keys(meta).filter((k) => k !== 'service');
  if (metaKeys.length > 0) {
    log += `\n  ${JSON.stringify(meta, null, 2).replace(/\n/g, '\n  ')}`;
  }
  return log;
});

/**
 * Select the log format based on environment.
 */
const logFormat = config.nodeEnv === 'production'
  ? combine(
    timestamp(),
    errors({ stack: true }),
    splat(),
    json(),
  )
  : combine(
    colorize({ all: true }),
    timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
    errors({ stack: true }),
    splat(),
    devFormat,
  );

/**
 * Transport configuration.
 * - Console: always active
 * - File transports: only in production
 */
const transports = [
  new winston.transports.Console({
    silent: config.nodeEnv === 'test',
  }),
];

if (config.nodeEnv === 'production') {
  transports.push(
    new winston.transports.File({
      filename: 'logs/error.log',
      level: 'error',
      maxsize: 5 * 1024 * 1024, // 5MB
      maxFiles: 5,
    }),
    new winston.transports.File({
      filename: 'logs/combined.log',
      maxsize: 10 * 1024 * 1024, // 10MB
      maxFiles: 10,
    }),
  );
}

/**
 * The application logger instance.
 */
const logger = winston.createLogger({
  level: config.logLevel || 'info',
  format: logFormat,
  defaultMeta: {
    service: 'inglorious-demo-project',
    environment: config.nodeEnv,
  },
  transports,
  exitOnError: false,
});

/**
 * Add a convenience method for HTTP logging (used by Morgan).
 */
logger.http = (message) => logger.log('http', message);

module.exports = logger;
