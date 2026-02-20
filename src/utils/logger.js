/**
 * Logger — Winston
 *
 * Why Winston?
 * - Structured JSON logs in production (easy to ingest into Datadog/Splunk)
 * - Coloured, human-readable logs in development
 * - Multiple transports (console + file) without extra packages
 * - Log levels map directly to severity: error, warn, info, http, debug
 */

'use strict';

const winston = require('winston');
const path    = require('path');
const fs      = require('fs');

const LOG_DIR = path.join(__dirname, '../../logs');
if (!fs.existsSync(LOG_DIR)) {
  fs.mkdirSync(LOG_DIR, { recursive: true });
}

const { combine, timestamp, printf, colorize, errors, json } = winston.format;

// Development format: coloured, single-line, human-readable
const devFormat = combine(
  colorize({ all: true }),
  timestamp({ format: 'HH:mm:ss' }),
  errors({ stack: true }),
  printf(({ level, message, timestamp, stack, ...meta }) => {
    const metaStr = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
    return `${timestamp} [${level}] ${stack || message}${metaStr}`;
  })
);

// Production format: structured JSON for log aggregators
const prodFormat = combine(
  timestamp(),
  errors({ stack: true }),
  json()
);

const isProduction = process.env.NODE_ENV === 'production';

const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || (isProduction ? 'info' : 'debug'),
  format: isProduction ? prodFormat : devFormat,
  transports: [
    new winston.transports.Console(),
    // Persistent error log for post-mortem analysis
    new winston.transports.File({
      filename: path.join(LOG_DIR, 'error.log'),
      level: 'error',
      format: combine(timestamp(), json()),
    }),
    // Combined log for full history
    new winston.transports.File({
      filename: path.join(LOG_DIR, 'combined.log'),
      format: combine(timestamp(), json()),
    }),
  ],
  // Prevent Winston from exiting on uncaught exceptions
  exitOnError: false,
});

// Stream interface for Morgan HTTP request logger
logger.stream = {
  write: (message) => logger.http(message.trim()),
};

module.exports = logger;
