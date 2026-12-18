// fix73: payments are P2P only, like Binance. The manual transfer with an uploaded receipt is
// closed for new requests; memberships and publishing access are paid from balance and activate at once.
const test = require('node:test');
const assert = require('node:assert/strict');
const { freshDb, insert, addUser, startServer, api } = require('./helpers');
let srv, ctx, cookie, uid;
test.before(async () => {
  ctx = freshDb();
  uid = addUser(ctx.db, { email: 'p2p-only@test.local' });
  insert(ctx.db, 'courses', { slug: 'p2p-only-course', status: 'active', price_cents: 1000 });
  const cols = ctx.db.prepare('PRAGMA table_info(membership_tiers)').all().map((c) => c.name);
  ctx.db.prepare(`INSERT INTO membership_tiers(code,name_ar,name_en,monthly_price_cents${cols.includes('sort_order') ? ',sort_order' : ''}) VALUES('gold','ذهبي','Gold',1500${cols.includes('sort_order') ? ',1' : ''})`).run();
  ctx.db.prepare('INSERT INTO p2p_balances (user_id, balance_cents) VALUES (?, 3000)').run(uid);
  ctx.db.close();
  srv = await startServer(ctx.file, { ORBIT_MANUAL_PAYMENTS: '0' });
  cookie = (await api(srv.base, 'POST', '/api/auth/login', { email: 'p2p-only@test.local', password: 'Test-password-123' })).cookie;
});
test.after(async () => { if (srv) await srv.stop(); });

test('P2P only: a manual transfer request for a course, a membership or publishing access is refused (410)', async () => {
  for (const [p, b] of [['/api/subscriptions', { courseId: 1, paymentMethod: 'zaincash' }], ['/api/membership/subscribe', { tierCode: 'gold', paymentMethod: 'zaincash' }], ['/api/publish/access/request', { paymentMethod: 'zaincash' }]]) {
    const r = await api(srv.base, 'POST', p, b, cookie);
    assert.equal(r.status, 410, p + ' ' + JSON.stringify(r.json));
    assert.equal(r.json.error, 'manual_payments_closed');
  }
});

test('P2P only: a membership paid from balance is active at once, and the balance goes down', async () => {
  const r = await api(srv.base, 'POST', '/api/content/p2p/pay-membership', { tierCode: 'gold', billingCycle: 'monthly' }, cookie);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.balance_cents, 1500);
  const db = new (require('better-sqlite3'))(ctx.file, { readonly: true });
  const m = db.prepare('SELECT * FROM user_memberships WHERE user_id = ?').get(uid);
  assert.equal(m.status, 'active'); assert.equal(m.reviewed_by, null); assert.match(m.proof_image_url, /^orbit-balance:\d+$/);
  db.close();
});

test('P2P only: not enough balance is refused and nothing is taken', async () => {
  const r = await api(srv.base, 'POST', '/api/content/p2p/pay-membership', { tierCode: 'gold', billingCycle: 'annual' }, cookie);
  assert.equal(r.status, 409);
  const db = new (require('better-sqlite3'))(ctx.file, { readonly: true });
  assert.equal(db.prepare('SELECT balance_cents FROM p2p_balances WHERE user_id = ?').get(uid).balance_cents, 1500);
  db.close();
});

test('P2P only: publishing access paid from balance is active at once', async () => {
  const r = await api(srv.base, 'POST', '/api/content/p2p/pay-publish-access', {}, cookie);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const db = new (require('better-sqlite3'))(ctx.file, { readonly: true });
  assert.equal(db.prepare("SELECT status FROM orbit_publish_access WHERE user_id = ?").get(uid).status, 'active');
  db.close();
});
