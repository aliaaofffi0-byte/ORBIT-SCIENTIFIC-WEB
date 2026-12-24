// fix114: a member moves up a tier by paying only the difference for the days left;
// the plan cards learn which plan is theirs and what each higher one costs them now.
const test = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const { freshDb, insert, addUser, startServer, api } = require('./helpers');

let srv, ctx; const U = {}; const PW = 'Test-password-123';
const ro = () => new Database(ctx.file, { readonly: true });
const rw = () => new Database(ctx.file);
const one = (sql, ...a) => { const d = ro(); const v = d.prepare(sql).get(...a); d.close(); return v; };
async function call(method, p, body, cookie) {
  const r = await fetch(srv.base + p, { method, headers: { Origin: 'https://orbitiraq.com', 'Content-Type': 'application/json', Cookie: cookie, 'Idempotency-Key': 'k-' + Math.random().toString(36).slice(2, 14) }, body: method === 'GET' ? undefined : JSON.stringify(body || {}) });
  let json = null; try { json = await r.json(); } catch (e) {}
  return { status: r.status, json };
}
const setExpiry = (uid, sql) => { const w = rw(); w.prepare("UPDATE user_memberships SET expires_at = " + sql + " WHERE user_id = ? AND status = 'active'").run(uid); w.prepare("UPDATE p2p_ledger SET created_at = datetime('now','-1 hour') WHERE user_id = ?").run(uid); w.close(); };

test.before(async () => {
  ctx = freshDb(); const d = ctx.db;
  const cols = d.prepare('PRAGMA table_info(membership_tiers)').all().map((c) => c.name);
  const tier = (code, m, a, disc, order, extra) => { const v = { code, name_ar: code + '-ar', name_en: code, monthly_price_cents: m, annual_price_cents: a, discount_percent: disc, ...extra }; if (cols.includes('sort_order')) v.sort_order = order; return insert(d, 'membership_tiers', v); };
  tier('bronze', 3000, 30000, 5, 1, { includes_consultations: 1, open_access_level: 'basic' });
  tier('gold', 5000, 50000, 20, 2, { includes_consultations: 1, includes_trips: 1, trip_tier: 'gold', open_access_level: 'full' });
  tier('diamond', 10000, 100000, 0, 3, { includes_consultations: 1, includes_trips: 1, trip_tier: 'diamond', all_courses_open: 1, referral_enabled: 1, referral_percent: 1, open_access_level: 'full' });
  insert(d, 'courses', { slug: 'c1', status: 'active', price_cents: 10000 });
  insert(d, 'courses', { slug: 'c2', status: 'active', price_cents: 4000 });
  insert(d, 'open_access_resources', { title_ar: 'r1', title_en: 'r1', tier_required: 'bronze' });
  insert(d, 'open_access_resources', { title_ar: 'r2', title_en: 'r2', tier_required: 'gold' });
  insert(d, 'scientific_trips', { title_ar: 't1', title_en: 't1', tier_required: 'gold', trip_date: '2099-01-01' });
  for (const e of ['b@t.local', 'free@t.local', 'y@t.local']) { const id = addUser(d, { email: e }); U[e] = { id }; d.prepare('INSERT INTO p2p_balances (user_id, balance_cents) VALUES (?, ?)').run(id, 100000); }
  d.close();
  srv = await startServer(ctx.file);
  for (const e of Object.keys(U)) { const r = await api(srv.base, 'POST', '/api/auth/login', { email: e, password: PW }); assert.equal(r.status, 200); U[e].cookie = r.cookie; }
});
test.after(async () => { if (srv) await srv.stop(); });

const bal = (uid) => one('SELECT balance_cents b FROM p2p_balances WHERE user_id = ?', uid).b;

test('no plan: plan-state is empty', async () => {
  const r = await call('GET', '/api/membership/plan-state', null, U['free@t.local'].cookie);
  assert.equal(r.status, 200); assert.equal(r.json.active, null); assert.deepEqual(r.json.options, []);
  assert.equal((await call('GET', '/api/membership/plan-state', null, '')).status, 401);
});

test('bronze, 15 of 30 days left: gold costs half the difference, starts now, same end date', async () => {
  const u = U['b@t.local'];
  assert.equal((await call('POST', '/api/content/p2p/pay-membership', { tierCode: 'bronze', billingCycle: 'monthly' }, u.cookie)).status, 200);
  setExpiry(u.id, "datetime('now','+15 days')");
  const st = await call('GET', '/api/membership/plan-state', null, u.cookie);
  assert.equal(st.json.active.code, 'bronze');
  const gold = st.json.options.find((o) => o.code === 'gold');
  assert.equal(gold.mode, 'difference'); assert.ok(Math.abs(gold.price_cents - 1000) <= 1, 'half of $20, got ' + gold.price_cents);
  assert.equal(st.json.options.length, 2); assert.deepEqual(st.json.lower, []);
  const end = one("SELECT expires_at FROM user_memberships WHERE user_id = ? AND status = 'active'", u.id).expires_at;
  const b0 = bal(u.id);
  const r = await call('POST', '/api/content/p2p/pay-membership', { tierCode: 'gold', billingCycle: 'annual' }, u.cookie);
  assert.equal(r.status, 200, JSON.stringify(r.json)); assert.equal(r.json.upgraded, true); assert.equal(r.json.difference, true);
  assert.equal(b0 - bal(u.id), gold.price_cents, 'charged exactly the difference shown');
  const m = one("SELECT um.expires_at, um.billing_cycle, t.code FROM user_memberships um JOIN membership_tiers t ON t.id = um.tier_id WHERE um.user_id = ? AND um.status = 'active'", u.id);
  assert.equal(m.code, 'gold'); assert.equal(m.billing_cycle, 'monthly', 'keeps the current cycle');
  assert.equal(new Date(m.expires_at.replace(' ', 'T') + (/Z$/.test(m.expires_at) ? '' : 'Z')).getTime(), new Date(end.replace(' ', 'T') + 'Z').getTime(), 'same end date');
  assert.equal(one("SELECT COUNT(*) k FROM user_memberships WHERE user_id = ? AND status = 'active'", u.id).k, 1);
  const h = one("SELECT h.amount_paid_cents a FROM p2p_held_commissions h JOIN user_memberships um ON um.id = h.source_id WHERE h.source_type = 'membership' AND um.user_id = ? ORDER BY h.id DESC", u.id);
  assert.equal(h.a, gold.price_cents, 'commission base is what was paid');
  const st2 = await call('GET', '/api/membership/plan-state', null, u.cookie);
  assert.equal(st2.json.active.code, 'gold'); assert.deepEqual(st2.json.lower, ['bronze']);
  assert.deepEqual(st2.json.options.map((o) => o.code), ['diamond']);
});

test('a lower tier is still refused, and so is the same tier before the window', async () => {
  const u = U['b@t.local'];
  setExpiry(u.id, "datetime('now','+15 days')");
  assert.equal((await call('POST', '/api/content/p2p/pay-membership', { tierCode: 'bronze', billingCycle: 'monthly' }, u.cookie)).status, 409);
  assert.equal((await call('POST', '/api/content/p2p/pay-membership', { tierCode: 'gold', billingCycle: 'monthly' }, u.cookie)).status, 409);
});

test('annual plan: the difference uses the annual prices', async () => {
  const u = U['y@t.local'];
  assert.equal((await call('POST', '/api/content/p2p/pay-membership', { tierCode: 'bronze', billingCycle: 'annual' }, u.cookie)).status, 200);
  setExpiry(u.id, "datetime('now','+365 days')");
  const st = await call('GET', '/api/membership/plan-state', null, u.cookie);
  const d = st.json.options.find((o) => o.code === 'diamond');
  assert.equal(d.cycle, 'annual'); assert.ok(Math.abs(d.price_cents - 70000) <= 1, 'full $700 difference, got ' + d.price_cents);
});

test('in the renewal window a higher tier keeps the fix100 behaviour (new full period)', async () => {
  const u = U['b@t.local'];
  setExpiry(u.id, "datetime('now','+2 days')");
  const st = await call('GET', '/api/membership/plan-state', null, u.cookie);
  assert.equal(st.json.options[0].mode, 'renew_up'); assert.equal(st.json.options[0].price_cents, 10000);
});
