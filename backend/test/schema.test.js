// C5 + H11: the migrations build the same database as production, and a
// database restored from database/schema.sql accepts migrations.
// Run: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const Database = require('better-sqlite3');
const { startServer, api, alive } = require('./helpers');

const ROOT = path.resolve(__dirname, '..');
const SCHEMA = path.resolve(ROOT, '..', 'database', 'schema.sql');

function tmp(name) { return path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-schema-')), name); }
function migrate(file) {
  return execFileSync(process.execPath, ['src/db/migrate.js'], { cwd: ROOT, env: { ...process.env, DB_PATH: file }, encoding: 'utf8' });
}
function shape(db) {
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map((r) => r.name);
  const cols = {};
  for (const t of tables) cols[t] = db.prepare(`PRAGMA table_info("${t}")`).all().map((c) => c.name);
  const indexes = db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND sql IS NOT NULL").all().map((r) => r.name);
  return { tables: new Set(tables), cols, indexes: new Set(indexes) };
}

let migratedFile;

test('C5: `npm run migrate` on an empty database builds every production table, column and index', () => {
  migratedFile = tmp('migrated.db');
  migrate(migratedFile);
  const m = shape(new Database(migratedFile, { readonly: true }));
  // Production = database/schema.sql plus the migrations it has not applied yet.
  const prodFile = tmp('production.db');
  const pinit = new Database(prodFile); pinit.exec(fs.readFileSync(SCHEMA, 'utf8')); pinit.close();
  migrate(prodFile);
  const p = shape(new Database(prodFile, { readonly: true }));
  const missingTables = [...p.tables].filter((t) => !m.tables.has(t));
  assert.deepEqual(missingTables, [], 'tables in production but not built by migrations');
  const extraTables = [...m.tables].filter((t) => !p.tables.has(t));
  assert.deepEqual(extraTables, [], 'tables built by migrations but not in production');
  const missingCols = [];
  for (const t of p.tables) for (const c of p.cols[t]) if (!m.cols[t].includes(c)) missingCols.push(`${t}.${c}`);
  assert.deepEqual(missingCols, [], 'columns missing from migrations');
  const missingIdx = [...p.indexes].filter((i) => !m.indexes.has(i));
  assert.deepEqual(missingIdx, [], 'indexes missing from migrations');
});

test('C5: the runtime schema contract passes on a migrated database', () => {
  const out = execFileSync(process.execPath, ['src/db/runtime-schema-contract.js'], { cwd: ROOT, env: { ...process.env, DB_PATH: migratedFile }, encoding: 'utf8' });
  assert.match(out, /PASS/);
});

test('H11: a database built from database/schema.sql accepts `npm run migrate`', () => {
  const f = tmp('from-schema.db');
  const db = new Database(f); db.exec(fs.readFileSync(SCHEMA, 'utf8')); db.close();
  const out = migrate(f);
  assert.match(out, /marked \d+ migration\(s\) before 035 as applied|no pending migrations|applied 035/);
  const again = migrate(f);
  assert.match(again, /no pending migrations/, 'second run applies nothing');
});

test('C5: registering on a freshly migrated database does not crash the server', async () => {
  const srv = await startServer(migratedFile);
  try {
    const r = await api(srv.base, 'POST', '/api/auth/register', { email: 'new.student@test.local', password: 'Test-password-123', firstName: 'New', lastName: 'Student', ...(await require('./helpers').solvedCaptcha(srv.base, migratedFile)) });
    assert.ok([201, 502].includes(r.status), 'register answered ' + r.status + ' ' + JSON.stringify(r.json));
    assert.notEqual(r.status, 500, 'register answered ' + r.status + ' ' + JSON.stringify(r.json));
    assert.equal(await alive(srv.base), true);
  } finally { await srv.stop(); }
});
