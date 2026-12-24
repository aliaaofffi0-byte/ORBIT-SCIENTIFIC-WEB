// fix118: the new-year offer (10% for new accounts, the higher discount wins, kept as paid and in the
// daily reconciliation), the occasions calendar, and the greeting e-mails (once per person).
const test = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const { freshDb, insert, addUser, startServer, api } = require('./helpers');

let srv, ctx; const U = {}; const PW = 'Test-password-123';
const one = (sql, ...a) => { const d = new Database(ctx.file, { readonly: true }); const v = d.prepare(sql).get(...a); d.close(); return v; };
const bal = (uid) => one('SELECT balance_cents b FROM p2p_balances WHERE user_id = ?', uid).b;
async function call(method, p, body, cookie) {
  const r = await fetch(srv.base + p, { method, headers: { Origin: 'https://orbitiraq.com', 'Content-Type': 'application/json', Cookie: cookie || '', 'Idempotency-Key': 'k-' + Math.random().toString(36).slice(2, 14) }, body: method === 'GET' ? undefined : JSON.stringify(body || {}) });
  let json = null, text = ''; try { text = await r.text(); json = JSON.parse(text); } catch (e) {}
  return { status: r.status, json, text };
}
const OFFER_ENV = { ORBIT_PROMO_IN_TESTS: '1', ORBIT_PROMO_STARTS_AT: '2000-01-01T00:00:00Z', ORBIT_PROMO_ENDS_AT: '2100-01-01T00:00:00Z' };

test.before(async () => {
  ctx = freshDb(); const d = ctx.db;
  const cols = d.prepare('PRAGMA table_info(membership_tiers)').all().map((c) => c.name);
  const tier = (code, m, a, disc, order) => { const v = { code, name_ar: code, name_en: code, monthly_price_cents: m, annual_price_cents: a, discount_percent: disc }; if (cols.includes('sort_order')) v.sort_order = order; return insert(d, 'membership_tiers', v); };
  tier('bronze', 3000, 30000, 5, 1); tier('gold', 5000, 50000, 20, 2);
  insert(d, 'courses', { slug: 'o1', status: 'active', price_cents: 10000 });
  insert(d, 'courses', { slug: 'o2', status: 'active', price_cents: 10000 });
  for (const e of ['new@t.local', 'old@t.local']) { const id = addUser(d, { email: e }); U[e] = { id }; d.prepare('INSERT INTO p2p_balances (user_id, balance_cents) VALUES (?, ?)').run(id, 100000); }
  // an account from before the offer: no discount
  d.prepare("UPDATE users SET created_at = '1999-06-01 10:00:00' WHERE id = ?").run(U['old@t.local'].id);
  d.close();
  srv = await startServer(ctx.file, OFFER_ENV);
  for (const e of Object.keys(U)) { const r = await api(srv.base, 'POST', '/api/auth/login', { email: e, password: PW }); assert.equal(r.status, 200); U[e].cookie = r.cookie; }
});
test.after(async () => { if (srv) await srv.stop(); });

test('the offer: 10% for a new account on a course and a plan; an older account pays the list price', async () => {
  const n = U['new@t.local'], o = U['old@t.local'];
  const st = await call('GET', '/api/content/occasions/current', null, n.cookie);
  assert.equal(st.status, 200); assert.equal(st.json.promo.active, true); assert.equal(st.json.promo.eligible, true); assert.equal(st.json.promo.percent, 10);
  assert.equal((await call('GET', '/api/content/occasions/current', null, o.cookie)).json.promo.eligible, false);
  assert.equal((await call('GET', '/api/content/occasions/current', null, '')).json.promo.eligible, null, 'a visitor');
  let b = bal(n.id); assert.equal((await call('POST', '/api/content/p2p/pay-course', { slug: 'o1' }, n.cookie)).status, 200); assert.equal(b - bal(n.id), 9000);
  b = bal(o.id); assert.equal((await call('POST', '/api/content/p2p/pay-course', { slug: 'o1' }, o.cookie)).status, 200); assert.equal(b - bal(o.id), 10000);
  b = bal(n.id); const m = await call('POST', '/api/content/p2p/pay-membership', { tierCode: 'bronze', billingCycle: 'monthly' }, n.cookie);
  assert.equal(m.status, 200, JSON.stringify(m.json)); assert.equal(b - bal(n.id), 2700);
  assert.equal(one("SELECT price_paid_cents p FROM user_memberships WHERE user_id = ? AND status = 'active'", n.id).p, 2700, 'kept as paid');
});

test('with a 5% plan the offer (10%) wins, never 15%; with a 20% plan the plan wins', async () => {
  const n = U['new@t.local'];
  let b = bal(n.id); assert.equal((await call('POST', '/api/content/p2p/pay-course', { slug: 'o2' }, n.cookie)).status, 200); assert.equal(b - bal(n.id), 9000);
  const o = U['old@t.local'];
  assert.equal((await call('POST', '/api/content/p2p/pay-membership', { tierCode: 'gold', billingCycle: 'monthly' }, o.cookie)).status, 200);
  b = bal(o.id); assert.equal((await call('POST', '/api/content/p2p/pay-course', { slug: 'o2' }, o.cookie)).status, 200); assert.equal(b - bal(o.id), 8000);
});

test('the daily reconciliation matches the discounted plan', () => {
  process.env.DB_PATH = ctx.file;
  for (const k of Object.keys(require.cache)) if (k.includes('/src/')) delete require.cache[k];
  const r = require('../src/utils/p2pReconcile').reconcile(new Date().toISOString().slice(0, 10));
  assert.deepEqual(r.amount_mismatches, []); assert.deepEqual(r.unmatched_spends, []); assert.ok(r.matched_amount_cents > 0);
});

test('the calendar: Christmas, New Year, both Eids at their dates, the right one shown', () => {
  const oc = require('../src/utils/occasions');
  assert.equal(oc.current(Date.parse('2026-12-24T12:00:00Z')).key, 'christmas');
  assert.equal(oc.current(Date.parse('2027-01-01T08:00:00Z')).key, 'new-year');
  const y27 = oc.occasionsOfYear(2027).map((o) => o.key + ' ' + new Date(o.day).toISOString().slice(0, 10));
  assert.ok(y27.includes('eid-fitr 2027-03-09'), y27.join(',')); assert.ok(y27.includes('eid-adha 2027-05-16'), y27.join(','));
  assert.equal(oc.current(Date.parse('2027-03-09T10:00:00Z')).key, 'eid-fitr');
  assert.equal(oc.current(Date.parse('2027-07-20T10:00:00Z')), null);
  assert.equal(oc.mailDue(Date.parse('2026-12-25T05:00:00Z')), null, 'before 09:00 Baghdad');
  assert.equal(oc.mailDue(Date.parse('2026-12-25T07:00:00Z')).campaign, 'christmas-2026');
  assert.equal(oc.mailDue(Date.parse('2027-01-05T07:00:00Z')), null, 'a day with no e-mail');
});

test('greeting e-mails: each person once, the welcome offer only to new accounts, opt-out respected', async () => {
  process.env.NODE_ENV = 'test'; Object.assign(process.env, OFFER_ENV);
  const w = new Database(ctx.file); w.prepare('UPDATE users SET email_verified = 1').run(); w.close();
  const mailer = require('../src/utils/occasionMailer');
  assert.equal(mailer.isLiveBackend(), false, 'never live in tests');
  const sent = []; const fake = async (m) => { sent.push(m); return { messageId: 'x', accepted: [m.to] }; };
  const now = Date.parse('2026-12-25T07:00:00Z');
  const r1 = await mailer.tick({ now, send: fake, sleep: async () => {} });
  assert.deepEqual(r1.jobs, ['welcome-newyear-2027', 'christmas-2026']);
  const to = (sub) => sent.filter((m) => m.subject.includes(sub)).map((m) => m.to).sort();
  assert.deepEqual(to('10%'), ['new@t.local'], 'the offer: new account only');
  assert.deepEqual(to('ميلاد'), ['new@t.local', 'old@t.local'], 'the greeting: everyone');
  assert.match(sent[0].html, /occasions\/unsubscribe\?u=\d+&amp;t=|occasions\/unsubscribe\?u=\d+&t=/);
  const r2 = await mailer.tick({ now, send: fake, sleep: async () => {} });
  assert.equal(r2.sent, 0, 'nobody twice');
  const uid = U['old@t.local'].id, tok = mailer.optoutToken(uid);
  assert.equal((await call('GET', '/api/content/occasions/unsubscribe?u=' + uid + '&t=bad')).status, 400);
  const ok = await call('GET', '/api/content/occasions/unsubscribe?u=' + uid + '&t=' + tok);
  assert.equal(ok.status, 200); assert.match(ok.text, /تم إيقاف/);
  sent.length = 0;
  await mailer.tick({ now: Date.parse('2027-01-01T07:00:00Z'), send: fake, sleep: async () => {} });
  assert.deepEqual(to('سنة'), ['new@t.local'], 'opted out: no New Year greeting');
});
