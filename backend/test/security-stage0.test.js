// Stage 0 security fixes (independent review of 10 Dec 2026).
// Run: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const { freshDb, insert, addUser, startServer, api, alive } = require('./helpers');

let srv, ctx, studentCookie, courseSlug;

test.before(async () => {
  ctx = freshDb();
  addUser(ctx.db, { email: 'student@test.local' });
  addUser(ctx.db, { email: 'admin-no2fa@test.local', role: 'admin' });
  const expertId = addUser(ctx.db, { email: 'expert@test.local' });
  const appId = insert(ctx.db, 'research_expert_applications', { user_id: expertId, full_name_ar: 'خبير تجريبي', phone: '07700000001', email: 'private-expert@test.local', cv_file: 'secret-cv.pdf', status: 'active', activation_payment_proof: '/uploads/proofs/secret.png' });
  insert(ctx.db, 'research_expert_profiles', { application_id: appId, user_id: expertId, slug: 'test-expert', active: 1 });
  courseSlug = 'test-course';
  try { insert(ctx.db, 'courses', { slug: courseSlug, status: 'active', price_cents: 1000 }); } catch (e) { courseSlug = null; }
  ctx.db.close();
  srv = await startServer(ctx.file);
  const r = await api(srv.base, 'POST', '/api/auth/login', { email: 'student@test.local', password: 'Test-password-123' });
  assert.equal(r.status, 200, 'student test login works: ' + JSON.stringify(r.json));
  studentCookie = r.cookie;
});

test.after(async () => { if (srv) await srv.stop(); });

test('C1: a malformed conversationId sent to the assistant does not stop the server', async () => {
  for (const p of ['/api/anas/message', '/api/anas-v3/chat/stream']) {
    const r = await api(srv.base, 'POST', p, { message: 'hello', conversationId: { x: 1 } });
    assert.ok(r.status < 600, p + ' answered');
    await new Promise((res) => setTimeout(res, 300));
    assert.equal(await alive(srv.base), true, 'server still up after ' + p);
  }
});

test('C2: password reset with the mail server down answers 200 and the server stays up', async () => {
  const r = await api(srv.base, 'POST', '/api/auth/password-reset/request', { email: 'student@test.local' });
  assert.equal(r.status, 200);
  await new Promise((res) => setTimeout(res, 300));
  assert.equal(await alive(srv.base), true);
});

test('C3: automatic payment routes are closed whatever the letter case, encoding or trailing slash', async () => {
  const paths = ['/zaincash/course/1/start', '/Zaincash/course/1/start', '/ZAINCASH/referral-upgrade/start', '/zaincash/referral-upgrade/start/',
    '/%5Aaincash/course/1/start', '/zaincash/webhook', '/card/checkout', '/Card/Checkout', '/membership/card/start', '/recurring/process-due',
    '/recurring/1/resume', '/apple/verify-course-purchase', '/Apple/verify-membership-purchase', '/transactions'];
  for (const p of paths) {
    const r = await api(srv.base, 'POST', '/api/payments-v2' + p, {}, studentCookie);
    assert.equal(r.status, 409, 'POST ' + p + ' -> ' + r.status + ' ' + JSON.stringify(r.json));
    assert.equal(r.json.error, 'manual_proof_payment_only');
  }
  for (const p of ['/zaincash/return/success', '/Zaincash/transaction/1/status']) {
    const r = await api(srv.base, 'GET', '/api/payments-v2' + p, undefined, studentCookie);
    assert.equal(r.status, 409, 'GET ' + p);
  }
  const ok = await api(srv.base, 'GET', '/api/payments-v2/manual-policy');
  assert.equal(ok.status, 200, 'manual policy still readable');
});

test('C4: paying a course from P2P balance activates it as the system, never as the buyer', async () => {
  assert.ok(courseSlug, 'test course exists');
  ctx.db = new (require('better-sqlite3'))(ctx.file);
  const uid = ctx.db.prepare("SELECT id FROM users WHERE email = 'student@test.local'").get().id;
  ctx.db.prepare("INSERT INTO p2p_balances (user_id, balance_cents) VALUES (?, 5000) ON CONFLICT(user_id) DO UPDATE SET balance_cents = 5000").run(uid);
  const r = await api(srv.base, 'POST', '/api/content/p2p/pay-course', { slug: courseSlug }, studentCookie);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const sub = ctx.db.prepare('SELECT s.status, s.reviewed_by FROM subscriptions s JOIN courses c ON c.id = s.course_id WHERE s.user_id = ? AND c.slug = ?').get(uid, courseSlug);
  assert.equal(sub.status, 'active');
  assert.equal(sub.reviewed_by, null, 'not approved by the buyer');
  assert.equal(ctx.db.prepare('SELECT balance_cents FROM p2p_balances WHERE user_id = ?').get(uid).balance_cents, 4000, 'balance deducted once');
  const again = await api(srv.base, 'POST', '/api/content/p2p/pay-course', { slug: courseSlug }, studentCookie);
  assert.equal(again.status, 409, 'cannot pay twice');
  const ads = await api(srv.base, 'GET', '/api/content/p2p/ads');
  assert.equal(ads.status, 200);
});

test('H3: the public expert profile hides private data', async () => {
  const r = await api(srv.base, 'GET', '/api/research-experts/experts/test-expert');
  assert.equal(r.status, 200);
  const body = JSON.stringify(r.json);
  for (const secret of ['07700000001', 'private-expert@test.local', 'secret-cv.pdf', '/uploads/proofs/secret.png']) assert.ok(!body.includes(secret), 'leaked ' + secret);
  for (const k of ['phone', 'email', 'whatsapp', 'cv_file', 'activation_payment_proof', 'application_id']) assert.ok(!(k in r.json.expert), 'field ' + k + ' exposed');
});

test('Experts market: consultations/requests/orders closed, applying stays open', async () => {
  const r = await api(srv.base, 'POST', '/api/research-experts/consultations', {}, studentCookie);
  assert.equal(r.status, 503);
  const apply = await api(srv.base, 'POST', '/api/research-experts/apply', {}, studentCookie);
  assert.notEqual(apply.status, 503, 'apply is not closed');
});

test('Login: unknown email and wrong password get the same answer', async () => {
  const a = await api(srv.base, 'POST', '/api/auth/login', { email: 'nobody@test.local', password: 'whatever-123' });
  const b = await api(srv.base, 'POST', '/api/auth/login', { email: 'student@test.local', password: 'wrong-password-1' });
  assert.equal(a.status, 401); assert.equal(b.status, 401);
  assert.equal(a.json.error, b.json.error);
  assert.equal(a.json.message, b.json.message);
});

test('Admin without 2FA cannot sign in', async () => {
  const r = await api(srv.base, 'POST', '/api/auth/login', { email: 'admin-no2fa@test.local', password: 'Test-password-123' });
  assert.equal(r.status, 403);
  assert.equal(r.json.error, 'admin_2fa_required');
});

test('Verification codes use a cryptographic generator', async () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'src', 'routes', 'auth.js'), 'utf8');
  assert.ok(!/Math\.random\(\)/.test(src), 'auth.js must not use Math.random');
});
