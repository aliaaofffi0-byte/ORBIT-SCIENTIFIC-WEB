// Second review: conditions for instant course activation from P2P balance.
const test = require('node:test');
const assert = require('node:assert/strict');
const { freshDb, insert, addUser, startServer, api } = require('./helpers');

let srv, ctx, cookie, uid;

test.before(async () => {
  ctx = freshDb();
  uid = addUser(ctx.db, { email: 'p2p-student@test.local' });
  for (const s of ['p2p-a', 'p2p-b']) insert(ctx.db, 'courses', { slug: s, status: 'active', price_cents: 1000 });
  ctx.db.prepare('INSERT INTO p2p_balances (user_id, balance_cents) VALUES (?, 5000)').run(uid);
  // fix116: a commission is held only for a buyer someone referred
  const refId = addUser(ctx.db, { email: 'p2p-referrer@test.local' });
  ctx.db.prepare("INSERT INTO referrals (referrer_id, referred_id, expires_at) VALUES (?, ?, datetime('now','+30 days'))").run(refId, uid);
  ctx.db.close();
  srv = await startServer(ctx.file, { ORBIT_P2P_DAILY_SPEND_CAP_CENTS: '1500' });
  const r = await api(srv.base, 'POST', '/api/auth/login', { email: 'p2p-student@test.local', password: 'Test-password-123' });
  assert.equal(r.status, 200); cookie = r.cookie;
});
test.after(async () => { if (srv) await srv.stop(); });

test('P2P: paying from balance opens the course at once, but the referral commission waits for an admin', async () => {
  const r = await api(srv.base, 'POST', '/api/content/p2p/pay-course', { slug: 'p2p-a' }, cookie);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const db = new (require('better-sqlite3'))(ctx.file, { readonly: true });
  const sub = db.prepare("SELECT s.* FROM subscriptions s JOIN courses c ON c.id = s.course_id WHERE c.slug = 'p2p-a' AND s.user_id = ?").get(uid);
  assert.equal(sub.status, 'active'); assert.equal(sub.reviewed_by, null); assert.equal(sub.purchase_source, 'orbit_balance');
  const held = db.prepare('SELECT * FROM p2p_held_commissions WHERE subscription_id = ?').get(sub.id);
  assert.ok(held, 'commission is held'); assert.equal(held.status, 'pending'); assert.equal(held.amount_paid_cents, 1000);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM referral_commissions WHERE source_type = 'subscription' AND source_id = ?").get(String(sub.id)).n, 0, 'nothing paid out yet');
  db.close();
});

test('P2P: one account cannot spend more than the daily limit from balance', async () => {
  const r = await api(srv.base, 'POST', '/api/content/p2p/pay-course', { slug: 'p2p-b' }, cookie);
  assert.equal(r.status, 429, JSON.stringify(r.json));
  const db = new (require('better-sqlite3'))(ctx.file, { readonly: true });
  assert.equal(db.prepare('SELECT balance_cents FROM p2p_balances WHERE user_id = ?').get(uid).balance_cents, 4000, 'balance untouched by the refused payment');
  db.close();
});

test('P2P: the daily reconciliation balances, and flags money that appears without a ledger entry', () => {
  const Database = require('better-sqlite3');
  const db = new Database(ctx.file);
  // Agent funded by an admin with 5000; 4000 already sat with the student (seeded as if released), 1000 spent above.
  const agentUser = insert(db, 'users', { email: 'agent@test.local', password_hash: 'x', first_name: 'a', last_name: 'b', email_verified: 1 });
  const agentId = insert(db, 'p2p_agents', { user_id: agentUser, status: 'active', balance_cents: 0, locked_cents: 0 });
  db.prepare("INSERT INTO p2p_ledger (kind, agent_id, amount_cents, note, created_by) VALUES ('topup', ?, 5000, 'test', 1)").run(agentId);
  db.close();
  process.env.DB_PATH = ctx.file;
  const { reconcile } = require('../src/utils/p2pReconcile');
  const today = new Date().toISOString().slice(0, 10);
  const ok = reconcile(today);
  assert.equal(ok.totals.difference_cents, 0, JSON.stringify(ok.totals));
  assert.equal(ok.instant_activations.length, 1); assert.equal(ok.balanced, true);
  const w = new Database(ctx.file); w.prepare('UPDATE p2p_balances SET balance_cents = balance_cents + 500 WHERE user_id = ?').run(uid); w.close();
  const bad = reconcile(today);
  assert.equal(bad.balanced, false); assert.equal(bad.totals.difference_cents, -500);
});
