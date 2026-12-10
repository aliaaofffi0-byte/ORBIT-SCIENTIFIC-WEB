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
// Migrations from this one on are written to be safe on any existing database.
const BASELINE_BEFORE = '035';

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
    .filter(file => /^\d{3}[a-z]?_.*\.(sql|js)$/.test(file))
    .sort();

  // H11 baseline: a database restored from database/schema.sql (a structure
  // dump of production) has every table but an empty migration ledger.
  // Mark the migrations it already contains as applied, so only newer ones run.
  if (applied.size === 0 && db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='users'").get()) {
    const mark = db.prepare('INSERT OR IGNORE INTO schema_migrations(filename) VALUES (?)');
    const baseline = files.filter(f => f < BASELINE_BEFORE);
    db.transaction(() => baseline.forEach(f => { mark.run(f); applied.add(f); }))();
    console.log(`[migrate] existing database without a ledger: marked ${baseline.length} migration(s) before ${BASELINE_BEFORE} as applied`);
  }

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
