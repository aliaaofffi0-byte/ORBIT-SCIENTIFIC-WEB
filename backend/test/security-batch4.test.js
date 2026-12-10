// Printed 2FA recovery codes (no e-mail recovery) and the removed automatic payment code.
// Run: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const speakeasy = require('speakeasy');
const { freshDb, addUser, startServer } = require('./helpers');

let srv, ctx;
async function call(method, p, body, cookie) {
  const headers = { Origin: 'https://orbitiraq.com', 'X-Forwarded-For': '10.4.' + Math.floor(Math.random() * 250) + '.' + Math.floor(Math.random() * 250) };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  const r = await fetch(srv.base + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  let json = null; try { json = await r.json(); } catch (e) {}
  const set = (r.headers.getSetCookie ? r.headers.getSetCookie() : []).map((c) => c.split(';')[0]).join('; ');
  return { status: r.status, json, cookie: set };
}

test.before(async () => {
  ctx = freshDb();
  addUser(ctx.db, { email: 'owner@test.local', role: 'admin' });
  addUser(ctx.db, { email: 'learner2@test.local' });
  ctx.db.close();
  srv = await startServer(ctx.file);
});
test.after(async () => { if (srv) await srv.stop(); });

test('2FA: turning it on gives 10 printed codes; each one signs in once, instead of the app code', async () => {
  const cred = { email: 'owner@test.local', password: 'Test-password-123' };
  const start = await call('POST', '/api/auth/admin-2fa/enroll/start', cred);
  assert.equal(start.status, 200);
  const finish = await call('POST', '/api/auth/admin-2fa/enroll/finish', { ...cred, code: speakeasy.totp({ secret: start.json.secret, encoding: 'base32' }) });
  assert.equal(finish.status, 200);
  const codes = finish.json.recoveryCodes;
  assert.equal(codes.length, 10);
  assert.match(codes[0], /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  const ok = await call('POST', '/api/auth/login', { ...cred, totpCode: codes[0].toLowerCase().replace('-', '') });
  assert.equal(ok.status, 200, 'a printed code works (any case, with or without the dash)');
  const again = await call('POST', '/api/auth/login', { ...cred, totpCode: codes[0] });
  assert.equal(again.status, 401, 'the same code never works twice');
  const st = await call('GET', '/api/auth/2fa/recovery-codes', undefined, ok.cookie);
  assert.equal(st.json.remaining, 9);
  const renewBad = await call('POST', '/api/auth/2fa/recovery-codes', { currentPassword: 'Test-password-123', code: '000000' }, ok.cookie);
  assert.equal(renewBad.status, 401, 'renewing needs the app code');
});

test('2FA: the e-mailed recovery code is gone', async () => {
  const r = await call('POST', '/api/auth/2fa-recovery/request', { email: 'owner@test.local', password: 'Test-password-123' });
  assert.equal(r.status, 404);
});

test('Payments: ZainCash API, card gateway, Apple and recurring charging code is removed', async () => {
  const login = await call('POST', '/api/auth/login', { email: 'learner2@test.local', password: 'Test-password-123' });
  for (const p of ['/api/payments-v2/zaincash/course/1/start', '/api/payments-v2/card/checkout', '/api/payments-v2/apple/verify-course-purchase', '/api/payments-v2/recurring/process-due', '/api/payments-v2/transactions']) {
    const r = await call('POST', p, {}, login.cookie);
    assert.ok([404, 409].includes(r.status), p + ' answered ' + r.status);
  }
  assert.equal((await call('GET', '/api/payments-v2/methods')).status, 404);
  assert.equal((await call('GET', '/api/payments-v2/manual-policy')).status, 200, 'manual policy still answers');
  for (const f of ['zaincashV2', 'cardGatewayV2', 'appleIapVerification', 'recurringBillingV2', 'paymentV2']) {
    assert.throws(() => require.resolve('../src/services/' + f), /Cannot find module/, f + ' still exists');
  }
});
