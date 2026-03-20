'use strict';

/**
 * Inglorious Demo Project — Application Entry Point
 *
 * This file bootstraps the Express server, loads environment configuration,
 * and starts listening for incoming HTTP connections.
 */

require('dotenv').config();

const app = require('./src/app');
const config = require('./src/config');
const logger = require('./src/utils/logger');

const PORT = config.port || 3000;
const HOST = config.host || '0.0.0.0';

/**
 * Graceful shutdown handler.
 * Closes the HTTP server cleanly when a termination signal is received.
 *
 * @param {http.Server} server - The running HTTP server instance
 * @param {string} signal - The signal that triggered shutdown
 */
function gracefulShutdown(server, signal) {
  logger.info(`Received ${signal}. Starting graceful shutdown...`);

  server.close((err) => {
    if (err) {
      logger.error('Error during server close:', err);
      process.exit(1);
    }

    logger.info('HTTP server closed successfully.');
    process.exit(0);
  });

  // Force shutdown after 10 seconds if graceful close takes too long
  setTimeout(() => {
    logger.error('Graceful shutdown timed out. Forcing exit.');
    process.exit(1);
  }, 10000);
}

/**
 * Start the HTTP server.
 */
const server = app.listen(PORT, HOST, () => {
  logger.info(`Inglorious Demo Project server running`, {
    host: HOST,
    port: PORT,
    environment: config.nodeEnv,
    pid: process.pid,
  });
});

/**
 * Handle server startup errors.
 */
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    logger.error(`Port ${PORT} is already in use. Exiting.`);
    process.exit(1);
  }
  logger.error('Server error:', err);
  process.exit(1);
});

/**
 * Register process signal handlers for graceful shutdown.
 */
process.on('SIGTERM', () => gracefulShutdown(server, 'SIGTERM'));
process.on('SIGINT', () => gracefulShutdown(server, 'SIGINT'));

/**
 * Handle uncaught exceptions and unhandled promise rejections.
 * In production, these should trigger a restart via a process manager.
 */
process.on('uncaughtException', (err) => {
  logger.error('Uncaught Exception:', err);
  gracefulShutdown(server, 'uncaughtException');
});

process.on('unhandledRejection', (reason, promise) => {
  logger.error('Unhandled Rejection at:', promise, 'reason:', reason);
});

module.exports = server;
