// fix74: the third review (Dr. Ibraheem, e3e5a70), part 1. Every test runs with the production
// setting ORBIT_MANUAL_PAYMENTS=0 (helpers.js). Repeats are sent as 5 requests at the same time,
// like the review did.
const test = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const { freshDb, insert, addUser, startServer, api } = require('./helpers');

let srv, ctx;
const U = {}; // email -> { id, cookie }
const PW = 'Test-password-123';
const ro = () => new Database(ctx.file, { readonly: true });
const rw = () => new Database(ctx.file);
const bal = (uid) => { const d = ro(); const v = (d.prepare('SELECT balance_cents FROM p2p_balances WHERE user_id = ?').get(uid) || {}).balance_cents; d.close(); return v; };
const one = (sql, ...a) => { const d = ro(); const v = d.prepare(sql).get(...a); d.close(); return v; };

async function post(p, body, cookie, headers = {}) {
  const r = await fetch(srv.base + p, { method: 'POST', headers: { Origin: 'https://orbitiraq.com', 'Content-Type': 'application/json', Cookie: cookie, ...headers }, body: JSON.stringify(body || {}) });
  let json = null; try { json = await r.json(); } catch (e) {}
  return { status: r.status, json };
}
const five = (fn) => Promise.all([0, 1, 2, 3, 4].map(fn));
const statuses = (rs) => rs.map((r) => r.status).sort();

async function login(email) { const r = await api(srv.base, 'POST', '/api/auth/login', { email, password: PW }); assert.equal(r.status, 200, email); U[email].cookie = r.cookie; }
async function boot() { srv = await startServer(ctx.file); for (const e of Object.keys(U)) await login(e); }

test.before(async () => {
  ctx = freshDb();
  const d = ctx.db;
  const mk = (email, cents) => { const id = addUser(d, { email }); U[email] = { id }; if (cents != null) d.prepare('INSERT INTO p2p_balances (user_id, balance_cents) VALUES (?, ?)').run(id, cents); return id; };
  mk('pub@t.local', 20000); mk('buyer@t.local', 5000); mk('plan@t.local', 30000); mk('acc@t.local', 5000);
  mk('diamond@t.local', 150000); mk('referrer@t.local', null); mk('idem@t.local', 20000);
  insert(d, 'courses', { slug: 'tr-course', status: 'active', price_cents: 1000 });
  insert(d, 'courses', { slug: 'tr-course-2', status: 'active', price_cents: 1000 });
  const cols = d.prepare('PRAGMA table_info(membership_tiers)').all().map((c) => c.name);
  const tier = (code, m, a, trip) => {
    const v = { code, name_ar: code, name_en: code, monthly_price_cents: m, annual_price_cents: a };
    if (cols.includes('trip_tier')) v.trip_tier = trip; if (cols.includes('sort_order')) v.sort_order = 1;
    insert(d, 'membership_tiers', v);
  };
  tier('bronze', 1000, 10000, 'bronze'); tier('gold', 5000, 50000, 'gold'); tier('diamond', 10000, 100000, 'diamond');
  insert(d, 'orbit_publish_journals', { title: 'Real Journal' });
  d.prepare("INSERT INTO referrals (referrer_id, referred_id, expires_at) VALUES (?, ?, datetime('now','+30 days'))").run(U['referrer@t.local'].id, U['plan@t.local'].id);
  // A switch the test can turn on to make the case insert fail AFTER the balance is taken.
  d.exec("CREATE TABLE test_fail_switch (on_ INTEGER); CREATE TRIGGER test_fail_case BEFORE INSERT ON orbit_publish_events WHEN (SELECT COUNT(*) FROM test_fail_switch) > 0 BEGIN SELECT RAISE(ABORT, 'forced failure for the test'); END;");
  d.close();
  await boot();
});
test.after(async () => { if (srv) await srv.stop(); });

const caseBody = (extra) => ({ paymentMethod: 'orbit_balance', researcherName: 'R', email: 'pub@t.local', manuscriptTitle: 'T', ...extra });

test('1a: publication support with an unknown target journal is refused BEFORE any money moves', async () => {
  const before = bal(U['pub@t.local'].id);
  const r = await post('/api/publish/publication/request', caseBody({ targetJournalId: 999999 }), U['pub@t.local'].cookie);
  assert.equal(r.status, 400, JSON.stringify(r.json)); assert.equal(r.json.error, 'journal_not_found');
  assert.equal(bal(U['pub@t.local'].id), before, 'balance untouched');
  assert.equal(one('SELECT COUNT(*) n FROM orbit_publish_cases').n, 0);
});

test('1b: a failure after the balance is taken rolls everything back, and later writes survive a restart', async () => {
  const pub = U['pub@t.local'], buyer = U['buyer@t.local'];
  const before = bal(pub.id);
  let w = rw(); w.prepare('INSERT INTO test_fail_switch VALUES (1)').run(); w.close();
  const r = await post('/api/publish/publication/request', caseBody(), pub.cookie);
  assert.equal(r.status, 500, JSON.stringify(r.json));
  assert.equal(bal(pub.id), before, 'the money came back in the same rollback');
  assert.equal(one('SELECT COUNT(*) n FROM orbit_publish_cases').n, 0);
  assert.equal(one("SELECT COUNT(*) n FROM p2p_ledger WHERE note LIKE 'publish-case:%'").n, 0);
  w = rw(); w.prepare('DELETE FROM test_fail_switch').run(); w.close();
  // The connection is not left inside an open transaction: another user buys a course...
  const c = await post('/api/content/p2p/pay-course', { slug: 'tr-course' }, buyer.cookie);
  assert.equal(c.status, 200, JSON.stringify(c.json));
  // ...and publication requests work again.
  const ok = await post('/api/publish/publication/request', caseBody({ targetJournalId: 1 }), pub.cookie);
  assert.equal(ok.status, 201, JSON.stringify(ok.json));
  // After a restart, both writes are still there (before the fix they were lost).
  await srv.stop(); await boot();
  assert.equal(one("SELECT s.status FROM subscriptions s JOIN courses c ON c.id = s.course_id WHERE c.slug = 'tr-course' AND s.user_id = ?", buyer.id).status, 'active');
  assert.equal(bal(buyer.id), 4000);
  assert.equal(one('SELECT COUNT(*) n FROM orbit_publish_cases WHERE user_id = ?', pub.id).n, 1);
  assert.equal(bal(pub.id), before - 4900);
  const again = await post('/api/publish/publication/request', caseBody(), pub.cookie);
  assert.notEqual(again.status, 500, 'no 500 after the restart either');
});

test('2a: five clicks at once on a plan: one accepted, four refused (409), money taken once', async () => {
  const u = U['plan@t.local'];
  const rs = await five(() => post('/api/content/p2p/pay-membership', { tierCode: 'gold', billingCycle: 'monthly' }, u.cookie));
  assert.deepEqual(statuses(rs), [200, 409, 409, 409, 409], JSON.stringify(rs.map((r) => r.json)));
  assert.equal(bal(u.id), 30000 - 5000);
  assert.equal(one('SELECT COUNT(*) n FROM user_memberships WHERE user_id = ?', u.id).n, 1);
  assert.equal(one("SELECT COUNT(*) n FROM user_memberships WHERE user_id = ? AND status = 'active'", u.id).n, 1);
});

test('2b: five clicks at once on Journal Explorer, from either route: one accepted, money taken once', async () => {
  const u = U['acc@t.local'];
  const rs = await five((i) => i % 2
    ? post('/api/content/p2p/pay-publish-access', {}, u.cookie)
    : post('/api/publish/access/request', { paymentMethod: 'orbit_balance' }, u.cookie));
  const okCount = rs.filter((r) => r.status === 200 || r.status === 201).length;
  assert.equal(okCount, 1, JSON.stringify(rs.map((r) => [r.status, r.json && r.json.error])));
  assert.ok(rs.every((r) => r.status === 200 || r.status === 201 || r.status === 409));
  assert.equal(bal(u.id), 5000 - 500);
  assert.equal(one("SELECT COUNT(*) n FROM p2p_ledger WHERE kind = 'spend' AND user_id = ?", u.id).n, 1);
});

test('2c: five clicks at once on publication support: one case, one payment', async () => {
  const u = U['idem@t.local'];
  const rs = await five(() => post('/api/publish/publication/request', caseBody({ email: 'idem@t.local' }), u.cookie));
  assert.deepEqual(statuses(rs), [201, 409, 409, 409, 409], JSON.stringify(rs.map((r) => r.json)));
  assert.equal(one('SELECT COUNT(*) n FROM orbit_publish_cases WHERE user_id = ?', u.id).n, 1);
  assert.equal(bal(u.id), 20000 - 4900);
  assert.ok(rs.filter((r) => r.status === 409).every((r) => r.json.error === 'duplicate_request'));
});

test('2d: five clicks at once on a course: one accepted (unchanged behaviour)', async () => {
  const u = U['buyer@t.local'];
  const rs = await five(() => post('/api/content/p2p/pay-course', { slug: 'tr-course-2' }, u.cookie));
  assert.deepEqual(statuses(rs), [200, 409, 409, 409, 409]);
  assert.equal(bal(u.id), 3000);
});

test('2e: the same Idempotency-Key is refused even after the duplicate window; a malformed key is refused', async () => {
  const u = U['idem@t.local'];
  let w = rw(); w.prepare("UPDATE p2p_ledger SET created_at = datetime('now','-1 hour') WHERE user_id = ?").run(u.id); w.close();
  const h = { 'Idempotency-Key': 'key-for-test-0001' };
  const a = await post('/api/publish/publication/request', caseBody({ email: 'idem@t.local' }), u.cookie, h);
  assert.equal(a.status, 201, JSON.stringify(a.json));
  w = rw(); w.prepare("UPDATE p2p_ledger SET created_at = datetime('now','-1 hour') WHERE user_id = ?").run(u.id); w.close();
  const b = await post('/api/publish/publication/request', caseBody({ email: 'idem@t.local' }), u.cookie, h);
  assert.equal(b.status, 409); assert.equal(b.json.error, 'duplicate_request');
  const bad = await post('/api/publish/publication/request', caseBody({ email: 'idem@t.local' }), u.cookie, { 'Idempotency-Key': 'x' });
  assert.equal(bad.status, 400);
  assert.equal(one('SELECT COUNT(*) n FROM orbit_publish_cases WHERE user_id = ?', u.id).n, 2);
});

test('3: an active plan is not replaced: a second purchase is refused and the paid days stay', async () => {
  const u = U['plan@t.local'];
  const m0 = one("SELECT * FROM user_memberships WHERE user_id = ? AND status = 'active'", u.id);
  let w = rw(); w.prepare("UPDATE p2p_ledger SET created_at = datetime('now','-1 hour') WHERE user_id = ?").run(u.id); w.close();
  const r = await post('/api/content/p2p/pay-membership', { tierCode: 'bronze', billingCycle: 'annual' }, u.cookie);
  assert.equal(r.status, 409); assert.equal(r.json.error, 'active_membership'); assert.ok(r.json.expiresAt);
  const m1 = one('SELECT * FROM user_memberships WHERE id = ?', m0.id);
  assert.equal(m1.status, 'active'); assert.equal(m1.expires_at, m0.expires_at);
  assert.equal(bal(u.id), 25000, 'nothing taken');
  // When the plan has ended, buying again works.
  w = rw(); w.prepare("UPDATE user_memberships SET expires_at = datetime('now','-1 minute') WHERE id = ?").run(m0.id); w.close();
  const r2 = await post('/api/content/p2p/pay-membership', { tierCode: 'bronze', billingCycle: 'monthly' }, u.cookie);
  assert.equal(r2.status, 200, JSON.stringify(r2.json));
});

test('4: the referral commission on a plan paid from balance is held for an admin, not paid at once', () => {
  const u = U['plan@t.local'];
  const held = ro().prepare("SELECT * FROM p2p_held_commissions WHERE source_type = 'membership' AND buyer_user_id = ? ORDER BY id").all(u.id);
  assert.equal(held.length, 1, 'fix116: only the first payment earns the referrer'); assert.ok(held.every((h) => h.status === 'pending'));
  assert.equal(held[0].amount_paid_cents, 5000);
  assert.equal(one("SELECT COUNT(*) n FROM referral_commissions WHERE source_type = 'membership'").n, 0, 'nothing paid out');
});

test('5: the annual Diamond plan ($1000) can be bought; courses keep the $500 daily cap', async () => {
  const u = U['diamond@t.local'];
  const r = await post('/api/content/p2p/pay-membership', { tierCode: 'diamond', billingCycle: 'annual' }, u.cookie);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(bal(u.id), 50000);
  const c = await post('/api/content/p2p/pay-course', { slug: 'tr-course' }, u.cookie);
  assert.equal(c.status, 429, 'the course cap still applies');
});

test('minor: reconciliation compares amounts and lists a changed amount', () => {
  const w = rw();
  const total = w.prepare('SELECT COALESCE(SUM(balance_cents),0) s FROM p2p_balances').get().s
    - w.prepare("SELECT COALESCE(SUM(amount_cents),0) s FROM p2p_ledger WHERE kind = 'spend'").get().s;
  const agentUser = insert(w, 'users', { email: 'ag@t.local', password_hash: 'x', first_name: 'a', last_name: 'b', email_verified: 1 });
  const agentId = insert(w, 'p2p_agents', { user_id: agentUser, status: 'active', balance_cents: 0, locked_cents: 0 });
  w.prepare("INSERT INTO p2p_ledger (kind, agent_id, amount_cents, note, created_by) VALUES ('topup', ?, ?, 'test', 1)").run(agentId, total);
  w.prepare("UPDATE p2p_ledger SET created_at = datetime('now') WHERE kind = 'spend'").run();
  w.close();
  process.env.DB_PATH = ctx.file;
  const { reconcile } = require('../src/utils/p2pReconcile');
  const today = new Date().toISOString().slice(0, 10);
  const ok = reconcile(today);
  assert.equal(ok.totals.difference_cents, 0, JSON.stringify(ok.totals));
  assert.deepEqual([ok.unmatched_spends.length, ok.amount_mismatches.length], [0, 0], JSON.stringify(ok));
  assert.equal(ok.matched_amount_cents, ok.spent_today_cents); assert.equal(ok.balanced, true);
  const w2 = rw(); w2.prepare("UPDATE orbit_publish_cases SET support_price_usd_cents = 100 WHERE id = (SELECT MIN(id) FROM orbit_publish_cases)").run(); w2.close();
  const bad = reconcile(today);
  assert.equal(bad.balanced, false); assert.equal(bad.amount_mismatches.length, 1);
});
