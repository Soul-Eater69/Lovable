/**
 * Centralised Error Handler
 *
 * Express error-handling middleware must have exactly 4 arguments (err, req, res, next).
 * All uncaught errors thrown inside route handlers bubble up here.
 *
 * Error taxonomy:
 * - AppError        → intentional, user-facing errors (4xx)
 * - ValidationError → express-validator failures
 * - Generic Error   → unexpected server errors (5xx, never expose stack in prod)
 */

'use strict';

const logger = require('../utils/logger');

/**
 * Custom application error class.
 * Use this for intentional errors you want to surface to the client.
 *
 * @example
 * throw new AppError('Project not found', 404);
 */
class AppError extends Error {
  constructor(message, statusCode = 500, code = null) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    Error.captureStackTrace(this, this.constructor);
  }
}

/**
 * Express error handler — must be registered AFTER all routes.
 */
function errorHandler(err, req, res, next) { // eslint-disable-line no-unused-vars
  const isProduction = process.env.NODE_ENV === 'production';

  // ── AppError (intentional 4xx) ────────────────────────────────────────────
  if (err.name === 'AppError') {
    return res.status(err.statusCode).json({
      success: false,
      error: err.message,
      ...(err.code ? { code: err.code } : {}),
    });
  }

  // ── Validation Errors (express-validator) ─────────────────────────────────
  if (err.type === 'ValidationError') {
    return res.status(400).json({
      success: false,
      error: 'Validation failed',
      details: err.errors,
    });
  }

  // ── JWT Errors ────────────────────────────────────────────────────────────
  if (err.name === 'JsonWebTokenError') {
    return res.status(401).json({ success: false, error: 'Invalid token' });
  }

  if (err.name === 'TokenExpiredError') {
    return res.status(401).json({ success: false, error: 'Token expired' });
  }

  // ── Multer errors ─────────────────────────────────────────────────────────
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ success: false, error: 'File too large' });
  }

  // ── SQLite constraint violations ──────────────────────────────────────────
  if (err.code === 'SQLITE_CONSTRAINT_UNIQUE') {
    return res.status(409).json({ success: false, error: 'Resource already exists' });
  }

  // ── Unexpected 5xx errors ─────────────────────────────────────────────────
  logger.error('Unhandled error', {
    error: err.message,
    stack: err.stack,
    url: req.url,
    method: req.method,
    userId: req.user?.userId,
  });

  return res.status(500).json({
    success: false,
    error: isProduction
      ? 'An unexpected error occurred'
      : err.message,
    ...(isProduction ? {} : { stack: err.stack }),
  });
}

/**
 * 404 handler — must be registered AFTER all routes and BEFORE errorHandler.
 */
function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    error: `Route ${req.method} ${req.path} not found`,
  });
}

module.exports = { AppError, errorHandler, notFoundHandler };
