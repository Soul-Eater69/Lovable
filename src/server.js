/**
 * Server Entry Point
 *
 * Responsibilities:
 * 1. Load environment variables
 * 2. Initialise the database (run migrations)
 * 3. Create the Express app
 * 4. Attach Socket.io to the HTTP server
 * 5. Start listening and handle graceful shutdown
 *
 * Graceful shutdown:
 * When the process receives SIGTERM (e.g. from Docker/Kubernetes or a deployment
 * platform), we:
 *  a) Stop accepting new connections
 *  b) Wait for in-flight requests to complete (30s timeout)
 *  c) Close the database (flush WAL)
 *  d) Exit cleanly
 *
 * This prevents data corruption and ensures ongoing AI streams complete
 * before the server goes away.
 */

'use strict';

require('dotenv').config();

const http   = require('http');
const createApp = require('./app');
const { initDatabase, closeDatabase } = require('./config/database');
const { initWebSocket } = require('./services/websocket.service');
const { PORT, HOST, NODE_ENV } = require('./config/constants');
const logger = require('./utils/logger');

// ── Initialise ─────────────────────────────────────────────────────────────

async function start() {
  try {
    // 1. Database migrations
    logger.info('Initialising database...');
    initDatabase();

    // 2. Create Express app
    const app        = createApp();
    const httpServer = http.createServer(app);

    // 3. Attach Socket.io
    initWebSocket(httpServer);

    // 4. Start listening
    httpServer.listen(PORT, HOST, () => {
      logger.info(`
╔══════════════════════════════════════════════════════╗
║           LOVABLE CLONE — SERVER STARTED             ║
╠══════════════════════════════════════════════════════╣
║  Environment : ${NODE_ENV.padEnd(36)}║
║  URL         : http://${HOST}:${String(PORT).padEnd(29)}║
║  WebSocket   : ws://${HOST}:${String(PORT).padEnd(30)}║
╚══════════════════════════════════════════════════════╝
      `.trim());
    });

    // 5. Graceful shutdown handlers
    setupGracefulShutdown(httpServer);

  } catch (err) {
    logger.error('Failed to start server', { error: err.message, stack: err.stack });
    process.exit(1);
  }
}

// ── Graceful shutdown ──────────────────────────────────────────────────────

function setupGracefulShutdown(server) {
  let isShuttingDown = false;

  const shutdown = (signal) => {
    if (isShuttingDown) return;
    isShuttingDown = true;

    logger.info(`${signal} received — starting graceful shutdown`);

    // Stop accepting new connections
    server.close((err) => {
      if (err) {
        logger.error('Error closing HTTP server', { error: err.message });
        process.exit(1);
      }

      logger.info('HTTP server closed');
      closeDatabase();
      logger.info('Graceful shutdown complete');
      process.exit(0);
    });

    // Force exit after 30s if graceful shutdown is stuck
    setTimeout(() => {
      logger.error('Forced shutdown after timeout');
      process.exit(1);
    }, 30000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT',  () => shutdown('SIGINT'));

  // Log unhandled promise rejections but don't crash in production
  process.on('unhandledRejection', (reason, promise) => {
    logger.error('Unhandled promise rejection', {
      reason: reason?.message || reason,
      stack: reason?.stack,
    });
  });

  process.on('uncaughtException', (err) => {
    logger.error('Uncaught exception', { error: err.message, stack: err.stack });
    shutdown('uncaughtException');
  });
}

start();
