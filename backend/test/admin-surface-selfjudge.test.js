// fix70: (1) an admin cannot judge a P2P order, or manage an agent account, that is their own;
// (2) admin powers work only through the admin host (dashboard), never through the public site.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { freshDb, insert, addUser, startServer, api } = require('./helpers');
let srv, ctx, adminCookie, selfOrder, otherOrder, selfAgent, otherAgent;
const ADMIN_HOST = 'dashboard.orbitiraq.com';

function req(base, method, path, body, cookie, host, origin) {
  const u = new URL(base + path); const data = body ? JSON.stringify(body) : null;
  return new Promise((resolve, reject) => {
    const r = http.request({ hostname: u.hostname, port: u.port, path: u.pathname, method, headers: { Host: host, Origin: origin, Cookie: cookie || '', ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}) } }, (res) => {
      let t = ''; res.on('data', (c) => { t += c; }); res.on('end', () => { let j = null; try { j = JSON.parse(t); } catch (e) {} resolve({ status: res.statusCode, json: j }); });
    });
    r.on('error', reject); if (data) r.write(data); r.end();
  });
}

test.before(async () => {
  ctx = freshDb();
  const admin = addUser(ctx.db, { email: 'judge-admin@test.local', role: 'admin' });
  const buyer = addUser(ctx.db, { email: 'judge-buyer@test.local' });
  const otherUser = addUser(ctx.db, { email: 'judge-agent@test.local' });
  selfAgent = insert(ctx.db, 'p2p_agents', { user_id: admin, status: 'active', display_name: 'الأدمن كوكيل', balance_cents: 5000, locked_cents: 1000 });
  otherAgent = insert(ctx.db, 'p2p_agents', { user_id: otherUser, status: 'active', display_name: 'وكيل', balance_cents: 5000, locked_cents: 1000 });
  const ad1 = insert(ctx.db, 'p2p_ads', { agent_id: selfAgent, price_iqd: 1500, min_cents: 100, max_cents: 10000, active: 1, methods_json: '["zaincash"]' });
  const ad2 = insert(ctx.db, 'p2p_ads', { agent_id: otherAgent, price_iqd: 1500, min_cents: 100, max_cents: 10000, active: 1, methods_json: '["zaincash"]' });
  const mk = (ad, agent, b) => insert(ctx.db, 'p2p_orders', { ad_id: ad, agent_id: agent, buyer_id: b, usd_cents: 1000, price_iqd: 1500, iqd_amount: 15000, method: 'zaincash', status: 'appeal', pay_deadline: '2099-01-01 00:00:00' });
  selfOrder = mk(ad1, selfAgent, buyer); otherOrder = mk(ad2, otherAgent, buyer);
  ctx.db.close();
  srv = await startServer(ctx.file, { ORBIT_ADMIN_HOSTS: ADMIN_HOST, ORBIT_ADMIN_2FA_OPTIONAL: '1' });
  adminCookie = (await api(srv.base, 'POST', '/api/auth/login', { email: 'judge-admin@test.local', password: 'Test-password-123' })).cookie;
  assert.ok(adminCookie, 'admin logged in');
});
test.after(async () => { if (srv) await srv.stop(); });

const D = (m, p, b) => req(srv.base, m, p, b, adminCookie, ADMIN_HOST, 'https://' + ADMIN_HOST);

test('admin cannot judge an order where they are the agent; another order works', async () => {
  const mine = await D('POST', `/api/content/admin/p2p/orders/${selfOrder}/resolve`, { to: 'buyer', note: 'x' });
  assert.equal(mine.status, 409, JSON.stringify(mine.json));
  const ok = await D('POST', `/api/content/admin/p2p/orders/${otherOrder}/resolve`, { to: 'agent', note: 'التحويل ما وصل' });
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
});

test('admin cannot change status or balance of their own agent account', async () => {
  assert.equal((await D('POST', `/api/content/admin/p2p/agents/${selfAgent}/status`, { status: 'active' })).status, 409);
  assert.equal((await D('POST', `/api/content/admin/p2p/agents/${selfAgent}/balance`, { amount_usd: 100, note: 'x' })).status, 409);
  assert.equal((await D('POST', `/api/content/admin/p2p/agents/${otherAgent}/balance`, { amount_usd: 10, note: 'وصل زين كاش' })).status, 200);
});

test('admin requests through the public site are refused; through the dashboard they work', async () => {
  assert.equal((await D('GET', '/api/content/admin/p2p/orders')).status, 200, 'dashboard host');
  const pub = await req(srv.base, 'GET', '/api/content/admin/p2p/orders', null, adminCookie, 'orbitiraq.com', 'https://orbitiraq.com');
  assert.equal(pub.status, 403, 'public host');
  const mixed = await req(srv.base, 'GET', '/api/content/admin/p2p/orders', null, adminCookie, ADMIN_HOST, 'https://orbitiraq.com');
  assert.equal(mixed.status, 403, 'public-site page calling the dashboard host');
});
