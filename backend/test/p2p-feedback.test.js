// Binance-style P2P feedback: only the buyer, only after the order is completed, one per order (editable).
const test = require('node:test');
const assert = require('node:assert/strict');
const { freshDb, insert, addUser, startServer, api } = require('./helpers');
let srv, ctx, buyer, other, done, open, agentId;

test.before(async () => {
  ctx = freshDb();
  const b = addUser(ctx.db, { email: 'fb-buyer@test.local' });
  addUser(ctx.db, { email: 'fb-other@test.local' });
  const au = addUser(ctx.db, { email: 'fb-agent@test.local' });
  agentId = insert(ctx.db, 'p2p_agents', { user_id: au, status: 'active', display_name: 'وكيل', balance_cents: 0, locked_cents: 0 });
  const ad = insert(ctx.db, 'p2p_ads', { agent_id: agentId, price_iqd: 1500, min_cents: 100, max_cents: 10000, active: 1, methods_json: '["zaincash"]' });
  const mk = (status) => insert(ctx.db, 'p2p_orders', { ad_id: ad, agent_id: agentId, buyer_id: b, usd_cents: 1000, price_iqd: 1500, iqd_amount: 15000, method: 'zaincash', status, pay_deadline: '2099-01-01 00:00:00' });
  done = mk('released'); open = mk('paid');
  ctx.db.close();
  srv = await startServer(ctx.file);
  buyer = (await api(srv.base, 'POST', '/api/auth/login', { email: 'fb-buyer@test.local', password: 'Test-password-123' })).cookie;
  other = (await api(srv.base, 'POST', '/api/auth/login', { email: 'fb-other@test.local', password: 'Test-password-123' })).cookie;
});
test.after(async () => { if (srv) await srv.stop(); });

test('P2P feedback: the buyer rates the agent after a completed order, like Binance', async () => {
  assert.equal((await api(srv.base, 'POST', `/api/content/p2p/orders/${open}/feedback`, { positive: true }, buyer)).status, 409, 'not before completion');
  assert.equal((await api(srv.base, 'POST', `/api/content/p2p/orders/${done}/feedback`, { positive: true }, other)).status, 404, 'a stranger cannot see or rate the order');
  assert.equal((await api(srv.base, 'POST', `/api/content/p2p/orders/${done}/feedback`, { positive: 'yes' }, buyer)).status, 400);
  const r = await api(srv.base, 'POST', `/api/content/p2p/orders/${done}/feedback`, { positive: false, comment: 'تأخر بالتحرير' }, buyer);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const again = await api(srv.base, 'POST', `/api/content/p2p/orders/${done}/feedback`, { positive: true, comment: '<b>ممتاز</b>' }, buyer);
  assert.equal(again.status, 200); assert.equal(again.json.stats.feedback_total, 1, 'one rating per order, edited'); assert.equal(again.json.stats.positive_rate, 100);
  const o = await api(srv.base, 'GET', `/api/content/p2p/orders/${done}`, undefined, buyer);
  assert.equal(o.json.order.can_rate, true); assert.equal(o.json.order.feedback.positive, true);
  const pub = await api(srv.base, 'GET', `/api/content/p2p/agents/${agentId}/feedback`);
  assert.equal(pub.status, 200); assert.equal(pub.json.items.length, 1);
  assert.match(pub.json.items[0].buyer, /^\S\*\*\*$/, 'buyer name is masked');
  assert.ok(!JSON.stringify(pub.json).includes('fb-buyer@test.local'), 'no e-mail in public feedback');
});
