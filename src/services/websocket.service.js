/**
 * WebSocket Service — Socket.io
 *
 * Why Socket.io over raw WebSockets?
 * - Automatic reconnection with exponential backoff
 * - Room-based broadcasting (one room per project = natural isolation)
 * - Fallback to long-polling for clients behind restrictive proxies
 * - Built-in event namespacing and acknowledgement patterns
 *
 * Event architecture:
 * ─────────────────────────────────────────────────────────────────────────────
 * Client → Server events (client emits, server handles):
 *   join:project       { projectId, token }   → Authenticate + join project room
 *   leave:project      { projectId }           → Leave room
 *   ai:message         { projectId, message }  → Trigger AI generation
 *
 * Server → Client events (server emits to room or socket):
 *   ai:stream:start    { projectId }           → AI started generating
 *   ai:stream:chunk    { projectId, chunk }    → Token-by-token text stream
 *   ai:stream:done     { projectId, message, filesChanged, fileTree }
 *   ai:stream:error    { projectId, error }    → Generation failed
 *   project:updated    { project }             → Project metadata changed
 *   file:changed       { path, action }        → Individual file updated
 *   error              { message }             → Generic socket error
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * Authentication:
 * The client sends its JWT when joining a project room.
 * We verify it server-side before adding the socket to the room.
 * This ensures only the project owner receives its AI stream.
 */

'use strict';

const { Server } = require('socket.io');
const jwt        = require('jsonwebtoken');
const { JWT_SECRET, ALLOWED_ORIGINS } = require('../config/constants');
const aiService  = require('./ai.service');
const logger     = require('../utils/logger');

let io;

/**
 * Initialise Socket.io on the HTTP server.
 *
 * @param {import('http').Server} httpServer
 * @returns {import('socket.io').Server}
 */
function initWebSocket(httpServer) {
  io = new Server(httpServer, {
    cors: {
      origin: ALLOWED_ORIGINS,
      methods: ['GET', 'POST'],
      credentials: true,
    },
    // Ping timeout / interval keeps connections alive through idle periods
    pingTimeout: 60000,
    pingInterval: 25000,
    // Max HTTP buffer size for large messages
    maxHttpBufferSize: 1e7, // 10 MB
  });

  // ── Connection handler ─────────────────────────────────────────────────────
  io.on('connection', (socket) => {
    logger.debug('Socket connected', { socketId: socket.id });

    // ── Join project room ──────────────────────────────────────────────────
    socket.on('join:project', ({ projectId, token }) => {
      if (!projectId || !token) {
        socket.emit('error', { message: 'projectId and token are required' });
        return;
      }

      try {
        const decoded = jwt.verify(token, JWT_SECRET);
        socket.user    = decoded;
        socket.join(`project:${projectId}`);

        logger.debug('Socket joined project room', {
          socketId: socket.id,
          userId: decoded.userId,
          projectId,
        });

        socket.emit('joined:project', { projectId });
      } catch (err) {
        logger.warn('Socket auth failed', { socketId: socket.id, error: err.message });
        socket.emit('error', { message: 'Invalid or expired token' });
      }
    });

    // ── Leave project room ─────────────────────────────────────────────────
    socket.on('leave:project', ({ projectId }) => {
      socket.leave(`project:${projectId}`);
      logger.debug('Socket left project room', { socketId: socket.id, projectId });
    });

    // ── AI message ─────────────────────────────────────────────────────────
    socket.on('ai:message', async ({ projectId, message }) => {
      if (!socket.user) {
        socket.emit('error', { message: 'Not authenticated — call join:project first' });
        return;
      }

      if (!message || message.trim().length === 0) {
        socket.emit('error', { message: 'Message cannot be empty' });
        return;
      }

      if (!projectId) {
        socket.emit('error', { message: 'projectId is required' });
        return;
      }

      logger.info('AI message received via WebSocket', {
        socketId: socket.id,
        userId: socket.user.userId,
        projectId,
      });

      try {
        await aiService.sendMessage({
          projectId,
          userId: socket.user.userId,
          message: message.trim(),
          socket, // The service will emit stream events on this socket
        });
      } catch (err) {
        logger.error('AI message failed', { projectId, error: err.message });
        socket.emit('ai:stream:error', {
          projectId,
          error: err.message || 'AI generation failed',
        });
      }
    });

    // ── Disconnect ─────────────────────────────────────────────────────────
    socket.on('disconnect', (reason) => {
      logger.debug('Socket disconnected', { socketId: socket.id, reason });
    });

    // ── Ping (health check from client) ───────────────────────────────────
    socket.on('ping', () => socket.emit('pong'));
  });

  logger.info('WebSocket server initialised');
  return io;
}

/**
 * Broadcast a file change event to all sockets in a project room.
 * Called by FileService after applying AI changes.
 *
 * @param {string} projectId
 * @param {string} filePath
 * @param {string} action  - 'create' | 'update' | 'delete'
 */
function broadcastFileChange(projectId, filePath, action) {
  if (!io) return;
  io.to(`project:${projectId}`).emit('file:changed', { path: filePath, action });
}

/**
 * Broadcast a project metadata update.
 *
 * @param {string} projectId
 * @param {object} projectData
 */
function broadcastProjectUpdate(projectId, projectData) {
  if (!io) return;
  io.to(`project:${projectId}`).emit('project:updated', { project: projectData });
}

/**
 * Get the current Socket.io instance (useful for testing).
 *
 * @returns {import('socket.io').Server}
 */
function getIo() {
  return io;
}

module.exports = { initWebSocket, broadcastFileChange, broadcastProjectUpdate, getIo };
