/**
 * Application-wide constants.
 *
 * Centralising magic values here means a single place to update
 * when limits change, and makes the rest of the code self-documenting.
 */

'use strict';

const path = require('path');

module.exports = {
  // ── Server ──────────────────────────────────────────────────────────────
  PORT: parseInt(process.env.PORT, 10) || 3000,
  HOST: process.env.HOST || '0.0.0.0',
  NODE_ENV: process.env.NODE_ENV || 'development',

  // ── Auth ────────────────────────────────────────────────────────────────
  JWT_SECRET: process.env.JWT_SECRET || 'change-me-in-production',
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '7d',
  BCRYPT_ROUNDS: parseInt(process.env.BCRYPT_ROUNDS, 10) || 12,

  // ── Database ────────────────────────────────────────────────────────────
  DB_PATH: process.env.DB_PATH
    ? path.resolve(process.env.DB_PATH)
    : path.join(__dirname, '../../data/lovable.db'),

  PROJECTS_BASE_DIR: process.env.PROJECTS_BASE_DIR
    ? path.resolve(process.env.PROJECTS_BASE_DIR)
    : path.join(__dirname, '../../data/projects'),

  // ── AI / Claude ─────────────────────────────────────────────────────────
  CLAUDE_MODEL: process.env.CLAUDE_MODEL || 'claude-opus-4-6',
  AI_MAX_TOKENS: parseInt(process.env.AI_MAX_TOKENS, 10) || 8192,

  // ── Rate Limiting ───────────────────────────────────────────────────────
  RATE_LIMIT_WINDOW_MS: parseInt(process.env.RATE_LIMIT_WINDOW_MS, 10) || 15 * 60 * 1000,
  RATE_LIMIT_MAX_REQUESTS: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS, 10) || 100,
  AI_RATE_LIMIT_MAX: parseInt(process.env.AI_RATE_LIMIT_MAX, 10) || 20,

  // ── File handling ───────────────────────────────────────────────────────
  MAX_FILE_SIZE_BYTES: (parseInt(process.env.MAX_FILE_SIZE_MB, 10) || 10) * 1024 * 1024,
  ALLOWED_FILE_EXTENSIONS: (
    process.env.ALLOWED_FILE_EXTENSIONS ||
    '.js,.ts,.jsx,.tsx,.html,.css,.json,.md,.txt,.py,.go,.rs,.vue,.svelte,.yaml,.yml,.env.example'
  ).split(','),

  // ── CORS ────────────────────────────────────────────────────────────────
  ALLOWED_ORIGINS: (
    process.env.ALLOWED_ORIGINS || 'http://localhost:3000'
  ).split(','),

  // ── Project limits (per user) ────────────────────────────────────────────
  MAX_PROJECTS_PER_USER: 10,
  MAX_FILES_PER_PROJECT: 100,
  MAX_MESSAGES_PER_PROJECT: 500,

  // ── AI system prompt ─────────────────────────────────────────────────────
  AI_SYSTEM_PROMPT: `You are Lovable, an expert AI software engineer. Your mission is to build beautiful, functional web applications based on user descriptions.

## Your Capabilities
- Generate complete, production-ready web applications (HTML, CSS, JavaScript, React, Node.js, etc.)
- Iteratively refine code based on user feedback
- Explain your technical decisions clearly
- Follow best practices: clean code, accessibility, responsiveness, performance

## Response Format
When generating or modifying files, ALWAYS respond with a structured JSON object:

\`\`\`json
{
  "message": "Human-readable explanation of what you did and why",
  "files": [
    {
      "path": "relative/path/to/file.ext",
      "content": "full file content here",
      "action": "create" | "update" | "delete"
    }
  ],
  "suggestions": ["Optional next steps or improvements"]
}
\`\`\`

## Rules
1. Always generate COMPLETE file contents — never partial snippets
2. Use modern JavaScript (ES2022+), semantic HTML5, and modern CSS
3. Make UIs mobile-first and accessible (WCAG 2.1 AA)
4. Include helpful comments in complex code sections
5. When asked to modify existing files, include ALL content (not just changed parts)
6. Default stack: HTML + CSS + Vanilla JS (unless user specifies otherwise)
7. For React apps, use Vite-compatible structure
8. Ensure all generated code is immediately runnable

## Style
- Clean, modern UI with good typography
- Consistent spacing using CSS custom properties
- Smooth animations and transitions
- Professional color schemes`,
};
