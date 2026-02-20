/**
 * Request Validation Middleware — express-validator
 *
 * Centralising validation rules keeps controllers thin and
 * ensures consistent error responses across all endpoints.
 */

'use strict';

const { body, param, query, validationResult } = require('express-validator');

/**
 * Run validation result check and short-circuit with 400 if invalid.
 * Must be the LAST middleware in a validator array.
 */
const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      success: false,
      error: 'Validation failed',
      details: errors.array().map((e) => ({
        field: e.path,
        message: e.msg,
        value: e.value,
      })),
    });
  }
  return next();
};

// ── Auth validators ───────────────────────────────────────────────────────────

const registerValidator = [
  body('email')
    .trim()
    .isEmail()
    .withMessage('Valid email is required')
    .normalizeEmail(),
  body('username')
    .trim()
    .isLength({ min: 3, max: 30 })
    .withMessage('Username must be 3–30 characters')
    .matches(/^[a-zA-Z0-9_-]+$/)
    .withMessage('Username may only contain letters, numbers, _ or -'),
  body('password')
    .isLength({ min: 8 })
    .withMessage('Password must be at least 8 characters')
    .matches(/^(?=.*[A-Za-z])(?=.*\d)/)
    .withMessage('Password must contain at least one letter and one number'),
  validate,
];

const loginValidator = [
  body('email').trim().isEmail().withMessage('Valid email is required').normalizeEmail(),
  body('password').notEmpty().withMessage('Password is required'),
  validate,
];

// ── Project validators ────────────────────────────────────────────────────────

const createProjectValidator = [
  body('name')
    .trim()
    .isLength({ min: 1, max: 100 })
    .withMessage('Project name must be 1–100 characters'),
  body('description')
    .optional()
    .trim()
    .isLength({ max: 500 })
    .withMessage('Description must be ≤ 500 characters'),
  body('framework')
    .optional()
    .isIn(['html', 'react', 'vue', 'nextjs', 'express', 'svelte'])
    .withMessage('Invalid framework'),
  validate,
];

const updateProjectValidator = [
  param('id').isUUID(4).withMessage('Invalid project ID'),
  body('name')
    .optional()
    .trim()
    .isLength({ min: 1, max: 100 })
    .withMessage('Project name must be 1–100 characters'),
  body('description')
    .optional()
    .trim()
    .isLength({ max: 500 })
    .withMessage('Description must be ≤ 500 characters'),
  validate,
];

// ── AI / Chat validators ──────────────────────────────────────────────────────

const sendMessageValidator = [
  param('id').isUUID(4).withMessage('Invalid project ID'),
  body('message')
    .trim()
    .isLength({ min: 1, max: 10000 })
    .withMessage('Message must be 1–10000 characters'),
  validate,
];

// ── File validators ───────────────────────────────────────────────────────────

const filePathValidator = [
  param('id').isUUID(4).withMessage('Invalid project ID'),
  body('path')
    .optional()
    .trim()
    .isLength({ min: 1, max: 500 })
    .withMessage('File path must be 1–500 characters'),
  validate,
];

// ── Pagination validator ──────────────────────────────────────────────────────

const paginationValidator = [
  query('page').optional().isInt({ min: 1 }).toInt().withMessage('Page must be a positive integer'),
  query('limit').optional().isInt({ min: 1, max: 100 }).toInt().withMessage('Limit must be 1–100'),
  validate,
];

module.exports = {
  validate,
  registerValidator,
  loginValidator,
  createProjectValidator,
  updateProjectValidator,
  sendMessageValidator,
  filePathValidator,
  paginationValidator,
};
