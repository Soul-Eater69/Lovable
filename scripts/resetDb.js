/**
 * Database reset script.
 * Deletes the SQLite database and all project files.
 * USE WITH CAUTION — data is permanently deleted.
 *
 * Usage: node scripts/resetDb.js
 */

'use strict';

require('dotenv').config();

const fs   = require('fs');
const path = require('path');
const { DB_PATH, PROJECTS_BASE_DIR } = require('../src/config/constants');

const readline = require('readline');
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

rl.question('This will delete ALL data. Type "yes" to confirm: ', (answer) => {
  rl.close();
  if (answer.toLowerCase() !== 'yes') {
    console.log('Aborted.');
    process.exit(0);
  }

  // Delete database
  [DB_PATH, `${DB_PATH}-wal`, `${DB_PATH}-shm`].forEach((f) => {
    if (fs.existsSync(f)) {
      fs.unlinkSync(f);
      console.log(`Deleted: ${f}`);
    }
  });

  // Delete all project files
  if (fs.existsSync(PROJECTS_BASE_DIR)) {
    fs.rmSync(PROJECTS_BASE_DIR, { recursive: true, force: true });
    fs.mkdirSync(PROJECTS_BASE_DIR, { recursive: true });
    console.log(`Cleared: ${PROJECTS_BASE_DIR}`);
  }

  console.log('Database reset complete. Run "npm run dev" to re-initialise.');
});
