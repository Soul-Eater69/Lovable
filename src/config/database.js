/**
 * Database Configuration — SQLite via better-sqlite3
 *
 * Why SQLite?
 * -----------
 * - Zero infrastructure: no separate database server to run or connect to
 * - Perfectly sufficient for a SaaS app with < 10,000 concurrent users
 * - ACID-compliant with WAL mode for high read concurrency
 * - The database file ships with the project, making dev setup trivial
 * - Easy to swap for PostgreSQL later via Knex.js migration
 *
 * Schema Design:
 * - users          → account + auth credentials
 * - projects       → one workspace per "app" the user is building
 * - project_files  → metadata about each file in a project
 * - messages       → full AI conversation history per project
 */

'use strict';

const Database = require('better-sqlite3');
const path     = require('path');
const fs       = require('fs');
const { DB_PATH } = require('./constants');
const logger   = require('../utils/logger');

// Ensure the data directory exists
const dbDir = path.dirname(DB_PATH);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

let db;

/**
 * Initialise the SQLite connection and run schema migrations.
 * Called once at application startup.
 *
 * @returns {Database} - The open database instance
 */
function initDatabase() {
  if (db) return db;

  db = new Database(DB_PATH, {
    // verbose: logger.debug.bind(logger),  // Uncomment for query logging
  });

  // WAL mode: readers don't block writers, writers don't block readers.
  // Critical for our use-case where AI streaming writes messages while
  // the client polls for project state.
  db.pragma('journal_mode = WAL');

  // Enforce foreign key constraints (SQLite disables them by default)
  db.pragma('foreign_keys = ON');

  // Increase cache for better read performance
  db.pragma('cache_size = -64000'); // 64 MB

  runMigrations();

  logger.info(`Database initialised at ${DB_PATH}`);
  return db;
}

/**
 * Run all schema migrations in order.
 * Using a simple version table avoids re-running migrations on restart.
 */
function runMigrations() {
  // Create schema_version table if it doesn't exist
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_version (
      version    INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  const currentVersion = db.prepare(
    'SELECT MAX(version) AS v FROM schema_version'
  ).get().v || 0;

  const migrations = [
    { version: 1, fn: migration_001_initial_schema },
    { version: 2, fn: migration_002_add_project_settings },
  ];

  for (const { version, fn } of migrations) {
    if (version > currentVersion) {
      logger.info(`Running migration ${version}...`);
      db.transaction(() => {
        fn();
        db.prepare('INSERT INTO schema_version (version) VALUES (?)').run(version);
      })();
      logger.info(`Migration ${version} complete.`);
    }
  }
}

// ── Migration 001: Initial Schema ────────────────────────────────────────────

function migration_001_initial_schema() {
  db.exec(`
    -- ── Users ────────────────────────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS users (
      id           TEXT PRIMARY KEY,            -- UUID v4
      email        TEXT NOT NULL UNIQUE,
      username     TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      avatar_url   TEXT,
      github_id    TEXT UNIQUE,                 -- for future OAuth
      plan         TEXT NOT NULL DEFAULT 'free' CHECK(plan IN ('free', 'pro', 'team')),
      created_at   TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at   TEXT NOT NULL DEFAULT (datetime('now')),
      last_login   TEXT
    );

    -- ── Projects ─────────────────────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS projects (
      id           TEXT PRIMARY KEY,            -- UUID v4
      user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name         TEXT NOT NULL,
      description  TEXT,
      framework    TEXT NOT NULL DEFAULT 'html', -- html | react | vue | nextjs | express
      status       TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'archived', 'deleted')),
      thumbnail    TEXT,                        -- base64 or URL
      created_at   TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at   TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_projects_user_id ON projects(user_id);
    CREATE INDEX IF NOT EXISTS idx_projects_status  ON projects(status);

    -- ── Project Files ─────────────────────────────────────────────────────────
    -- Stores metadata; actual file content lives on the filesystem.
    -- This hybrid approach keeps the DB lean while allowing fast queries.
    CREATE TABLE IF NOT EXISTS project_files (
      id           TEXT PRIMARY KEY,
      project_id   TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      path         TEXT NOT NULL,               -- relative to project root e.g. src/App.jsx
      language     TEXT,                        -- detected language for syntax highlighting
      size_bytes   INTEGER DEFAULT 0,
      is_directory INTEGER NOT NULL DEFAULT 0,  -- 0 = file, 1 = directory
      created_at   TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at   TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(project_id, path)
    );

    CREATE INDEX IF NOT EXISTS idx_files_project_id ON project_files(project_id);

    -- ── Messages ──────────────────────────────────────────────────────────────
    -- Complete conversation history per project.
    CREATE TABLE IF NOT EXISTS messages (
      id           TEXT PRIMARY KEY,
      project_id   TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      role         TEXT NOT NULL CHECK(role IN ('user', 'assistant', 'system')),
      content      TEXT NOT NULL,               -- raw text of the message
      files_changed TEXT,                       -- JSON array of file paths changed
      token_count  INTEGER,                     -- for usage tracking
      created_at   TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_messages_project_id ON messages(project_id);
    CREATE INDEX IF NOT EXISTS idx_messages_created_at ON messages(created_at);
  `);
}

// ── Migration 002: Project Settings ──────────────────────────────────────────

function migration_002_add_project_settings() {
  db.exec(`
    ALTER TABLE projects ADD COLUMN settings TEXT DEFAULT '{}';
    ALTER TABLE projects ADD COLUMN last_prompt TEXT;
    ALTER TABLE projects ADD COLUMN deploy_url TEXT;
  `);
}

/**
 * Returns the initialised database instance.
 * Throws if initDatabase() hasn't been called yet.
 */
function getDb() {
  if (!db) {
    return initDatabase();
  }
  return db;
}

/**
 * Gracefully close the database connection.
 * Called during process shutdown to ensure WAL checkpoint completes.
 */
function closeDatabase() {
  if (db) {
    db.close();
    db = null;
    logger.info('Database connection closed.');
  }
}

module.exports = { initDatabase, getDb, closeDatabase };
