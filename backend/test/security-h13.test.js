// Review H1, H2, H13: lockout, account pre-hijack, 2FA re-auth, atomic codes,
// no-store, payment-proof dedupe, PNG integrity, active-expert check.
// Run: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const speakeasy = require('speakeasy');
const { freshDb, insert, addUser, startServer, solvedCaptcha } = require('./helpers');

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
let ctx, srv, ipN = 1;
const newIp = () => `10.0.${Math.floor(ipN / 250)}.${(ipN++ % 250) + 1}`;

async function call(method, p, body, { cookie, ip } = {}) {
  const headers = { Origin: 'https://orbitiraq.com', 'X-Forwarded-For': ip || newIp() };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  const r = await fetch(srv.base + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  let json = null; try { json = await r.json(); } catch (e) {}
  const set = (r.headers.getSetCookie ? r.headers.getSetCookie() : []).map((c) => c.split(';')[0]).join('; ');
  return { status: r.status, json, cookie: set, headers: r.headers };
}
const user = (email) => ctx.db.prepare('SELECT * FROM users WHERE email = ?').get(email);

test.before(async () => {
  ctx = freshDb();
  addUser(ctx.db, { email: 'lock@test.local' });
  addUser(ctx.db, { email: 'twofa@test.local' });
  addUser(ctx.db, { email: 'reset@test.local' });
  addUser(ctx.db, { email: 'otp@test.local' });
  addUser(ctx.db, { email: 'client@test.local' });
  addUser(ctx.db, { email: 'newadmin@test.local', role: 'admin' });
  // An account registered by an attacker with the victim's email, never verified.
  const id = addUser(ctx.db, { email: 'victim@test.local', password: 'attacker-pass-1' });
  ctx.db.prepare('UPDATE users SET email_verified = 0, email_verification_code_hash = ?, email_verification_expires_at = ? WHERE id = ?')
    .run(sha('111111'), new Date(Date.now() + 600000).toISOString(), id);
  // Experts: one active, one suspended.
  for (const [email, suspended] of [['active-expert@test.local', 0], ['suspended-expert@test.local', 1]]) {
    const uid = addUser(ctx.db, { email });
    const app = insert(ctx.db, 'research_expert_applications', { user_id: uid, status: 'active' });
    insert(ctx.db, 'research_experts', { user_id: uid, application_id: app, public_slug: 'x-' + uid, display_name: 'X', academic_title: 'Dr', precise_specialty: 'Y', bio_ar: 'Z', active: 1, suspended });
  }
  srv = await startServer(ctx.file);
});
test.after(async () => { if (srv) await srv.stop(); });

test('H13: auth answers are never cached (Cache-Control: no-store)', async () => {
  const r = await call('POST', '/api/auth/login', { email: 'nobody@test.local', password: 'x-123456789' });
  assert.match(r.headers.get('cache-control') || '', /no-store/);
});

test('H1: 10 wrong passwords lock the account for that address, even with the right password after', async () => {
  const ip = newIp();
  // fix86: from the 4th try the picture code is needed as well; without it nothing is even checked.
  for (let i = 0; i < 10; i++) {
    if (i === 3) {
      const noCaptcha = await call('POST', '/api/auth/login', { email: 'lock@test.local', password: 'Test-password-123' }, { ip });
      assert.equal(noCaptcha.status, 400); assert.equal(noCaptcha.json.error, 'captcha_required');
      const badCaptcha = await call('POST', '/api/auth/login', { email: 'lock@test.local', password: 'Test-password-123', captchaId: (await solvedCaptcha(srv.base, ctx.file)).captchaId, captchaAnswer: '00000x' }, { ip });
      assert.equal(badCaptcha.json.error, 'captcha_wrong');
    }
    const extra = i >= 3 ? await solvedCaptcha(srv.base, ctx.file) : {};
    const w = await call('POST', '/api/auth/login', { email: 'lock@test.local', password: 'wrong-pass-' + i, ...extra }, { ip });
    assert.equal(w.status, 401); assert.equal(w.json.captchaRequired, i + 1 >= 3);
  }
  const r = await call('POST', '/api/auth/login', { email: 'lock@test.local', password: 'Test-password-123', ...(await solvedCaptcha(srv.base, ctx.file)) }, { ip });
  assert.equal(r.status, 429);
  assert.equal(r.json.error, 'too_many_attempts');
});

test('H1: 30 wrong passwords from many addresses lock the account everywhere', async () => {
  const email = 'twofa@test.local';
  for (let i = 0; i < 30; i++) await call('POST', '/api/auth/login', { email, password: 'wrong-pass-' + i });
  const r = await call('POST', '/api/auth/login', { email, password: 'Test-password-123' });
  assert.equal(r.status, 429);
  ctx.db.prepare('DELETE FROM orbit_login_attempts').run();
  const ok = await call('POST', '/api/auth/login', { email, password: 'Test-password-123' });
  assert.equal(ok.status, 200, 'unlocked after the block ends');
});

test('H2: a code alone cannot activate an account someone else registered with your email', async () => {
  const noPass = await call('POST', '/api/auth/verify-email', { email: 'victim@test.local', code: '111111' });
  assert.equal(noPass.status, 400); assert.equal(noPass.json.error, 'password_required');
  const wrongPass = await call('POST', '/api/auth/verify-email', { email: 'victim@test.local', code: '111111', password: 'victim-pass-1' });
  assert.equal(wrongPass.status, 400); assert.equal(user('victim@test.local').email_verified, 0);
  // The mailbox owner registers again: the attacker's password is replaced.
  const again = await call('POST', '/api/auth/register', { email: 'victim@test.local', password: 'victim-pass-1', firstName: 'Real', lastName: 'Owner', ...(await solvedCaptcha(srv.base, ctx.file)) });
  assert.ok([201, 502].includes(again.status), 're-register answered ' + again.status);
  const u = user('victim@test.local');
  assert.ok(bcrypt.compareSync('victim-pass-1', u.password_hash), 'password replaced');
  assert.ok(!bcrypt.compareSync('attacker-pass-1', u.password_hash), 'attacker password gone');
  ctx.db.prepare('UPDATE users SET email_verification_code_hash = ?, email_verification_expires_at = ? WHERE id = ?').run(sha('222222'), new Date(Date.now() + 600000).toISOString(), u.id);
  const ok = await call('POST', '/api/auth/verify-email', { email: 'victim@test.local', code: '222222', password: 'victim-pass-1' });
  assert.equal(ok.status, 200);
  const attacker = await call('POST', '/api/auth/login', { email: 'victim@test.local', password: 'attacker-pass-1' });
  assert.equal(attacker.status, 401);
});

test('H13: a password-reset link works only once, even with two requests at the same moment', async () => {
  const u = user('reset@test.local');
  ctx.db.prepare('UPDATE users SET password_reset_token_hash = ?, password_reset_expires_at = ? WHERE id = ?').run(sha('tok-abc'), new Date(Date.now() + 600000).toISOString(), u.id);
  const rs = await Promise.all([1, 2, 3, 4].map((n) => call('POST', '/api/auth/password-reset/confirm', { uid: u.id, token: 'tok-abc', newPassword: 'New-password-' + n })));
  assert.equal(rs.filter((r) => r.status === 200).length, 1, rs.map((r) => r.status).join(','));
});

test('H13: parallel guesses cannot go past 5 attempts on a reset code', async () => {
  const u = user('otp@test.local');
  ctx.db.prepare('INSERT INTO password_reset_otps(user_id,code_hash,channel,expires_at,attempts,sent_at) VALUES(?,?,?,?,0,?)')
    .run(u.id, sha('654321'), 'email', new Date(Date.now() + 600000).toISOString(), new Date().toISOString());
  const guesses = Array.from({ length: 12 }, (_, i) => String(100000 + i));
  await Promise.all(guesses.map((code) => call('POST', '/api/auth/password-reset/otp/verify', { email: 'otp@test.local', code })));
  const after = await call('POST', '/api/auth/password-reset/otp/verify', { email: 'otp@test.local', code: '654321' });
  assert.notEqual(after.status, 200, 'the real code no longer works after the attempts ran out');
});

test('H13: starting or confirming 2FA needs the current password', async () => {
  const login = await call('POST', '/api/auth/login', { email: 'client@test.local', password: 'Test-password-123' });
  assert.equal(login.status, 200);
  const noPass = await call('POST', '/api/auth/2fa/setup', {}, { cookie: login.cookie });
  assert.equal(noPass.status, 401);
  const setup = await call('POST', '/api/auth/2fa/setup', { currentPassword: 'Test-password-123' }, { cookie: login.cookie });
  assert.equal(setup.status, 200); assert.ok(setup.json.secret);
  const code = speakeasy.totp({ secret: setup.json.secret, encoding: 'base32' });
  const noPassEnable = await call('POST', '/api/auth/2fa/enable', { code }, { cookie: login.cookie });
  assert.equal(noPassEnable.status, 401);
  assert.equal(user('client@test.local').totp_enabled, 0);
});

test('H1: a new admin can turn on 2FA from the login page, then signs in with the code', async () => {
  const blocked = await call('POST', '/api/auth/login', { email: 'newadmin@test.local', password: 'Test-password-123' });
  assert.equal(blocked.json.error, 'admin_2fa_required');
  const wrong = await call('POST', '/api/auth/admin-2fa/enroll/start', { email: 'newadmin@test.local', password: 'nope-nope-1' });
  assert.equal(wrong.status, 401);
  const notAdmin = await call('POST', '/api/auth/admin-2fa/enroll/start', { email: 'lock@test.local', password: 'Test-password-123' });
  assert.notEqual(notAdmin.status, 200);
  const start = await call('POST', '/api/auth/admin-2fa/enroll/start', { email: 'newadmin@test.local', password: 'Test-password-123' });
  assert.equal(start.status, 200); assert.ok(start.json.qrCodeDataUrl);
  assert.equal(start.cookie, '', 'no session is created');
  const code = speakeasy.totp({ secret: start.json.secret, encoding: 'base32' });
  const finish = await call('POST', '/api/auth/admin-2fa/enroll/finish', { email: 'newadmin@test.local', password: 'Test-password-123', code });
  assert.equal(finish.status, 200, JSON.stringify(finish.json));
  const login = await call('POST', '/api/auth/login', { email: 'newadmin@test.local', password: 'Test-password-123' });
  assert.equal(login.json.requiresTotp, true);
});

test('H13: a conversation can only be opened with an active, not suspended expert', async () => {
  const c = (await call('POST', '/api/auth/login', { email: 'client@test.local', password: 'Test-password-123' })).cookie;
  assert.ok(c, 'client signed in');
  const id = (e) => user(e).id;
  const plain = await call('POST', '/api/expert-conversations/conversations', { expertUserId: id('otp@test.local'), message: 'hi' }, { cookie: c });
  assert.equal(plain.status, 404, 'an ordinary user is not an expert');
  const susp = await call('POST', '/api/expert-conversations/conversations', { expertUserId: id('suspended-expert@test.local'), message: 'hi' }, { cookie: c });
  assert.equal(susp.status, 404, 'suspended expert');
  const ok = await call('POST', '/api/expert-conversations/conversations', { expertUserId: id('active-expert@test.local'), message: 'hi' }, { cookie: c });
  assert.ok(ok.status < 300, 'active expert answered ' + ok.status + ' ' + JSON.stringify(ok.json));
});

test('H13: a PNG with data hidden after its end is rejected', () => {
  const { validPngBoundary } = require('../src/middleware/pngIntegrity');
  const zlib = require('node:zlib');
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); return Buffer.concat([len, Buffer.from(type), data, Buffer.alloc(4)]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(1, 0); ihdr.writeUInt32BE(1, 4); ihdr[8] = 8; ihdr[9] = 0;
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.from([0, 0]))), chunk('IEND', Buffer.alloc(0))]);
  assert.equal(validPngBoundary(png), true);
  assert.equal(validPngBoundary(Buffer.concat([png, Buffer.from('<?php system($_GET[1]); ?>')])), false);
});

test('H13: payment-proof dedupe uses the app database, claims atomically and releases a failed upload', async () => {
  const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
  process.env.DB_PATH = ctx.file;
  const { orbitProofDedupe } = require('../src/middleware/upload');
  const run = (file, status) => new Promise((resolve) => {
    const listeners = {};
    const res = { statusCode: 200, on: (ev, fn) => { listeners[ev] = fn; }, status(c) { this.statusCode = c; return this; }, json(b) { resolve({ status: this.statusCode, body: b }); } };
    const req = { file: { path: file }, user: { id: 1 }, originalUrl: '/api/payments/test' };
    orbitProofDedupe(req, res, () => { res.statusCode = status; if (listeners.finish) listeners.finish(); resolve({ status, passed: true }); });
  });
  const mk = () => { const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'proof-')), 'p.png'); fs.writeFileSync(f, 'same-proof-bytes'); return f; };
  const failed = await run(mk(), 400);
  assert.equal(failed.passed, true);
  const retry = await run(mk(), 201);
  assert.equal(retry.passed, true, 'a rejected upload does not burn the proof');
  const dup = await run(mk(), 201);
  assert.equal(dup.status, 409, 'the same proof cannot be used twice');
});
