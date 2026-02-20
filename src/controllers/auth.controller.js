'use strict';

const authService = require('../services/auth.service');
const { body, validationResult } = require('express-validator');

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

exports.register = asyncHandler(async (req, res) => {
  const { email, username, password } = req.body;
  const result = await authService.register({ email, username, password });
  res.status(201).json({ success: true, data: result });
});

exports.login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const result = await authService.login({ email, password });
  res.json({ success: true, data: result });
});

exports.getProfile = asyncHandler(async (req, res) => {
  const user = authService.getProfile(req.user.userId);
  res.json({ success: true, data: { user } });
});

exports.updateProfile = asyncHandler(async (req, res) => {
  const { username, avatarUrl } = req.body;
  const user = await authService.updateProfile(req.user.userId, { username, avatarUrl });
  res.json({ success: true, data: { user } });
});

exports.changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  await authService.changePassword(req.user.userId, { currentPassword, newPassword });
  res.json({ success: true, message: 'Password updated successfully' });
});

/**
 * Token verification endpoint — client can call this to check if its
 * stored token is still valid without making a data request.
 */
exports.verifyToken = asyncHandler(async (req, res) => {
  // If we reach here, auth middleware already validated the token
  res.json({
    success: true,
    data: {
      valid: true,
      user: {
        userId: req.user.userId,
        email: req.user.email,
        username: req.user.username,
        plan: req.user.plan,
      },
    },
  });
});
