/**
 * Express Application Factory
 *
 * Separating the app factory from the server entry point (server.js) makes
 * the application testable — tests can import app.js without starting
 * a real HTTP server or binding to a port.
 */

'use strict';

require('dotenv').config();

const express  = require('express');
const helmet   = require('helmet');
const cors     = require('cors');
const morgan   = require('morgan');
const path     = require('path');

const { globalLimiter } = require('./middleware/rateLimiter.middleware');
const { errorHandler, notFoundHandler } = require('./middleware/errorHandler.middleware');
const { ALLOWED_ORIGINS, NODE_ENV } = require('./config/constants');
const logger   = require('./utils/logger');

// ── Route modules ─────────────────────────────────────────────────────────────
const authRoutes    = require('./routes/auth.routes');
const projectRoutes = require('./routes/project.routes');
const aiRoutes      = require('./routes/ai.routes');
const fileRoutes    = require('./routes/file.routes');

/**
 * Create and configure the Express application.
 *
 * @returns {express.Application}
 */
function createApp() {
  const app = express();

  // ── Security headers ───────────────────────────────────────────────────────
  // Helmet sets ~15 HTTP headers that defend against common web vulnerabilities
  // (XSS, clickjacking, MIME sniffing, etc.)
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc:  ["'self'", "'unsafe-inline'", "'unsafe-eval'"], // needed for inline JS in preview
        styleSrc:   ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc:    ["'self'", 'https://fonts.gstatic.com'],
        imgSrc:     ["'self'", 'data:', 'blob:'],
        connectSrc: ["'self'", 'wss:', 'ws:'],
        frameSrc:   ["'self'"],
      },
    },
    crossOriginEmbedderPolicy: false, // Required for iframe preview
  }));

  // ── CORS ───────────────────────────────────────────────────────────────────
  app.use(cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (curl, mobile apps, Postman)
      if (!origin) return callback(null, true);
      if (ALLOWED_ORIGINS.includes(origin)) return callback(null, true);
      callback(new Error(`CORS policy: ${origin} not allowed`));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    exposedHeaders: ['Content-Disposition'], // For ZIP export
  }));

  // ── Body parsers ───────────────────────────────────────────────────────────
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  // ── HTTP request logging ───────────────────────────────────────────────────
  const morganFormat = NODE_ENV === 'production' ? 'combined' : 'dev';
  app.use(morgan(morganFormat, { stream: logger.stream }));

  // ── Global rate limiter ────────────────────────────────────────────────────
  app.use(globalLimiter);

  // ── Static files (frontend SPA) ────────────────────────────────────────────
  app.use(express.static(path.join(__dirname, '../public'), {
    // Don't cache index.html so the SPA always loads fresh on deploy
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('index.html')) {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      }
    },
  }));

  // ── Health check ───────────────────────────────────────────────────────────
  app.get('/health', (req, res) => {
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      version: process.env.npm_package_version || '1.0.0',
      env: NODE_ENV,
    });
  });

  // ── API routes ─────────────────────────────────────────────────────────────
  app.use('/api/auth',     authRoutes);
  app.use('/api/projects', projectRoutes);
  app.use('/api/ai',       aiRoutes);
  app.use('/api/files',    fileRoutes);

  // ── SPA fallback (serve index.html for all non-API routes) ────────────────
  // This enables client-side routing (e.g. /project/123 → index.html)
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(__dirname, '../public/index.html'));
  });

  // ── Error handling ─────────────────────────────────────────────────────────
  // Order matters: 404 THEN generic error handler
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

module.exports = createApp;
