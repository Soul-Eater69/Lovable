/**
 * Authentication Service
 *
 * Responsibilities:
 * - Register new users (hash password, insert into DB)
 * - Authenticate users (verify password, issue JWT)
 * - Refresh tokens
 * - Profile management
 *
 * Design choice: bcrypt with 12 rounds
 * At 12 rounds, bcrypt takes ~300ms per hash on commodity hardware.
 * This makes offline dictionary attacks computationally expensive
 * while remaining fast enough for real-time login UX.
 */

'use strict';

const bcrypt = require('bcryptjs');
const jwt    = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const { getDb } = require('../config/database');
const {
  JWT_SECRET,
  JWT_EXPIRES_IN,
  BCRYPT_ROUNDS,
} = require('../config/constants');
const { AppError } = require('../middleware/errorHandler.middleware');
const logger = require('../utils/logger');

class AuthService {
  /**
   * Register a new user account.
   *
   * @param {{ email: string, username: string, password: string }} data
   * @returns {{ user: object, token: string }}
   */
  async register({ email, username, password }) {
    const db = getDb();

    // Check for existing email / username in one query
    const existing = db.prepare(
      'SELECT id, email, username FROM users WHERE email = ? OR username = ?'
    ).get(email, username);

    if (existing) {
      if (existing.email === email) {
        throw new AppError('An account with this email already exists', 409);
      }
      throw new AppError('Username is already taken', 409);
    }

    const id          = uuidv4();
    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

    db.prepare(`
      INSERT INTO users (id, email, username, password_hash)
      VALUES (?, ?, ?, ?)
    `).run(id, email, username, passwordHash);

    const user = { id, email, username, plan: 'free' };
    const token = this._issueToken(user);

    logger.info('New user registered', { userId: id, email });

    return { user, token };
  }

  /**
   * Authenticate an existing user.
   *
   * @param {{ email: string, password: string }} credentials
   * @returns {{ user: object, token: string }}
   */
  async login({ email, password }) {
    const db = getDb();

    const row = db.prepare(
      'SELECT id, email, username, password_hash, plan, avatar_url FROM users WHERE email = ?'
    ).get(email);

    if (!row) {
      // Use the same error for missing user and wrong password
      // to prevent email enumeration attacks
      throw new AppError('Invalid email or password', 401);
    }

    const valid = await bcrypt.compare(password, row.password_hash);
    if (!valid) {
      throw new AppError('Invalid email or password', 401);
    }

    // Update last_login timestamp
    db.prepare('UPDATE users SET last_login = datetime("now") WHERE id = ?').run(row.id);

    const user = {
      id: row.id,
      email: row.email,
      username: row.username,
      plan: row.plan,
      avatarUrl: row.avatar_url,
    };
    const token = this._issueToken(user);

    logger.info('User logged in', { userId: row.id });

    return { user, token };
  }

  /**
   * Fetch public profile for a user ID.
   *
   * @param {string} userId
   * @returns {object}
   */
  getProfile(userId) {
    const db = getDb();
    const row = db.prepare(
      'SELECT id, email, username, plan, avatar_url, created_at, last_login FROM users WHERE id = ?'
    ).get(userId);

    if (!row) throw new AppError('User not found', 404);

    return {
      id: row.id,
      email: row.email,
      username: row.username,
      plan: row.plan,
      avatarUrl: row.avatar_url,
      createdAt: row.created_at,
      lastLogin: row.last_login,
    };
  }

  /**
   * Update user profile fields.
   *
   * @param {string} userId
   * @param {{ username?: string, avatarUrl?: string }} updates
   * @returns {object} Updated user
   */
  async updateProfile(userId, updates) {
    const db = getDb();
    const { username, avatarUrl } = updates;

    if (username) {
      const existing = db.prepare(
        'SELECT id FROM users WHERE username = ? AND id != ?'
      ).get(username, userId);
      if (existing) throw new AppError('Username is already taken', 409);
    }

    db.prepare(`
      UPDATE users
      SET
        username   = COALESCE(?, username),
        avatar_url = COALESCE(?, avatar_url),
        updated_at = datetime('now')
      WHERE id = ?
    `).run(username || null, avatarUrl || null, userId);

    return this.getProfile(userId);
  }

  /**
   * Change a user's password.
   *
   * @param {string} userId
   * @param {{ currentPassword: string, newPassword: string }} data
   */
  async changePassword(userId, { currentPassword, newPassword }) {
    const db = getDb();
    const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(userId);
    if (!row) throw new AppError('User not found', 404);

    const valid = await bcrypt.compare(currentPassword, row.password_hash);
    if (!valid) throw new AppError('Current password is incorrect', 401);

    const newHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    db.prepare('UPDATE users SET password_hash = ?, updated_at = datetime("now") WHERE id = ?')
      .run(newHash, userId);
  }

  /**
   * Issue a signed JWT containing a minimal user payload.
   * We keep the payload small to reduce token size.
   *
   * @private
   */
  _issueToken({ id, email, username, plan }) {
    return jwt.sign(
      { userId: id, email, username, plan },
      JWT_SECRET,
      { expiresIn: JWT_EXPIRES_IN }
    );
  }
}

module.exports = new AuthService();
