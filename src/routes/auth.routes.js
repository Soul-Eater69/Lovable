'use strict';

const router = require('express').Router();
const authController = require('../controllers/auth.controller');
const { authenticate } = require('../middleware/auth.middleware');
const { authLimiter } = require('../middleware/rateLimiter.middleware');
const {
  registerValidator,
  loginValidator,
} = require('../middleware/validation.middleware');

// Public routes (rate limited to prevent brute force)
router.post('/register', authLimiter, registerValidator, authController.register);
router.post('/login',    authLimiter, loginValidator,    authController.login);

// Protected routes (require valid JWT)
router.get('/profile',          authenticate, authController.getProfile);
router.put('/profile',          authenticate, authController.updateProfile);
router.post('/change-password', authenticate, authController.changePassword);
router.get('/verify',           authenticate, authController.verifyToken);

module.exports = router;
