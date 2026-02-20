/**
 * Project Service
 *
 * Manages the lifecycle of user projects:
 * - Create / Read / Update / Delete (soft delete) projects
 * - Scaffold initial file structure based on framework choice
 * - Export project as ZIP archive
 *
 * Projects are stored in two places:
 * 1. SQLite — metadata (name, description, framework, status)
 * 2. File system — actual source files at PROJECTS_BASE_DIR/{projectId}/
 *
 * This hybrid approach keeps the DB lean and lets us serve file contents
 * directly via Express static / streaming without a DB round-trip.
 */

'use strict';

const fs      = require('fs');
const path    = require('path');
const archiver = require('archiver');
const { v4: uuidv4 } = require('uuid');
const { getDb } = require('../config/database');
const { PROJECTS_BASE_DIR, MAX_PROJECTS_PER_USER } = require('../config/constants');
const { AppError } = require('../middleware/errorHandler.middleware');
const { detectLanguage } = require('../utils/helpers');
const logger  = require('../utils/logger');

// Ensure the projects base directory exists
if (!fs.existsSync(PROJECTS_BASE_DIR)) {
  fs.mkdirSync(PROJECTS_BASE_DIR, { recursive: true });
}

// ── Boilerplate templates ─────────────────────────────────────────────────────

const TEMPLATES = {
  html: {
    'index.html': `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>My App</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <div id="app">
    <h1>Hello from Lovable!</h1>
    <p>Start building your app. Tell the AI what you want to create.</p>
  </div>
  <script src="script.js"></script>
</body>
</html>`,
    'styles.css': `*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

:root {
  --color-bg: #0f172a;
  --color-surface: #1e293b;
  --color-border: #334155;
  --color-text: #f1f5f9;
  --color-primary: #6366f1;
  --font-sans: 'Inter', system-ui, -apple-system, sans-serif;
  --radius: 0.5rem;
}

body {
  font-family: var(--font-sans);
  background: var(--color-bg);
  color: var(--color-text);
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
}

#app {
  text-align: center;
  padding: 2rem;
}

h1 {
  font-size: 2.5rem;
  font-weight: 700;
  color: var(--color-primary);
  margin-bottom: 1rem;
}`,
    'script.js': `// Your JavaScript goes here
console.log('App initialised!');
`,
  },
  react: {
    'package.json': JSON.stringify({
      name: 'my-react-app',
      version: '0.1.0',
      type: 'module',
      scripts: { dev: 'vite', build: 'vite build', preview: 'vite preview' },
      dependencies: { react: '^18.3.1', 'react-dom': '^18.3.1' },
      devDependencies: { '@vitejs/plugin-react': '^4.3.1', vite: '^5.4.1' },
    }, null, 2),
    'index.html': `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>My React App</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.jsx"></script>
  </body>
</html>`,
    'vite.config.js': `import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({ plugins: [react()] });`,
    'src/main.jsx': `import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);`,
    'src/App.jsx': `import React from 'react';
import './App.css';

function App() {
  return (
    <div className="app">
      <h1>Hello from Lovable React!</h1>
      <p>Start building your app.</p>
    </div>
  );
}

export default App;`,
    'src/index.css': `*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: system-ui, sans-serif; background: #0f172a; color: #f1f5f9; }`,
    'src/App.css': `.app { min-height: 100vh; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; }
h1 { font-size: 2.5rem; color: #6366f1; margin-bottom: 1rem; }`,
  },
};

// ── Service Class ─────────────────────────────────────────────────────────────

class ProjectService {
  /**
   * Create a new project, scaffold its directory, and seed the initial files.
   *
   * @param {string} userId
   * @param {{ name: string, description?: string, framework?: string }} data
   * @returns {object} Created project
   */
  create(userId, { name, description = '', framework = 'html' }) {
    const db = getDb();

    // Enforce per-user project limit
    const count = db.prepare(
      "SELECT COUNT(*) AS n FROM projects WHERE user_id = ? AND status != 'deleted'"
    ).get(userId).n;

    if (count >= MAX_PROJECTS_PER_USER) {
      throw new AppError(
        `Project limit reached (${MAX_PROJECTS_PER_USER} per user). Delete an existing project first.`,
        429
      );
    }

    const id = uuidv4();

    // Use a transaction: DB insert + file scaffold must both succeed or both fail
    db.transaction(() => {
      db.prepare(`
        INSERT INTO projects (id, user_id, name, description, framework)
        VALUES (?, ?, ?, ?, ?)
      `).run(id, userId, name, description, framework);

      this._scaffoldProject(id, framework);
    })();

    logger.info('Project created', { projectId: id, userId, framework });
    return this.getById(id, userId);
  }

  /**
   * Get all projects for a user (excluding soft-deleted).
   *
   * @param {string} userId
   * @returns {object[]}
   */
  listByUser(userId) {
    const db = getDb();
    return db.prepare(`
      SELECT
        p.*,
        (SELECT COUNT(*) FROM messages WHERE project_id = p.id) AS message_count,
        (SELECT COUNT(*) FROM project_files WHERE project_id = p.id) AS file_count
      FROM projects p
      WHERE p.user_id = ? AND p.status != 'deleted'
      ORDER BY p.updated_at DESC
    `).all(userId);
  }

  /**
   * Get a single project by ID, verifying ownership.
   *
   * @param {string} projectId
   * @param {string} userId
   * @returns {object}
   */
  getById(projectId, userId) {
    const db = getDb();
    const project = db.prepare(
      "SELECT * FROM projects WHERE id = ? AND user_id = ? AND status != 'deleted'"
    ).get(projectId, userId);

    if (!project) throw new AppError('Project not found', 404);
    return project;
  }

  /**
   * Update project metadata.
   *
   * @param {string} projectId
   * @param {string} userId
   * @param {{ name?: string, description?: string, settings?: object }} updates
   * @returns {object} Updated project
   */
  update(projectId, userId, updates) {
    const db = getDb();
    this.getById(projectId, userId); // Ownership check

    const { name, description, settings, deploy_url, thumbnail } = updates;

    db.prepare(`
      UPDATE projects
      SET
        name        = COALESCE(?, name),
        description = COALESCE(?, description),
        settings    = COALESCE(?, settings),
        deploy_url  = COALESCE(?, deploy_url),
        thumbnail   = COALESCE(?, thumbnail),
        updated_at  = datetime('now')
      WHERE id = ?
    `).run(
      name || null,
      description !== undefined ? description : null,
      settings ? JSON.stringify(settings) : null,
      deploy_url || null,
      thumbnail || null,
      projectId
    );

    return this.getById(projectId, userId);
  }

  /**
   * Soft-delete a project (keeps data for potential recovery).
   * Also removes the file system directory.
   *
   * @param {string} projectId
   * @param {string} userId
   */
  delete(projectId, userId) {
    const db = getDb();
    this.getById(projectId, userId); // Ownership check

    db.prepare(
      "UPDATE projects SET status = 'deleted', updated_at = datetime('now') WHERE id = ?"
    ).run(projectId);

    // Remove from filesystem asynchronously so the response isn't blocked
    const projectDir = this._projectDir(projectId);
    fs.rm(projectDir, { recursive: true, force: true }, (err) => {
      if (err) logger.warn('Failed to delete project directory', { projectId, err: err.message });
    });

    logger.info('Project deleted', { projectId, userId });
  }

  /**
   * Get conversation history for a project.
   *
   * @param {string} projectId
   * @param {string} userId
   * @param {{ limit?: number, offset?: number }} opts
   * @returns {object[]}
   */
  getMessages(projectId, userId, { limit = 50, offset = 0 } = {}) {
    this.getById(projectId, userId); // Ownership check
    const db = getDb();

    return db.prepare(`
      SELECT id, role, content, files_changed, created_at
      FROM messages
      WHERE project_id = ?
      ORDER BY created_at ASC
      LIMIT ? OFFSET ?
    `).all(projectId, limit, offset);
  }

  /**
   * Export a project as a ZIP archive stream.
   *
   * @param {string} projectId
   * @param {string} userId
   * @param {import('http').ServerResponse} res - Express response to pipe into
   */
  exportZip(projectId, userId, res) {
    this.getById(projectId, userId); // Ownership check

    const projectDir = this._projectDir(projectId);
    if (!fs.existsSync(projectDir)) {
      throw new AppError('No files to export yet — generate some code first', 404);
    }

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="project-${projectId}.zip"`);

    const archive = archiver('zip', { zlib: { level: 9 } });
    archive.on('error', (err) => { throw err; });
    archive.pipe(res);
    archive.directory(projectDir, false);
    archive.finalize();
  }

  // ── Private helpers ─────────────────────────────────────────────────────────

  /**
   * Absolute path to a project's source directory.
   *
   * @param {string} projectId
   * @returns {string}
   */
  _projectDir(projectId) {
    return path.join(PROJECTS_BASE_DIR, projectId);
  }

  /**
   * Create the project directory and seed it with framework template files.
   * Also records each file in the project_files table.
   *
   * @param {string} projectId
   * @param {string} framework
   */
  _scaffoldProject(projectId, framework) {
    const db = getDb();
    const projectDir = this._projectDir(projectId);
    fs.mkdirSync(projectDir, { recursive: true });

    const template = TEMPLATES[framework] || TEMPLATES.html;

    const insertFile = db.prepare(`
      INSERT OR REPLACE INTO project_files (id, project_id, path, language, size_bytes)
      VALUES (?, ?, ?, ?, ?)
    `);

    for (const [filePath, content] of Object.entries(template)) {
      const absPath = path.join(projectDir, filePath);
      const dir     = path.dirname(absPath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

      fs.writeFileSync(absPath, content, 'utf8');

      insertFile.run(
        uuidv4(),
        projectId,
        filePath,
        detectLanguage(filePath),
        Buffer.byteLength(content, 'utf8')
      );
    }
  }
}

module.exports = new ProjectService();
