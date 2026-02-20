/**
 * Authentication Middleware
 *
 * Strategy: Stateless JWT
 * -----------------------
 * JWTs are self-contained — the server can verify them without a database
 * lookup, making auth checks O(1) and horizontally scalable.
 *
 * The token payload includes { userId, email, username, plan } so most
 * downstream handlers can avoid a DB round-trip for basic user info.
 *
 * Token is expected in the Authorization header:
 *   Authorization: Bearer <token>
 */

'use strict';

const jwt    = require('jsonwebtoken');
const { JWT_SECRET } = require('../config/constants');
const logger = require('../utils/logger');

/**
 * Verify JWT and attach the decoded payload to req.user.
 * Returns 401 if no/invalid token, 403 if token is valid but expired.
 */
function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      error: 'No authentication token provided',
    });
  }

  const token = authHeader.slice(7); // Remove 'Bearer '

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    return next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({
        success: false,
        error: 'Token expired — please log in again',
        code: 'TOKEN_EXPIRED',
      });
    }

    logger.warn('Invalid token attempt', { ip: req.ip, error: err.message });
    return res.status(401).json({
      success: false,
      error: 'Invalid authentication token',
    });
  }
}

/**
 * Optional authentication — attaches req.user if valid token is present,
 * but does NOT block unauthenticated requests.
 * Used for routes that serve public content with enhanced features for users.
 */
function optionalAuthenticate(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    req.user = null;
    return next();
  }

  const token = authHeader.slice(7);

  try {
    req.user = jwt.verify(token, JWT_SECRET);
  } catch {
    req.user = null;
  }

  return next();
}

/**
 * Authorise specific user plans.
 * Usage: router.get('/pro-feature', authenticate, requirePlan('pro', 'team'), handler)
 *
 * @param {...string} plans - Allowed plan tiers
 */
function requirePlan(...plans) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, error: 'Not authenticated' });
    }
    if (!plans.includes(req.user.plan)) {
      return res.status(403).json({
        success: false,
        error: `This feature requires one of: ${plans.join(', ')} plan`,
        currentPlan: req.user.plan,
      });
    }
    return next();
  };
}

module.exports = { authenticate, optionalAuthenticate, requirePlan };
