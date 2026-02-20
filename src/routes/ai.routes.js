'use strict';

const router = require('express').Router();
const aiController = require('../controllers/ai.controller');
const { authenticate } = require('../middleware/auth.middleware');
const { aiLimiter } = require('../middleware/rateLimiter.middleware');
const { sendMessageValidator } = require('../middleware/validation.middleware');

router.use(authenticate);

// POST /api/ai/:id/message — HTTP fallback (WebSocket preferred for streaming)
router.post('/:id/message', aiLimiter, sendMessageValidator, aiController.sendMessage);

module.exports = router;
