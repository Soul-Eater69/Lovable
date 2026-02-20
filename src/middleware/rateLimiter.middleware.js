/**
 * Rate Limiting Middleware
 *
 * Why rate limiting?
 * - Protects the AI service from accidental or malicious overuse
 * - Each Claude API call has real monetary cost
 * - Prevents a single user from degrading service for others
 *
 * We use different limits for different route groups:
 *
 * | Route group    | Window | Max requests | Rationale                      |
 * |----------------|--------|-------------|--------------------------------|
 * | Global         | 15 min | 100          | Basic DDoS protection          |
 * | Auth endpoints | 15 min | 10           | Brute force prevention         |
 * | AI endpoints   | 15 min | 20           | Cost control (Claude API)      |
 * | File uploads   | 15 min | 30           | Disk / bandwidth protection    |
 *
 * In production, use redis-rate-limiter for distributed enforcement.
 */

'use strict';

const rateLimit = require('express-rate-limit');
const {
  RATE_LIMIT_WINDOW_MS,
  RATE_LIMIT_MAX_REQUESTS,
  AI_RATE_LIMIT_MAX,
} = require('../config/constants');

const formatResponse = (req, res) => {
  res.status(429).json({
    success: false,
    error: 'Too many requests — please slow down',
    retryAfter: Math.ceil(res.getHeader('Retry-After')),
  });
};

/**
 * Global rate limiter — applied to every route.
 */
const globalLimiter = rateLimit({
  windowMs: RATE_LIMIT_WINDOW_MS,
  max: RATE_LIMIT_MAX_REQUESTS,
  standardHeaders: true,  // Return rate limit info in `RateLimit-*` headers
  legacyHeaders: false,
  handler: formatResponse,
  skip: (req) => req.ip === '127.0.0.1', // Skip for local health checks
});

/**
 * Auth rate limiter — stricter for login/register to prevent brute force.
 */
const authLimiter = rateLimit({
  windowMs: RATE_LIMIT_WINDOW_MS,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler: formatResponse,
  message: 'Too many authentication attempts',
});

/**
 * AI rate limiter — cost-controlled for Claude API calls.
 */
const aiLimiter = rateLimit({
  windowMs: RATE_LIMIT_WINDOW_MS,
  max: AI_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  handler: formatResponse,
  keyGenerator: (req) => {
    // Rate limit per authenticated user, not per IP
    // (multiple users may share an IP behind a NAT)
    return req.user ? req.user.userId : req.ip;
  },
});

/**
 * File upload rate limiter.
 */
const uploadLimiter = rateLimit({
  windowMs: RATE_LIMIT_WINDOW_MS,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  handler: formatResponse,
});

module.exports = { globalLimiter, authLimiter, aiLimiter, uploadLimiter };
