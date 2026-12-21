// Test helpers: build a fresh database from database/schema.sql, start the real
// server on a free port, and talk to it like a browser on orbitiraq.com.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const net = require('node:net');
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');

const ROOT = path.resolve(__dirname, '..');
const SCHEMA = path.resolve(ROOT, '..', 'database', 'schema.sql');

function freePort() {
  return new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
}

function freshDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-test-'));
  const file = path.join(dir, 'orbit.db');
  const init = new Database(file);
  init.exec(fs.readFileSync(SCHEMA, 'utf8'));
  init.close();
  // Production gets new tables through migrations; apply any that schema.sql does not have yet.
  require('node:child_process').execFileSync(process.execPath, ['src/db/migrate.js'], { cwd: ROOT, env: { ...process.env, DB_PATH: file }, stdio: 'ignore' });
  const db = new Database(file);
  return { db, file, dir };
}

// Insert a row, filling NOT NULL columns that have no default with simple values.
function insert(db, table, vals) {
  const sql = (db.prepare('SELECT sql FROM sqlite_master WHERE name=?').get(table) || {}).sql || '';
  const cols = db.prepare(`PRAGMA table_info("${table}")`).all();
  const row = {};
  for (const c of cols) {
    if (c.name in vals) { row[c.name] = vals[c.name]; continue; }
    if (!(c.notnull && c.dflt_value === null && !c.pk)) continue;
    const ck = sql.match(new RegExp('"?' + c.name + '"?[^,]*?CHECK\\s*\\(\\s*"?' + c.name + '"?\\s+IN\\s*\\(\\s*\'([^\']*)\''));
    row[c.name] = ck ? ck[1] : /INT|REAL|NUM/i.test(c.type) ? 0 : 'test';
  }
  const k = Object.keys(row);
  return Number(db.prepare(`INSERT INTO "${table}"(${k.map((x) => `"${x}"`).join(',')}) VALUES(${k.map(() => '?').join(',')})`).run(...k.map((x) => row[x])).lastInsertRowid);
}

function addUser(db, { email, password = 'Test-password-123', role = 'user', totp = 0 }) {
  return insert(db, 'users', { email, password_hash: bcrypt.hashSync(password, 4), first_name: 'Test', last_name: 'User', role, status: 'active', locale: 'ar', email_verified: 1, totp_enabled: totp });
}

async function startServer(dbFile, extraEnv = {}) {
  const port = await freePort();
  const env = { ...process.env, NODE_ENV: 'test', PORT: String(port), DB_PATH: dbFile, OPENAI_API_KEY: 'test-dummy-key', SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', SMTP_USER: 'x', SMTP_PASS: 'x', ORBIT_MANUAL_PAYMENTS: '0', ORBIT_EMAIL_DNS_CHECK: '0', ...extraEnv };
  const child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; child.stdout.on('data', (d) => { log += d; }); child.stderr.on('data', (d) => { log += d; });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(base + '/api/health'); if (r.ok) break; } catch (e) {}
    if (child.exitCode !== null) throw new Error('server exited during start:\n' + log);
    await new Promise((r) => setTimeout(r, 200));
  }
  return { base, child, log: () => log, stop: () => new Promise((r) => { if (child.exitCode !== null) return r(); child.once('exit', r); child.kill('SIGTERM'); }) };
}

async function api(base, method, p, body, cookie) {
  const headers = { Origin: 'https://orbitiraq.com' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  const r = await fetch(base + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  let json = null; try { json = await r.json(); } catch (e) {}
  const set = (r.headers.getSetCookie ? r.headers.getSetCookie() : []).map((c) => c.split(';')[0]).join('; ');
  return { status: r.status, json, cookie: set };
}

async function alive(base) {
  try { const r = await fetch(base + '/api/health'); return r.ok; } catch (e) { return false; }
}

// fix86: a solved picture code for tests: ask the server for one, read its answer from the database.
async function solvedCaptcha(base, dbFile) {
  const r = await fetch(base + '/api/auth/captcha'); const j = await r.json();
  const Database = require('better-sqlite3'); const d = new Database(dbFile, { readonly: true });
  const row = d.prepare('SELECT code FROM orbit_captchas WHERE id = ?').get(j.id); d.close();
  return { captchaId: j.id, captchaAnswer: row.code };
}

module.exports = { freshDb, insert, addUser, startServer, api, alive, solvedCaptcha };
