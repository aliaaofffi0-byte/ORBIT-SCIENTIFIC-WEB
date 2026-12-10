// Review H9 + P3 + M-i: same code for staging (origins from .env), deployed commit in /api/health,
// boots without an OpenAI key, proofs never served, emailVerified, no self-approval.
// Run: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { freshDb, addUser, insert, startServer } = require('./helpers');

let srv, ctx;
test.before(async () => {
  ctx = freshDb();
  addUser(ctx.db, { email: 'me@test.local' });
  ctx.db.close();
  fs.mkdirSync(path.join(__dirname, '..', 'uploads', 'proofs'), { recursive: true });
  fs.writeFileSync(path.join(__dirname, '..', 'uploads', 'proofs', 'secret-test.png'), 'x');
  srv = await startServer(ctx.file, { OPENAI_API_KEY: '', ALLOWED_ORIGINS: 'https://staging.example.test, https://staging-dash.example.test' });
});
test.after(async () => {
  if (srv) await srv.stop();
  try { fs.unlinkSync(path.join(__dirname, '..', 'uploads', 'proofs', 'secret-test.png')); } catch (e) {}
});
const post = (p, origin, body) => fetch(srv.base + p, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });

test('H9: allowed site addresses come from ALLOWED_ORIGINS (staging runs the same code)', async () => {
  const ok = await post('/api/auth/login', 'https://staging.example.test', { email: 'me@test.local', password: 'Test-password-123' });
  assert.equal(ok.status, 200);
  const other = await post('/api/auth/login', 'https://evil.example.test', { email: 'me@test.local', password: 'Test-password-123' });
  assert.ok(other.status >= 400, 'an unknown site is refused');
});

test('H9: /api/health shows the version and the deployed commit; the server starts without an OpenAI key', async () => {
  const h = await (await fetch(srv.base + '/api/health')).json();
  assert.equal(h.ok, true);
  assert.equal(h.version, require('../package.json').version);
  assert.ok('commit' in h);
});

test('M-i: payment proofs are never served, however the path is written', async () => {
  for (const p of ['/uploads/proofs/secret-test.png', '/uploads/%70roofs/secret-test.png', '/uploads//proofs/secret-test.png', '/uploads/Proofs/secret-test.png', '/uploads/%2570roofs/secret-test.png']) {
    const r = await fetch(srv.base + p);
    assert.notEqual(r.status, 200, p);
  }
});

test('P3: /auth/me reports a verified e-mail as verified', async () => {
  const login = await post('/api/auth/login', 'https://staging.example.test', { email: 'me@test.local', password: 'Test-password-123' });
  const cookie = (login.headers.getSetCookie() || []).map((c) => c.split(';')[0]).join('; ');
  const me = await (await fetch(srv.base + '/api/auth/me', { headers: { Cookie: cookie } })).json();
  assert.equal(me.user.emailVerified, true);
});

test('P3: nobody can approve their own payment', () => {
  process.env.DB_PATH = ctx.file;
  const db = new (require('better-sqlite3'))(ctx.file);
  const admin = addUser(db, { email: 'self-admin@test.local', role: 'admin' });
  const course = insert(db, 'courses', { title_ar: 'c', title_en: 'c', slug: 'self-approve', status: 'active' });
  const sub = insert(db, 'subscriptions', { user_id: admin, course_id: course, status: 'pending', proof_image_url: '/x.png', price_paid_cents: 100 });
  db.close();
  const { approveSubscription } = require('../src/utils/subscriptionService');
  assert.throws(() => approveSubscription(sub, admin), /self_approval_forbidden/);
});
