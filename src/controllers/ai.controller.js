'use strict';

const aiService = require('../services/ai.service');

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/**
 * HTTP fallback for AI message sending.
 * Most clients will use the WebSocket interface for streaming,
 * but this REST endpoint provides a polling-compatible alternative
 * (e.g. for CLI tools or environments without WebSocket support).
 */
exports.sendMessage = asyncHandler(async (req, res) => {
  const { message } = req.body;
  const { id: projectId } = req.params;

  // No socket = no streaming; response is sent once generation completes
  const result = await aiService.sendMessage({
    projectId,
    userId: req.user.userId,
    message,
    socket: null,
  });

  res.json({ success: true, data: result });
});
