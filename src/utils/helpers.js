/**
 * General utility helpers used across services and controllers.
 */

'use strict';

const path = require('path');
const { ALLOWED_FILE_EXTENSIONS } = require('../config/constants');

/**
 * Detect programming language from file extension.
 * Used to populate the `language` column in project_files and
 * to drive syntax highlighting on the frontend.
 *
 * @param {string} filePath
 * @returns {string}
 */
function detectLanguage(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const map = {
    '.js': 'javascript', '.mjs': 'javascript', '.cjs': 'javascript',
    '.ts': 'typescript', '.tsx': 'typescript',
    '.jsx': 'javascriptreact',
    '.html': 'html', '.htm': 'html',
    '.css': 'css', '.scss': 'scss', '.sass': 'sass', '.less': 'less',
    '.json': 'json', '.jsonc': 'jsonc',
    '.md': 'markdown', '.mdx': 'markdown',
    '.py': 'python',
    '.go': 'go',
    '.rs': 'rust',
    '.java': 'java',
    '.c': 'c', '.cpp': 'cpp', '.h': 'c',
    '.sh': 'shellscript', '.bash': 'shellscript',
    '.yaml': 'yaml', '.yml': 'yaml',
    '.toml': 'toml',
    '.sql': 'sql',
    '.graphql': 'graphql', '.gql': 'graphql',
    '.vue': 'vue',
    '.svelte': 'svelte',
    '.env': 'dotenv',
    '.txt': 'plaintext',
    '.xml': 'xml',
    '.dockerfile': 'dockerfile',
  };
  return map[ext] || 'plaintext';
}

/**
 * Sanitise a file path to prevent directory traversal attacks.
 * Strips leading slashes, resolves ".." sequences, and ensures the
 * resolved path stays within the project root.
 *
 * @param {string} filePath   - user-supplied relative path
 * @param {string} projectDir - absolute path to the project root
 * @returns {string}          - safe absolute path
 * @throws {Error}            - if the path escapes the project root
 */
function sanitisePath(filePath, projectDir) {
  // Normalise separators and remove leading slashes
  const normalised = filePath.replace(/\\/g, '/').replace(/^\/+/, '');

  const resolved = path.resolve(projectDir, normalised);

  if (!resolved.startsWith(path.resolve(projectDir))) {
    throw new Error('Path traversal detected');
  }

  return resolved;
}

/**
 * Check whether a file extension is in the allow-list.
 *
 * @param {string} filePath
 * @returns {boolean}
 */
function isAllowedFileType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  // Always allow files with no extension (e.g. Dockerfile, Makefile)
  if (!ext) return true;
  return ALLOWED_FILE_EXTENSIONS.includes(ext);
}

/**
 * Parse the JSON block from an AI response.
 * The AI is instructed to wrap its response in a JSON block but may
 * occasionally add extra prose before or after it.
 *
 * @param {string} rawResponse
 * @returns {{ message: string, files: Array, suggestions: Array }}
 */
function parseAiResponse(rawResponse) {
  // Try a JSON code fence first
  const fenceMatch = rawResponse.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenceMatch) {
    try {
      return JSON.parse(fenceMatch[1]);
    } catch {/* fall through */}
  }

  // Try parsing the whole string as JSON
  try {
    return JSON.parse(rawResponse);
  } catch {/* fall through */}

  // Fall back: treat the entire response as a message with no file changes
  return {
    message: rawResponse,
    files: [],
    suggestions: [],
  };
}

/**
 * Build a human-readable file size string.
 *
 * @param {number} bytes
 * @returns {string}
 */
function formatFileSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Async sleep — used for retry back-off.
 *
 * @param {number} ms
 * @returns {Promise<void>}
 */
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Retry a function with exponential backoff.
 *
 * @param {Function} fn       - async function to retry
 * @param {number}   retries  - maximum retry attempts
 * @param {number}   base     - base delay in ms (doubles each attempt)
 * @returns {Promise<*>}
 */
async function withRetry(fn, retries = 3, base = 1000) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt < retries) {
        await sleep(base * Math.pow(2, attempt));
      }
    }
  }
  throw lastError;
}

/**
 * Strip ANSI escape codes from a string (for clean log output).
 *
 * @param {string} str
 * @returns {string}
 */
function stripAnsi(str) {
  // eslint-disable-next-line no-control-regex
  return str.replace(/\x1B\[[0-9;]*[mGKJHFABCDsurRl]/g, '');
}

module.exports = {
  detectLanguage,
  sanitisePath,
  isAllowedFileType,
  parseAiResponse,
  formatFileSize,
  sleep,
  withRetry,
  stripAnsi,
};
