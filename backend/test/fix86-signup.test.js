// fix86: the sign-up review (2026-12-22). Every field has limits and a clear message, the password
// has rules and a confirmation, a picture code (CAPTCHA) is needed to sign up and after 3 wrong
// logins, a wrong verification code says so with the tries left, an existing e-mail answers at once.
const test = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const { freshDb, addUser, startServer, api, solvedCaptcha } = require('./helpers');
const rules = require('../src/utils/signupRules');
const captchaLib = () => require('../src/utils/captcha');

let srv, ctx, ipN = 1;
const post = (p, body) => fetch(srv.base + p, { method: 'POST', headers: { Origin: 'https://orbitiraq.com', 'Content-Type': 'application/json', 'X-Forwarded-For': '10.9.0.' + (ipN++) }, body: JSON.stringify(body) })
  .then(async (r) => ({ status: r.status, json: await r.json().catch(() => null) }));
const good = { firstName: 'سارة', lastName: 'Ahmed', email: 'sara.new@test.local', password: 'Orbit2026x', passwordConfirm: 'Orbit2026x' };
const reg = async (over) => post('/api/auth/register', { ...good, ...(await solvedCaptcha(srv.base, ctx.file)), ...over });

test.before(async () => {
  ctx = freshDb();
  addUser(ctx.db, { email: 'taken@test.local' });
  ctx.db.close();
  srv = await startServer(ctx.file);
});
test.after(async () => { if (srv) await srv.stop(); });

test('password rules: English letters + a digit, 8-64, no spaces, no Arabic', () => {
  assert.equal(rules.passwordProblem('Orbit2026x'), null);
  assert.match(rules.passwordProblem('كلمةسر123abc'), /الإنجليزية/);
  assert.match(rules.passwordProblem('Orbit 2026x'), /مسافات/);
  assert.match(rules.passwordProblem('abcdefgh'), /رقم/);
  assert.match(rules.passwordProblem('12345678'), /حرف/);
  assert.match(rules.passwordProblem('Ab1'), /8/);
  assert.match(rules.passwordProblem('A1' + 'x'.repeat(70)), /64/);
});

test('names, e-mail, phone and referral code have limits', () => {
  assert.equal(rules.nameProblem('عبد الله', 'الاسم'), null);
  assert.equal(rules.nameProblem("O'Neil-Smith", 'الاسم'), null);
  assert.match(rules.nameProblem('Ali123', 'الاسم'), /بالأحرف/);
  assert.match(rules.nameProblem('a'.repeat(41), 'الاسم'), /40/);
  assert.match(rules.nameProblem('a', 'الاسم'), /قصير/);
  assert.equal(rules.emailProblem('Name.Last@Gmail.com'), null);
  assert.ok(rules.emailProblem('سارة@gmail.com'));
  assert.ok(rules.emailProblem('name@gmail'));
  assert.ok(rules.emailProblem('na me@gmail.com'));
  assert.ok(rules.emailProblem('a..b@gmail.com'));
  assert.deepEqual(rules.normalizePhone('0770 123 4567'), { phone: '+9647701234567' });
  assert.deepEqual(rules.normalizePhone('+964 770 123 4567'), { phone: '+9647701234567' });
  assert.deepEqual(rules.normalizePhone(''), { phone: null });
  assert.ok(rules.normalizePhone('12345').error);
  assert.ok(rules.referralProblem('ab'));
  assert.equal(rules.referralProblem('a1b2c3d4'), null);
});

test('the picture code is a drawing (no digits as text) and works once', () => {
  process.env.DB_PATH = ctx.file;
  delete require.cache[require.resolve('../src/db/connection')]; delete require.cache[require.resolve('../src/utils/captcha')];
  const c = captchaLib();
  const svg = c.draw('12345');
  assert.ok(svg.startsWith('<svg')); assert.ok(!/<text/i.test(svg), 'no text element a robot can read');
});

test('sign-up needs a correct picture code, used once', async () => {
  const none = await post('/api/auth/register', good);
  assert.equal(none.status, 400); assert.equal(none.json.error, 'captcha_wrong'); assert.equal(none.json.captchaRequired, true);
  const c = await solvedCaptcha(srv.base, ctx.file);
  const wrong = await post('/api/auth/register', { ...good, captchaId: c.captchaId, captchaAnswer: '99999x' });
  assert.equal(wrong.json.error, 'captcha_wrong');
  const reused = await post('/api/auth/register', { ...good, ...c });
  assert.equal(reused.json.error, 'captcha_wrong', 'a code is gone after one try');
});

test('each bad field gets its own clear message (and no account is made)', async () => {
  const cases = [
    [{ password: 'كلمةسر123abc', passwordConfirm: 'كلمةسر123abc' }, 'weak_password', 'password'],
    [{ password: 'Orbit 2026x', passwordConfirm: 'Orbit 2026x' }, 'weak_password', 'password'],
    [{ passwordConfirm: 'Orbit2026y' }, 'password_mismatch', 'passwordConfirm'],
    [{ firstName: 'Ali7' }, 'invalid_name', 'firstName'],
    [{ lastName: 'x'.repeat(60) }, 'invalid_name', 'lastName'],
    [{ email: 'سارة@gmail.com' }, 'invalid_email', 'email'],
    [{ phone: '123' }, 'invalid_phone', 'phone'],
    [{ referralCode: '#$' }, 'invalid_referral', 'referralCode'],
    [{ referralCode: 'NOBODY12' }, 'referral_not_found', 'referralCode'],
  ];
  for (const [over, error, field] of cases) {
    const r = await reg(over);
    assert.equal(r.status, 400, JSON.stringify(over) + ' ' + JSON.stringify(r.json));
    assert.equal(r.json.error, error, JSON.stringify(over)); assert.equal(r.json.field, field);
  }
  const d = new Database(ctx.file, { readonly: true });
  assert.equal(d.prepare('SELECT COUNT(*) n FROM users WHERE email = ?').get(good.email).n, 0); d.close();
});

test('a hidden field that only robots fill stops the sign-up', async () => {
  const r = await reg({ website: 'http://spam.example' });
  assert.equal(r.status, 400); assert.equal(r.json.error, 'invalid_request');
});

test('an e-mail that already has an account answers at once with what to do', async () => {
  const t = Date.now();
  const r = await reg({ email: 'Taken@Test.Local' });
  assert.equal(r.status, 409); assert.equal(r.json.error, 'email_taken'); assert.match(r.json.message, /نسيت كلمة المرور/);
  assert.ok(Date.now() - t < 3000, 'no waiting');
});

test('a good sign-up stores clean values; a wrong code says how many tries are left', async () => {
  const r = await reg({ firstName: '  سارة  ', phone: '0770 123 4567', email: 'Sara.New@Test.Local' });
  assert.ok([201, 502].includes(r.status), JSON.stringify(r.json));
  const d = new Database(ctx.file);
  const u = d.prepare('SELECT * FROM users WHERE email = ?').get('sara.new@test.local');
  assert.equal(u.first_name, 'سارة'); assert.equal(u.phone, '+9647701234567');
  d.prepare("UPDATE users SET email_verification_code_hash = 'x', email_verification_expires_at = ? WHERE id = ?").run(new Date(Date.now() + 600000).toISOString(), u.id);
  d.close();
  const ip = '10.8.8.8';
  const v = await fetch(srv.base + '/api/auth/verify-email', { method: 'POST', headers: { Origin: 'https://orbitiraq.com', 'Content-Type': 'application/json', 'X-Forwarded-For': ip }, body: JSON.stringify({ email: 'sara.new@test.local', code: '123456', password: 'Orbit2026x' }) }).then((x) => x.json());
  assert.equal(v.error, 'invalid_code'); assert.equal(v.attemptsLeft, 9); assert.match(v.message, /غير صحيح/); assert.match(v.message, /9/);
});

test('a new password (reset or change) follows the same rules', async () => {
  const c = await api(srv.base, 'POST', '/api/auth/login', { email: 'taken@test.local', password: 'Test-password-123' });
  assert.equal(c.status, 200);
  const r = await api(srv.base, 'POST', '/api/auth/change-password', { currentPassword: 'Test-password-123', newPassword: 'كلمة سر جديدة 1' }, c.cookie);
  assert.equal(r.status, 400); assert.match(r.json.message, /الإنجليزية|مسافات/);
});
