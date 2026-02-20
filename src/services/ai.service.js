/**
 * AI Service — Claude Integration
 *
 * This is the core intelligence layer of Lovable Clone.
 *
 * Architecture decisions:
 * ─────────────────────────────────────────────────────────────────────────────
 * 1. STREAMING:
 *    We use Claude's streaming API (stream.on('text', ...)) and forward
 *    tokens to the client via Socket.io in real-time. This gives immediate
 *    visual feedback — the user sees the AI "typing" its response.
 *
 * 2. CONVERSATION CONTEXT:
 *    We keep a rolling window of the last N messages from the project's
 *    conversation history. This gives the AI context about previous decisions
 *    without blowing the context window.
 *
 * 3. FILE CONTEXT INJECTION:
 *    Before sending the user's message, we inject the current file tree and
 *    content of recently-modified files as a system message. This means the AI
 *    always knows the current state of the project without being explicitly told.
 *
 * 4. STRUCTURED RESPONSES:
 *    The system prompt instructs the AI to respond with a JSON object containing
 *    a 'files' array. We parse this and apply file changes atomically.
 *
 * 5. COST TRACKING:
 *    We store token counts in the messages table for usage analytics.
 *    (Useful for implementing billing caps on Pro tier.)
 * ─────────────────────────────────────────────────────────────────────────────
 */

'use strict';

const Anthropic = require('@anthropic-ai/sdk');
const { v4: uuidv4 } = require('uuid');
const { getDb } = require('../config/database');
const {
  CLAUDE_MODEL,
  AI_MAX_TOKENS,
  AI_SYSTEM_PROMPT,
} = require('../config/constants');
const { AppError } = require('../middleware/errorHandler.middleware');
const { parseAiResponse } = require('../utils/helpers');
const fileService = require('./file.service');
const projectService = require('./project.service');
const logger = require('../utils/logger');

// How many recent messages to include in the context window.
// Longer history = more context but higher token cost.
const CONTEXT_WINDOW_MESSAGES = 20;

// Maximum files to inject into context (most recently modified)
const MAX_FILES_IN_CONTEXT = 10;

class AiService {
  constructor() {
    if (!process.env.ANTHROPIC_API_KEY) {
      logger.warn('ANTHROPIC_API_KEY not set — AI features will be unavailable');
    }
    this._client = new Anthropic({
      apiKey: process.env.ANTHROPIC_API_KEY,
    });
  }

  /**
   * Send a message to Claude and stream the response back to the client.
   *
   * @param {object} opts
   * @param {string} opts.projectId
   * @param {string} opts.userId
   * @param {string} opts.message        - The user's prompt
   * @param {object} opts.socket         - Socket.io socket to stream to
   * @returns {Promise<object>} The saved assistant message record
   */
  async sendMessage({ projectId, userId, message, socket }) {
    if (!process.env.ANTHROPIC_API_KEY) {
      throw new AppError('AI service unavailable — ANTHROPIC_API_KEY not configured', 503);
    }

    const db = getDb();

    // 1. Verify project ownership
    projectService.getById(projectId, userId);

    // 2. Save the user's message to DB
    const userMsgId = uuidv4();
    db.prepare(`
      INSERT INTO messages (id, project_id, role, content)
      VALUES (?, ?, 'user', ?)
    `).run(userMsgId, projectId, message);

    // 3. Build the message array for Claude
    const claudeMessages = await this._buildMessageContext(projectId, message);

    // 4. Build an enhanced system prompt with current file context
    const systemPrompt = await this._buildSystemPrompt(projectId);

    // 5. Notify client that we're starting to stream
    if (socket) {
      socket.emit('ai:stream:start', { projectId, messageId: null });
    }

    // 6. Stream from Claude
    let fullResponse = '';
    let inputTokens  = 0;
    let outputTokens = 0;

    try {
      const stream = this._client.messages.stream({
        model: CLAUDE_MODEL,
        max_tokens: AI_MAX_TOKENS,
        system: systemPrompt,
        messages: claudeMessages,
      });

      stream.on('text', (text) => {
        fullResponse += text;
        // Forward each token chunk to the client
        if (socket) {
          socket.emit('ai:stream:chunk', { projectId, chunk: text });
        }
      });

      const finalMessage = await stream.finalMessage();
      inputTokens  = finalMessage.usage?.input_tokens  || 0;
      outputTokens = finalMessage.usage?.output_tokens || 0;

    } catch (err) {
      logger.error('Claude API error', { projectId, error: err.message });

      if (socket) {
        socket.emit('ai:stream:error', { projectId, error: 'AI service error' });
      }

      if (err.status === 429) {
        throw new AppError('AI rate limit reached — please try again shortly', 429);
      }
      throw new AppError('AI service temporarily unavailable', 503);
    }

    // 7. Parse the structured response
    const parsed = parseAiResponse(fullResponse);

    // 8. Apply file changes to the filesystem
    let changedFiles = [];
    if (parsed.files && parsed.files.length > 0) {
      changedFiles = fileService.applyAiChanges(projectId, parsed.files);

      // Update project's last_prompt
      db.prepare("UPDATE projects SET last_prompt = ?, updated_at = datetime('now') WHERE id = ?")
        .run(message, projectId);
    }

    // 9. Save assistant message to DB
    const assistantMsgId = uuidv4();
    const assistantContent = parsed.message || fullResponse;

    db.prepare(`
      INSERT INTO messages (id, project_id, role, content, files_changed, token_count)
      VALUES (?, ?, 'assistant', ?, ?, ?)
    `).run(
      assistantMsgId,
      projectId,
      assistantContent,
      changedFiles.length > 0 ? JSON.stringify(changedFiles) : null,
      inputTokens + outputTokens
    );

    const savedMessage = {
      id: assistantMsgId,
      role: 'assistant',
      content: assistantContent,
      filesChanged: changedFiles,
      suggestions: parsed.suggestions || [],
    };

    // 10. Signal stream completion with the full parsed response
    if (socket) {
      socket.emit('ai:stream:done', {
        projectId,
        message: savedMessage,
        filesChanged: changedFiles,
        fileTree: fileService.getFileTree(projectId),
      });
    }

    logger.info('AI response complete', {
      projectId,
      filesChanged: changedFiles.length,
      inputTokens,
      outputTokens,
    });

    return savedMessage;
  }

  /**
   * Build the message array with rolling history context.
   *
   * @param {string} projectId
   * @param {string} newMessage
   * @returns {object[]} Claude messages array
   */
  async _buildMessageContext(projectId, newMessage) {
    const db = getDb();

    const history = db.prepare(`
      SELECT role, content
      FROM messages
      WHERE project_id = ?
      ORDER BY created_at DESC
      LIMIT ?
    `).all(projectId, CONTEXT_WINDOW_MESSAGES);

    // History comes back newest-first; reverse to chronological
    const messages = history.reverse().map((m) => ({
      role: m.role,
      content: m.content,
    }));

    // Add the new user message
    messages.push({ role: 'user', content: newMessage });

    return messages;
  }

  /**
   * Build an enhanced system prompt injecting the current project state.
   * This lets the AI "see" the codebase without the user having to paste it in.
   *
   * @param {string} projectId
   * @returns {string}
   */
  async _buildSystemPrompt(projectId) {
    try {
      const fileTree = fileService.getFileTree(projectId);
      const treeText = this._formatFileTree(fileTree);

      // Inject the content of important files
      const fileContents = this._getKeyFileContents(projectId, fileTree);

      return `${AI_SYSTEM_PROMPT}

## Current Project State

### File Tree
\`\`\`
${treeText || '(no files yet)'}
\`\`\`

${fileContents ? `### Key Files\n${fileContents}` : ''}

Now, respond to the user's request following the JSON format specified above.`;
    } catch (err) {
      logger.warn('Could not build file context for AI', { projectId, error: err.message });
      return AI_SYSTEM_PROMPT;
    }
  }

  /**
   * Format the file tree for text injection.
   *
   * @param {object[]} nodes
   * @param {string}   indent
   * @returns {string}
   */
  _formatFileTree(nodes, indent = '') {
    return nodes
      .map((node) => {
        if (node.type === 'directory') {
          return `${indent}${node.name}/\n${this._formatFileTree(node.children, indent + '  ')}`;
        }
        return `${indent}${node.name}`;
      })
      .join('\n');
  }

  /**
   * Read content of key files to inject into context.
   * We prioritise: HTML, main JS, CSS, package.json, etc.
   *
   * @param {string}   projectId
   * @param {object[]} fileTree
   * @returns {string}
   */
  _getKeyFileContents(projectId, fileTree) {
    const priorityExtensions = ['.html', '.jsx', '.tsx', '.js', '.css', '.json'];
    const files = this._flattenTree(fileTree)
      .filter((f) => f.type === 'file')
      .sort((a, b) => {
        const extA = priorityExtensions.indexOf(a.name.match(/\.[^.]+$/)?.[0] || '');
        const extB = priorityExtensions.indexOf(b.name.match(/\.[^.]+$/)?.[0] || '');
        if (extA === -1 && extB === -1) return 0;
        if (extA === -1) return 1;
        if (extB === -1) return -1;
        return extA - extB;
      })
      .slice(0, MAX_FILES_IN_CONTEXT);

    const parts = [];
    for (const file of files) {
      try {
        const { content } = fileService.readFile(projectId, file.path);
        // Truncate very large files to avoid blowing context
        const truncated = content.length > 3000
          ? content.slice(0, 3000) + '\n... (truncated)'
          : content;
        parts.push(`#### ${file.path}\n\`\`\`\n${truncated}\n\`\`\``);
      } catch {/* skip unreadable files */}
    }

    return parts.join('\n\n');
  }

  /**
   * Flatten a nested file tree into a flat array.
   *
   * @param {object[]} nodes
   * @returns {object[]}
   */
  _flattenTree(nodes) {
    return nodes.flatMap((node) =>
      node.type === 'directory'
        ? [node, ...this._flattenTree(node.children || [])]
        : [node]
    );
  }
}

module.exports = new AiService();
