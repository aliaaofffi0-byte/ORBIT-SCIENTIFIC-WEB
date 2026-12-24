// fix85: instructor 25% share, flat 10% Diamond referral paid into the Orbit balance, and cash-out
// through an agent (side 'buy'). Every money path is checked against the daily reconciliation.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const Database = require('better-sqlite3');
const { freshDb, insert, addUser, startServer, api } = require('./helpers');

let srv, ctx;
const U = {};
const ADMIN_HOST = 'dashboard.orbitiraq.com';
const ro = () => new Database(ctx.file, { readonly: true });
const one = (sql, ...a) => { const d = ro(); const v = d.prepare(sql).get(...a); d.close(); return v; };
const bal = (uid) => Number((one('SELECT balance_cents FROM p2p_balances WHERE user_id = ?', uid) || {}).balance_cents || 0);
const agentBal = (aid) => one('SELECT balance_cents FROM p2p_agents WHERE id = ?', aid).balance_cents;
let instA, instB, agentId, buyAd, sellAd;

function adminReq(method, path, body) {
  const u = new URL(srv.base + path); const data = body ? JSON.stringify(body) : null;
  return new Promise((resolve, reject) => {
    const r = http.request({ hostname: u.hostname, port: u.port, path: u.pathname + u.search, method, headers: { Host: ADMIN_HOST, Origin: 'https://' + ADMIN_HOST, Cookie: U.admin.cookie, ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}) } }, (res) => {
      let t = ''; res.on('data', (c) => { t += c; }); res.on('end', () => { let j = null; try { j = JSON.parse(t); } catch (e) {} resolve({ status: res.statusCode, json: j }); });
    });
    r.on('error', reject); if (data) r.write(data); r.end();
  });
}
const call = (who, method, p, body) => api(srv.base, method, p, body, U[who].cookie);
function reconcile() {
  process.env.DB_PATH = ctx.file;
  delete require.cache[require.resolve('../src/utils/p2pReconcile')];
  delete require.cache[require.resolve('../src/db/connection')];
  return require('../src/utils/p2pReconcile').reconcile(new Date().toISOString().slice(0, 10));
}

test.before(async () => {
  ctx = freshDb();
  const d = ctx.db;
  const mk = (key, email, role) => { U[key] = { id: addUser(d, { email, role }) }; };
  mk('admin', 'f85-admin@t.local', 'admin'); mk('student', 'f85-student@t.local'); mk('teacher', 'f85-teacher@t.local');
  mk('agent', 'f85-agent@t.local'); mk('seller', 'f85-seller@t.local'); mk('referrer', 'f85-referrer@t.local'); mk('late', 'f85-late@t.local');
  instA = insert(d, 'instructors', { name: 'مدرب مربوط' });
  instB = insert(d, 'instructors', { name: 'مدرب بدون حساب' });
  d.prepare("INSERT INTO instructor_user_links (user_id, instructor_id, status) VALUES (?, ?, 'active')").run(U.teacher.id, instA);
  insert(d, 'courses', { slug: 'f85-a', status: 'active', price_cents: 15000, instructor_id: instA });
  insert(d, 'courses', { slug: 'f85-b', status: 'active', price_cents: 10000, instructor_id: instB });
  insert(d, 'courses', { slug: 'f85-own', status: 'active', price_cents: 2000, instructor_id: instA });
  // the money in balances came from an agent top-up, so the reconciliation can balance
  agentId = insert(d, 'p2p_agents', { user_id: U.agent.id, status: 'active', display_name: 'وكيل', balance_cents: 0, locked_cents: 0, methods_json: JSON.stringify([{ type: 'zaincash', account: '07700000000', holder: 'وكيل' }]) });
  const seed = { student: 40000, teacher: 5000, seller: 10000 };
  let total = 0; for (const [k, c] of Object.entries(seed)) { d.prepare('INSERT INTO p2p_balances (user_id, balance_cents) VALUES (?, ?)').run(U[k].id, c); total += c; }
  d.prepare("INSERT INTO p2p_ledger (kind, agent_id, amount_cents, note, created_by) VALUES ('topup', ?, ?, 'seed', ?)").run(agentId, total, U.admin.id);
  buyAd = insert(d, 'p2p_ads', { agent_id: agentId, side: 'buy', price_iqd: 1450, min_cents: 500, max_cents: 20000, active: 1, methods_json: '["zaincash"]' });
  sellAd = insert(d, 'p2p_ads', { agent_id: agentId, side: 'sell', price_iqd: 1550, min_cents: 500, max_cents: 20000, active: 1, methods_json: '["zaincash"]' });
  // the referrer has an active Diamond plan and referred the student
  const cols = d.prepare('PRAGMA table_info(membership_tiers)').all().map((c) => c.name);
  const t = { code: 'diamond', name_ar: 'ماسية', name_en: 'Diamond', monthly_price_cents: 10000, annual_price_cents: 100000 };
  if (cols.includes('trip_tier')) t.trip_tier = 'diamond'; if (cols.includes('referral_enabled')) t.referral_enabled = 1; if (cols.includes('sort_order')) t.sort_order = 1;
  const tier = insert(d, 'membership_tiers', t);
  d.prepare("INSERT INTO user_memberships (user_id, tier_id, status, expires_at) VALUES (?, ?, 'active', datetime('now','+30 days'))").run(U.referrer.id, tier);
  d.prepare("INSERT INTO referrals (referrer_id, referred_id, expires_at) VALUES (?, ?, datetime('now','+30 days'))").run(U.referrer.id, U.student.id);
  // an old wallet balance (the migration has already run on this database, so add it and run the move by hand below)
  d.close();
  srv = await startServer(ctx.file, { ORBIT_ADMIN_HOSTS: ADMIN_HOST, ORBIT_ADMIN_2FA_OPTIONAL: '1', ORBIT_P2P_CASHOUT_DAILY_CAP_CENTS: '15000' });
  for (const k of Object.keys(U)) { const r = await api(srv.base, 'POST', '/api/auth/login', { email: `f85-${k}@t.local`, password: 'Test-password-123' }); assert.equal(r.status, 200, k); U[k].cookie = r.cookie; }
});
test.after(async () => { if (srv) await srv.stop(); });

test('a paid course gives its linked instructor 25% in the Orbit balance, once', async () => {
  const before = bal(U.teacher.id);
  const r = await call('student', 'POST', '/api/content/p2p/pay-course', { slug: 'f85-a' });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(bal(U.teacher.id), before + 3750, '25% of $150');
  const e = one("SELECT * FROM instructor_earnings WHERE instructor_id = ?", instA);
  assert.equal(e.status, 'credited'); assert.equal(e.share_cents, 3750); assert.equal(e.share_percent, 25);
  assert.equal(one("SELECT COUNT(*) n FROM p2p_ledger WHERE kind = 'instructor_share' AND user_id = ?", U.teacher.id).n, 1);
});

test('an instructor buying their own course earns nothing on it', async () => {
  const before = bal(U.teacher.id);
  const r = await call('teacher', 'POST', '/api/content/p2p/pay-course', { slug: 'f85-own' });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(bal(U.teacher.id), before - 2000);
});

test('a share for an instructor with no account waits, then is paid when an account is linked', async () => {
  const r = await call('student', 'POST', '/api/content/p2p/pay-course', { slug: 'f85-b' });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(one('SELECT status FROM instructor_earnings WHERE instructor_id = ?', instB).status, 'unlinked');
  const link = await adminReq('POST', '/api/admin/instructor-account-links', { user_id: U.late.id, instructor_id: instB });
  assert.equal(link.status, 200, JSON.stringify(link.json));
  assert.equal(link.json.pendingPaidCents, 2500);
  assert.equal(bal(U.late.id), 2500);
  assert.equal(one('SELECT status FROM instructor_earnings WHERE instructor_id = ?', instB).status, 'credited');
});

test('the admin keeps the instructor payout account and sees the earnings', async () => {
  const put = await adminReq('PUT', `/api/admin/instructors/${instA}/payout`, { payout_method: 'zaincash', payout_account: '07711112222', payout_holder: 'مدرب' });
  assert.equal(put.status, 200, JSON.stringify(put.json));
  const list = await adminReq('GET', '/api/admin/instructor-payouts');
  assert.equal(list.status, 200);
  const a = list.json.instructors.find((i) => i.id === instA);
  assert.equal(a.payout_account, '07711112222'); assert.equal(a.earnings.credited_cents, 3750); assert.equal(list.json.share_percent, 25);
  assert.equal((await adminReq('PUT', `/api/admin/instructors/${instA}/payout`, { payout_method: 'paypal' })).status, 400);
});

test('the Diamond referral is a flat 10% and lands in the Orbit balance once the admin releases it', async () => {
  const held = one("SELECT * FROM p2p_held_commissions WHERE buyer_user_id = ? ORDER BY id LIMIT 1", U.student.id);
  assert.ok(held, 'held for the admin (paid from balance)');
  // fix116: only the first payment of the referred student earns the referrer (the second course does not)
  assert.equal(one('SELECT COUNT(*) n FROM p2p_held_commissions WHERE buyer_user_id = ?', U.student.id).n, 1, 'one commission: the first payment');
  assert.equal(held.amount_paid_cents, 15000, 'the first course');
  const r = await adminReq('POST', `/api/content/admin/p2p/held-commissions/${held.id}/release`, { note: 'ok' });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(bal(U.referrer.id), 1500, '10% of $150');
  assert.equal(one("SELECT commission_percent FROM referral_commissions WHERE referrer_id = ?", U.referrer.id).commission_percent, 10);
  const w = await call('referrer', 'GET', '/api/wallet/mine');
  assert.equal(w.json.availableCents, 1500); assert.equal(w.json.transactions[0].source_type, 'referral');
  const p = await call('referrer', 'GET', '/api/wallet/referral-program');
  assert.equal(p.json.program.commissionPercent, 10); assert.equal(p.json.program.canUpgrade, false);
});

test('cash-out: balance is held, the agent pays, the user confirms, the agent gets the balance', async () => {
  const s0 = bal(U.seller.id), a0 = agentBal(agentId);
  const bad = await call('seller', 'POST', '/api/content/p2p/orders', { ad_id: buyAd, usd_cents: 5000, method: 'zaincash' });
  assert.equal(bad.status, 400, 'needs the receiving account');
  const r = await call('seller', 'POST', '/api/content/p2p/orders', { ad_id: buyAd, usd_cents: 5000, method: 'zaincash', payout_account: '07800000000', payout_holder: 'بائع الرصيد' });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const id = r.json.id;
  assert.equal(bal(U.seller.id), s0 - 5000, 'held at once');
  const o = await call('agent', 'GET', `/api/content/p2p/orders/${id}`);
  assert.equal(o.json.role, 'agent'); assert.equal(o.json.order.side, 'buy'); assert.equal(o.json.order.payout_account, '07800000000'); assert.equal(o.json.order.iqd_amount, 72500);
  assert.equal((await call('seller', 'POST', `/api/content/p2p/orders/${id}/release`, {})).status, 409, 'nothing to confirm before the agent pays');
  assert.equal((await call('seller', 'POST', `/api/content/p2p/orders/${id}/paid`, {})).status, 403, 'only the agent says he paid');
  assert.equal((await call('seller', 'POST', `/api/content/p2p/orders/${id}/cancel`, {})).status, 403, 'the seller cannot cancel');
  assert.equal((await call('agent', 'POST', `/api/content/p2p/orders/${id}/paid`, {})).status, 200);
  assert.equal((await call('agent', 'POST', `/api/content/p2p/orders/${id}/cancel`, {})).status, 409, 'no cancel after paying');
  assert.equal((await call('agent', 'POST', `/api/content/p2p/orders/${id}/release`, {})).status, 403, 'only the seller confirms');
  assert.equal((await call('seller', 'POST', `/api/content/p2p/orders/${id}/release`, {})).status, 200);
  assert.equal(agentBal(agentId), a0 + 5000);
  assert.equal(bal(U.seller.id), s0 - 5000);
  assert.equal(one('SELECT status FROM p2p_orders WHERE id = ?', id).status, 'released');
  assert.equal(reconcile().totals.difference_cents, 0);
});

test('cash-out: an agent who cancels or never pays gives the balance back; the daily cap holds', async () => {
  const s0 = bal(U.seller.id);
  const r = await call('seller', 'POST', '/api/content/p2p/orders', { ad_id: buyAd, usd_cents: 3000, method: 'zaincash', payout_account: '07800000000', payout_holder: 'بائع الرصيد' });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(bal(U.seller.id), s0 - 3000);
  assert.equal((await call('agent', 'POST', `/api/content/p2p/orders/${r.json.id}/cancel`, {})).status, 200);
  assert.equal(bal(U.seller.id), s0, 'back after the agent cancelled');
  const cap = await call('seller', 'POST', '/api/content/p2p/orders', { ad_id: buyAd, usd_cents: 12000, method: 'zaincash', payout_account: '07800000000', payout_holder: 'بائع الرصيد' });
  assert.equal(cap.status, 429, '$50 today + $120 > $150 cap');
  const r2 = await call('seller', 'POST', '/api/content/p2p/orders', { ad_id: buyAd, usd_cents: 2000, method: 'zaincash', payout_account: '07800000000', payout_holder: 'بائع الرصيد' });
  assert.equal(r2.status, 200);
  const w = new Database(ctx.file); w.prepare("UPDATE p2p_orders SET pay_deadline = datetime('now','-1 minute') WHERE id = ?").run(r2.json.id); w.close();
  await call('seller', 'GET', '/api/content/p2p/me'); // the sweep runs on reads
  assert.equal(one('SELECT status FROM p2p_orders WHERE id = ?', r2.json.id).status, 'expired');
  assert.equal(bal(U.seller.id), s0, 'back after the time ran out');
  assert.equal(reconcile().totals.difference_cents, 0);
});

test('cash-out appeal: the admin can give the balance back to the user or to the agent', async () => {
  const s0 = bal(U.seller.id), a0 = agentBal(agentId);
  const mk = async () => { const r = await call('seller', 'POST', '/api/content/p2p/orders', { ad_id: buyAd, usd_cents: 1000, method: 'zaincash', payout_account: '07800000000', payout_holder: 'بائع' }); assert.equal(r.status, 200, JSON.stringify(r.json)); await call('agent', 'POST', `/api/content/p2p/orders/${r.json.id}/paid`, {}); return r.json.id; };
  const x = await mk();
  assert.equal((await call('seller', 'POST', `/api/content/p2p/orders/${x}/appeal`, { reason: 'ما وصلتني' })).status, 200, 'the receiving side may appeal at once');
  assert.equal((await adminReq('POST', `/api/content/admin/p2p/orders/${x}/resolve`, { to: 'buyer', note: 'التحويل ما وصل' })).status, 200);
  assert.equal(bal(U.seller.id), s0, 'refunded'); assert.equal(one('SELECT status FROM p2p_orders WHERE id = ?', x).status, 'resolved_buyer');
  const y = await mk();
  assert.equal((await call('agent', 'POST', `/api/content/p2p/orders/${y}/appeal`, { reason: 'حوّلت' })).status, 409, 'the agent waits for the window');
  assert.equal((await adminReq('POST', `/api/content/admin/p2p/orders/${y}/resolve`, { to: 'agent', note: 'الوصل واضح' })).status, 200);
  assert.equal(agentBal(agentId), a0 + 1000); assert.equal(bal(U.seller.id), s0 - 1000);
  const rec = reconcile();
  assert.equal(rec.totals.difference_cents, 0, JSON.stringify(rec.totals)); assert.equal(rec.balanced, true);
});

test('buying balance (side sell) still works next to cash-out ads', async () => {
  const ads = await call('student', 'GET', '/api/content/p2p/ads?side=buy');
  assert.deepEqual(ads.json.ads.map((a) => a.id), [buyAd]);
  const sells = await call('student', 'GET', '/api/content/p2p/ads');
  assert.deepEqual(sells.json.ads.map((a) => a.id), [sellAd], 'the balance the agent bought from cash-outs is for sale again');
  assert.equal(sells.json.ads[0].available_cents, agentBal(agentId));
  const r = await call('student', 'POST', '/api/content/p2p/orders', { ad_id: sellAd, usd_cents: 1000, method: 'zaincash' });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(one('SELECT side FROM p2p_orders WHERE id = ?', r.json.id).side, 'sell');
});

test('the migration moves old wallet money into the Orbit balance, keeping pending withdrawals', () => {
  const d = new Database(ctx.file);
  d.prepare('INSERT INTO wallet_balances (user_id, balance_cents) VALUES (?, 3000)').run(U.late.id);
  d.prepare("INSERT INTO withdrawal_requests (user_id, amount_cents, payout_method, payout_details) VALUES (?, 1000, 'zaincash', '0770')").run(U.late.id);
  const before = Number((d.prepare('SELECT balance_cents FROM p2p_balances WHERE user_id = ?').get(U.late.id) || {}).balance_cents || 0);
  require('../src/db/migrations/045_instructor_share_referral_balance_cashout.js').up(d);
  assert.equal(d.prepare('SELECT balance_cents FROM wallet_balances WHERE user_id = ?').get(U.late.id).balance_cents, 1000);
  assert.equal(d.prepare('SELECT balance_cents FROM p2p_balances WHERE user_id = ?').get(U.late.id).balance_cents, before + 2000);
  require('../src/db/migrations/045_instructor_share_referral_balance_cashout.js').up(d); // a second run moves nothing more
  assert.equal(d.prepare('SELECT balance_cents FROM p2p_balances WHERE user_id = ?').get(U.late.id).balance_cents, before + 2000);
  d.close();
});
