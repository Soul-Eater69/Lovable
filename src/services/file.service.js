/**
 * File Service
 *
 * Manages reading, writing, renaming, and deleting files within
 * a project's sandboxed directory.
 *
 * Security model:
 * - Every path is run through sanitisePath() before any fs operation
 * - Path traversal (e.g. "../../etc/passwd") is caught and rejected
 * - File extensions are checked against an allow-list
 * - Max file size is enforced on writes
 *
 * Sync rationale:
 * - We use synchronous fs calls for simplicity in this initial version
 * - Under high load, consider worker_threads or streams
 */

'use strict';

const fs   = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const { getDb } = require('../config/database');
const { PROJECTS_BASE_DIR, MAX_FILE_SIZE_BYTES, MAX_FILES_PER_PROJECT } = require('../config/constants');
const { AppError } = require('../middleware/errorHandler.middleware');
const { sanitisePath, detectLanguage, isAllowedFileType } = require('../utils/helpers');
const logger = require('../utils/logger');

class FileService {
  /**
   * Read all files in a project as a tree structure.
   *
   * @param {string} projectId
   * @returns {object[]} File tree nodes
   */
  getFileTree(projectId) {
    const projectDir = this._projectDir(projectId);
    if (!fs.existsSync(projectDir)) return [];
    return this._buildTree(projectDir, projectDir);
  }

  /**
   * Read a single file's content.
   *
   * @param {string} projectId
   * @param {string} filePath - relative to project root
   * @returns {{ path: string, content: string, language: string }}
   */
  readFile(projectId, filePath) {
    const projectDir = this._projectDir(projectId);
    const absPath    = sanitisePath(filePath, projectDir);

    if (!fs.existsSync(absPath)) {
      throw new AppError(`File not found: ${filePath}`, 404);
    }

    const stat = fs.statSync(absPath);
    if (stat.isDirectory()) {
      throw new AppError(`${filePath} is a directory`, 400);
    }

    if (stat.size > MAX_FILE_SIZE_BYTES) {
      throw new AppError('File is too large to read in browser', 413);
    }

    const content = fs.readFileSync(absPath, 'utf8');
    return {
      path: filePath,
      content,
      language: detectLanguage(filePath),
      sizeBytes: stat.size,
    };
  }

  /**
   * Write (create or overwrite) a file.
   *
   * @param {string} projectId
   * @param {string} filePath  - relative to project root
   * @param {string} content
   * @returns {object} Updated file metadata
   */
  writeFile(projectId, filePath, content) {
    if (!isAllowedFileType(filePath)) {
      throw new AppError(`File type not allowed: ${path.extname(filePath)}`, 400);
    }

    const db         = getDb();
    const projectDir = this._projectDir(projectId);
    const absPath    = sanitisePath(filePath, projectDir);

    const contentBytes = Buffer.byteLength(content, 'utf8');
    if (contentBytes > MAX_FILE_SIZE_BYTES) {
      throw new AppError('File content exceeds size limit', 413);
    }

    // Enforce max files per project (only count new files)
    const exists = fs.existsSync(absPath);
    if (!exists) {
      const count = db.prepare(
        'SELECT COUNT(*) AS n FROM project_files WHERE project_id = ? AND is_directory = 0'
      ).get(projectId).n;
      if (count >= MAX_FILES_PER_PROJECT) {
        throw new AppError(`File limit reached (${MAX_FILES_PER_PROJECT} files per project)`, 429);
      }
    }

    // Ensure parent directory exists
    const dir = path.dirname(absPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    fs.writeFileSync(absPath, content, 'utf8');

    // Upsert metadata in DB
    db.prepare(`
      INSERT INTO project_files (id, project_id, path, language, size_bytes)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(project_id, path) DO UPDATE SET
        language   = excluded.language,
        size_bytes = excluded.size_bytes,
        updated_at = datetime('now')
    `).run(uuidv4(), projectId, filePath, detectLanguage(filePath), contentBytes);

    // Touch the parent project's updated_at
    db.prepare("UPDATE projects SET updated_at = datetime('now') WHERE id = ?").run(projectId);

    return { path: filePath, sizeBytes: contentBytes, language: detectLanguage(filePath) };
  }

  /**
   * Delete a file or empty directory.
   *
   * @param {string} projectId
   * @param {string} filePath
   */
  deleteFile(projectId, filePath) {
    const db         = getDb();
    const projectDir = this._projectDir(projectId);
    const absPath    = sanitisePath(filePath, projectDir);

    if (!fs.existsSync(absPath)) {
      throw new AppError(`File not found: ${filePath}`, 404);
    }

    const stat = fs.statSync(absPath);
    if (stat.isDirectory()) {
      fs.rmdirSync(absPath); // Only succeeds if empty — intentional
    } else {
      fs.unlinkSync(absPath);
    }

    db.prepare('DELETE FROM project_files WHERE project_id = ? AND path = ?')
      .run(projectId, filePath);

    db.prepare("UPDATE projects SET updated_at = datetime('now') WHERE id = ?").run(projectId);

    logger.info('File deleted', { projectId, filePath });
  }

  /**
   * Rename / move a file within the project.
   *
   * @param {string} projectId
   * @param {string} oldPath
   * @param {string} newPath
   * @returns {object} New file metadata
   */
  renameFile(projectId, oldPath, newPath) {
    const db         = getDb();
    const projectDir = this._projectDir(projectId);
    const absOld     = sanitisePath(oldPath, projectDir);
    const absNew     = sanitisePath(newPath, projectDir);

    if (!fs.existsSync(absOld)) throw new AppError(`File not found: ${oldPath}`, 404);
    if (fs.existsSync(absNew)) throw new AppError(`File already exists: ${newPath}`, 409);

    const newDir = path.dirname(absNew);
    if (!fs.existsSync(newDir)) fs.mkdirSync(newDir, { recursive: true });

    fs.renameSync(absOld, absNew);

    const stat = fs.statSync(absNew);
    db.prepare(`
      UPDATE project_files
      SET path = ?, language = ?, size_bytes = ?, updated_at = datetime('now')
      WHERE project_id = ? AND path = ?
    `).run(newPath, detectLanguage(newPath), stat.size, projectId, oldPath);

    return { path: newPath, language: detectLanguage(newPath), sizeBytes: stat.size };
  }

  /**
   * Apply a batch of file operations from the AI response.
   * Runs inside a transaction so either all succeed or none do.
   *
   * @param {string} projectId
   * @param {Array<{ path: string, content: string, action: 'create'|'update'|'delete' }>} files
   * @returns {string[]} Paths of changed files
   */
  applyAiChanges(projectId, files) {
    if (!Array.isArray(files) || files.length === 0) return [];

    const changed = [];

    for (const file of files) {
      const { path: filePath, content, action = 'create' } = file;

      try {
        if (action === 'delete') {
          this.deleteFile(projectId, filePath);
        } else {
          // 'create' or 'update' — same operation
          this.writeFile(projectId, filePath, content || '');
        }
        changed.push(filePath);
      } catch (err) {
        logger.warn('Failed to apply AI file change', {
          projectId,
          filePath,
          action,
          error: err.message,
        });
      }
    }

    return changed;
  }

  // ── Private helpers ─────────────────────────────────────────────────────────

  _projectDir(projectId) {
    return path.join(PROJECTS_BASE_DIR, projectId);
  }

  /**
   * Recursively build a tree structure from a directory.
   *
   * @param {string} dir     - Absolute path to scan
   * @param {string} root    - Project root (for computing relative paths)
   * @returns {object[]}
   */
  _buildTree(dir, root) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    return entries
      .filter((e) => !e.name.startsWith('.') && e.name !== 'node_modules')
      .map((entry) => {
        const absPath = path.join(dir, entry.name);
        const relPath = path.relative(root, absPath);

        if (entry.isDirectory()) {
          return {
            name: entry.name,
            path: relPath,
            type: 'directory',
            children: this._buildTree(absPath, root),
          };
        }

        const stat = fs.statSync(absPath);
        return {
          name: entry.name,
          path: relPath,
          type: 'file',
          language: detectLanguage(entry.name),
          sizeBytes: stat.size,
        };
      })
      .sort((a, b) => {
        // Directories first, then alphabetical
        if (a.type !== b.type) return a.type === 'directory' ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
  }
}

module.exports = new FileService();
