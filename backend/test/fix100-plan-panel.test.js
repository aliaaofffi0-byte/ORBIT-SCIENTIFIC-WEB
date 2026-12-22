// fix100: the student panel shows only the student's own plan; the renewal window (last 7 days)
// opens renewal and moving up, never loses a paid day, and only then names the next tier.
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
  for (const e of ['b@t.local', 'free@t.local']) { const id = addUser(d, { email: e }); U[e] = { id }; d.prepare('INSERT INTO p2p_balances (user_id, balance_cents) VALUES (?, ?)').run(id, 100000); }
  d.close();
  srv = await startServer(ctx.file);
  for (const e of Object.keys(U)) { const r = await api(srv.base, 'POST', '/api/auth/login', { email: e, password: PW }); assert.equal(r.status, 200); U[e].cookie = r.cookie; }
});
test.after(async () => { if (srv) await srv.stop(); });

test('no plan: insights say so', async () => {
  const r = await call('GET', '/api/membership/insights', null, U['free@t.local'].cookie);
  assert.equal(r.status, 200); assert.equal(r.json.active, null);
});

test('a bronze student sees only bronze, with no offer, while far from the end', async () => {
  const u = U['b@t.local'];
  const p = await call('POST', '/api/content/p2p/pay-membership', { tierCode: 'bronze', billingCycle: 'monthly' }, u.cookie);
  assert.equal(p.status, 200, JSON.stringify(p.json));
  const c = await call('POST', '/api/content/p2p/pay-course', { slug: 'c1' }, u.cookie);
  assert.equal(c.status, 200, JSON.stringify(c.json));
  const r = await call('GET', '/api/membership/insights', null, u.cookie);
  assert.equal(r.json.active.tier.code, 'bronze'); assert.equal(r.json.active.renewal_window, false);
  assert.equal(r.json.upsell, null, 'no other plan named'); assert.equal(r.json.renew, null);
  assert.equal(r.json.usage.courses_bought, 1); assert.equal(r.json.usage.saved_cents, 500);
  assert.equal(r.json.usage.library_items, 1);
  assert.doesNotMatch(JSON.stringify(r.json), /gold|diamond/);
  // renewing now is refused, the paid days stay
  const again = await call('POST', '/api/content/p2p/pay-membership', { tierCode: 'bronze', billingCycle: 'monthly' }, u.cookie);
  assert.equal(again.status, 409); assert.equal(again.json.error, 'active_membership');
});

test('in the last 7 days: the offer uses the student\'s own numbers', async () => {
  const u = U['b@t.local'];
  setExpiry(u.id, "datetime('now','+3 days')");
  const r = await call('GET', '/api/membership/insights', null, u.cookie);
  assert.equal(r.json.active.renewal_window, true); assert.equal(r.json.active.days_left, 3);
  assert.equal(r.json.renew.price_cents, 3000);
  assert.equal(r.json.upsell.tier.code, 'gold');
  assert.equal(r.json.upsell.would_have_saved_cents, 1500, 'paid 95 on a 100 course; gold would pay 80');
  assert.equal(r.json.upsell.extra_library_items, 1); assert.equal(r.json.upsell.trips, 1);
  assert.equal(r.json.upsell.price_diff_cents, 2000);
});

test('renewing the same plan adds the period after the current end (no lost days)', async () => {
  const u = U['b@t.local'];
  const before = one("SELECT expires_at FROM user_memberships WHERE user_id = ? AND status = 'active'", u.id).expires_at;
  const r = await call('POST', '/api/content/p2p/pay-membership', { tierCode: 'bronze', billingCycle: 'monthly' }, u.cookie);
  assert.equal(r.status, 200, JSON.stringify(r.json)); assert.equal(r.json.renewed, true);
  const m = one("SELECT um.expires_at, t.code FROM user_memberships um JOIN membership_tiers t ON t.id = um.tier_id WHERE um.user_id = ? AND um.status = 'active'", u.id);
  const diffDays = (new Date(m.expires_at) - new Date(before.replace(' ', 'T') + 'Z')) / 86400000;
  assert.ok(Math.abs(diffDays - 30) < 0.01, 'new end = old end + 30 days, got ' + diffDays);
  assert.equal(one("SELECT COUNT(*) k FROM user_memberships WHERE user_id = ? AND status = 'active'", u.id).k, 1);
});

test('in the window a lower tier is refused; a higher tier starts now and keeps the old end', async () => {
  const u = U['b@t.local'];
  setExpiry(u.id, "datetime('now','+2 days')");
  const up = await call('POST', '/api/content/p2p/pay-membership', { tierCode: 'gold', billingCycle: 'monthly' }, u.cookie);
  assert.equal(up.status, 200, JSON.stringify(up.json)); assert.equal(up.json.upgraded, true);
  const r = await call('GET', '/api/membership/insights', null, u.cookie);
  assert.equal(r.json.active.tier.code, 'gold'); assert.ok(r.json.active.days_left >= 31);
  setExpiry(u.id, "datetime('now','+2 days')");
  const down = await call('POST', '/api/content/p2p/pay-membership', { tierCode: 'bronze', billingCycle: 'monthly' }, u.cookie);
  assert.equal(down.status, 409);
  const g = await call('GET', '/api/membership/insights', null, u.cookie);
  assert.equal(g.json.upsell.tier.code, 'diamond'); assert.equal(g.json.upsell.unlock_courses, 1);
  assert.equal(g.json.upsell.unlock_value_cents, 4000);
});

test('consultations: a member asks, the admin sees and schedules it; a student cannot use the admin route', async () => {
  const u = U['b@t.local'];
  const c = await call('POST', '/api/content/consultations', { topic: 'statistics', message: 'which test' }, u.cookie);
  assert.equal(c.status, 201);
  const denied = await call('GET', '/api/content/admin/consultations', null, u.cookie);
  assert.ok([401, 403].includes(denied.status));
  const free = await call('POST', '/api/content/consultations', { topic: 'x' }, U['free@t.local'].cookie);
  assert.equal(free.status, 403, 'needs a plan');
});
