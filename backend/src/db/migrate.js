/**
 * Candidate migration runner: supports existing .sql files and opt-in .js
 * modules exporting up(db). Each migration and its ledger row are atomic.
 * Keep a copy of the original runner before applying this candidate.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const db = require('./connection');
const MIGRATIONS_DIR = path.join(__dirname, 'migrations');

function ensureMigrationsTable() {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    filename TEXT NOT NULL UNIQUE,
    applied_at TEXT NOT NULL DEFAULT (datetime('now'))
  );`);
}

function run() {
  ensureMigrationsTable();
  const applied = new Set(db.prepare('SELECT filename FROM schema_migrations').all().map(r => r.filename));
  const files = fs.readdirSync(MIGRATIONS_DIR)
    .filter(file =>
      file.endsWith('.sql') ||
      ['024_lms_course_modules.js', '025_recurring_membership_billing_cycle.js', '026_runtime_schema.js'].includes(file)
    )
    .filter(file => !file.startsWith('.'))
    .sort();

  let ran = 0;
  for (const file of files) {
    if (applied.has(file)) continue;
    const tx = db.transaction(() => {
      if (file.endsWith('.sql')) db.exec(fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'));
      else {
        const migrationPath = path.join(MIGRATIONS_DIR, file);
        delete require.cache[require.resolve(migrationPath)];
        const migration = require(migrationPath);
        if (!migration || typeof migration.up !== 'function') throw new Error(`${file} must export up(db)`);
        migration.up(db);
      }
      db.prepare('INSERT INTO schema_migrations(filename) VALUES (?)').run(file);
    });
    tx();
    ran++;
    console.log(`[migrate] applied ${file}`);
  }
  console.log(ran ? `[migrate] done, ${ran} migration(s) applied` : '[migrate] no pending migrations');
}

if (require.main === module) run();
module.exports = { run };
