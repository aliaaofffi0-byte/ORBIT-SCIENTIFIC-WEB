// fix88: account settings (no username, names/phone rules, safe profile photo), password work off
// the main thread, and a fresh video link when a lecture is played.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');
const { freshDb, insert, addUser, startServer, api } = require('./helpers');
const avatarImage = require('../src/utils/avatarImage');

const FX = path.join(__dirname, 'fixtures');
let srv, ctx, cookie, uid, avatarDir, binDir;

test.before(async () => {
  ctx = freshDb();
  uid = addUser(ctx.db, { email: 'f88@test.local' });
  const c = insert(ctx.db, 'courses', { slug: 'f88-course', status: 'active', price_cents: 1000 });
  insert(ctx.db, 'lectures', { course_id: c, title_ar: 'درس', sort_order: 1, published: 1, video_url: 'bunny:11111111-2222-3333-4444-555555555555', preview_video_url: null });
  ctx.db.close();
  avatarDir = fs.mkdtempSync(path.join(os.tmpdir(), 'f88-avatars-'));
  // a stand-in for the virus scanner (clamdscan) that says "clean"
  binDir = fs.mkdtempSync(path.join(os.tmpdir(), 'f88-bin-'));
  fs.writeFileSync(path.join(binDir, 'clamdscan'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  srv = await startServer(ctx.file, { AVATAR_UPLOAD_DIR: avatarDir, PATH: binDir + ':' + process.env.PATH, BUNNY_STREAM_LIBRARY_ID: '707458', BUNNY_STREAM_TOKEN_AUTH: 'true', BUNNY_STREAM_TOKEN_KEY: 'test-key' });
  const r = await api(srv.base, 'POST', '/api/auth/login', { email: 'f88@test.local', password: 'Test-password-123' });
  assert.equal(r.status, 200); cookie = r.cookie;
});
test.after(async () => { if (srv) await srv.stop(); });

const upload = async (file, type) => {
  const fd = new FormData();
  fd.append('avatar', new Blob([fs.readFileSync(path.join(FX, file))], { type }), file);
  const r = await fetch(srv.base + '/api/account-center/avatar', { method: 'POST', headers: { Origin: 'https://orbitiraq.com', Cookie: cookie }, body: fd });
  return { status: r.status, json: await r.json().catch(() => null) };
};

test('photo size and hidden data are read from the file itself', () => {
  assert.deepEqual(avatarImage.size(fs.readFileSync(path.join(FX, 'exif.jpg')), 'image/jpeg'), { w: 600, h: 600 });
  assert.deepEqual(avatarImage.size(fs.readFileSync(path.join(FX, 'text.png')), 'image/png'), { w: 600, h: 600 });
  assert.deepEqual(avatarImage.size(fs.readFileSync(path.join(FX, 'ok.webp')), 'image/webp'), { w: 600, h: 600 });
  const j = fs.readFileSync(path.join(FX, 'exif.jpg'));
  assert.ok(j.includes('SecretCameraMaker'));
  const cj = avatarImage.stripJpeg(j);
  assert.ok(!cj.includes('SecretCameraMaker'), 'EXIF removed'); assert.ok(cj.length < j.length);
  assert.deepEqual(avatarImage.size(cj, 'image/jpeg'), { w: 600, h: 600 }, 'still a valid picture');
  const cp = avatarImage.stripPng(fs.readFileSync(path.join(FX, 'text.png')));
  assert.ok(!cp.includes('HiddenTextData'));
});

test('a good photo is saved clean; the previous file is removed', async () => {
  const a = await upload('exif.jpg', 'image/jpeg');
  assert.equal(a.status, 200, JSON.stringify(a.json));
  const fileA = path.join(avatarDir, path.basename(a.json.avatarUrl));
  assert.ok(!fs.readFileSync(fileA).includes('SecretCameraMaker'), 'no hidden data on the disk');
  const b = await upload('text.png', 'image/png');
  assert.equal(b.status, 200, JSON.stringify(b.json));
  assert.ok(!fs.existsSync(fileA), 'the old picture is deleted');
  assert.equal(fs.readdirSync(avatarDir).length, 1);
});

test('bad photos are refused with a clear message and leave nothing on the disk', async () => {
  const before = fs.readdirSync(avatarDir).length;
  for (const [f, t, why] of [['huge.png', 'image/png', /كبيرة/], ['tiny.jpg', 'image/jpeg', /صغيرة/], ['wide.jpg', 'image/jpeg', /طويلة أو عريضة/], ['fake.jpg', 'image/jpeg', /أبعاد|تالف/]]) {
    const r = await upload(f, t);
    assert.equal(r.status, 400, f + ' ' + JSON.stringify(r.json)); assert.match(r.json.message, why, f);
  }
  const big = Buffer.alloc(2 * 1024 * 1024 + 10, 1); big[0] = 0xff; big[1] = 0xd8; big[2] = 0xff;
  fs.writeFileSync(path.join(FX, '.tmp-big.jpg'), big);
  const r = await upload('.tmp-big.jpg', 'image/jpeg'); fs.unlinkSync(path.join(FX, '.tmp-big.jpg'));
  assert.equal(r.status, 413); assert.match(r.json.message, /2 ميغابايت/);
  assert.equal(fs.readdirSync(avatarDir).length, before);
});

test('profile: no username any more; names and phone follow the sign-up rules', async () => {
  const bad = await api(srv.base, 'PATCH', '/api/account-center/profile', { firstName: 'Ali7' }, cookie);
  assert.equal(bad.status, 400); assert.equal(bad.json.field, 'firstName');
  const badPhone = await api(srv.base, 'PATCH', '/api/account-center/profile', { phone: '12' }, cookie);
  assert.equal(badPhone.status, 400); assert.equal(badPhone.json.field, 'phone');
  const ok = await api(srv.base, 'PATCH', '/api/account-center/profile', { firstName: '  سارة ', lastName: 'Ahmed', username: 'اسم عربي مع مسافات', phone: '0770 123 4567' }, cookie);
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  const d = new Database(ctx.file, { readonly: true });
  const u = d.prepare('SELECT first_name, username, phone FROM users WHERE id = ?').get(uid); d.close();
  assert.equal(u.first_name, 'سارة'); assert.equal(u.phone, '+9647701234567'); assert.notEqual(u.username, 'اسم عربي مع مسافات');
});

test('logins in parallel do not freeze the rest of the site', async () => {
  const logins = Array.from({ length: 8 }, () => api(srv.base, 'POST', '/api/auth/login', { email: 'f88@test.local', password: 'Test-password-123' }));
  await new Promise((r) => setTimeout(r, 30));
  const t = Date.now();
  const h = await fetch(srv.base + '/api/health');
  const healthMs = Date.now() - t;
  const all = await Promise.all(logins);
  assert.equal(h.status, 200);
  assert.ok(all.every((x) => x.status === 200), all.map((x) => x.status).join(','));
  assert.ok(healthMs < 400, 'health answered in ' + healthMs + ' ms while 8 passwords were being checked');
});

test('a fresh video link is given at play time, only with access', async () => {
  cookie = (await api(srv.base, 'POST', '/api/auth/login', { email: 'f88@test.local', password: 'Test-password-123' })).cookie; // the parallel logins above ended older sessions
  const d = new Database(ctx.file, { readonly: true }); const course = d.prepare("SELECT id FROM courses WHERE slug='f88-course'").get(); const lec = d.prepare('SELECT id FROM lectures WHERE course_id = ?').get(course.id); d.close();
  const no = await api(srv.base, 'GET', '/api/courses/lectures/' + lec.id + '/embed', undefined, cookie);
  assert.equal(no.status, 403, 'no subscription, no link');
  const w = new Database(ctx.file);
  w.prepare("INSERT INTO subscriptions (user_id, course_id, status, price_paid_cents) VALUES (?, ?, 'active', 1000)").run(uid, course.id);
  w.close();
  const yes = await api(srv.base, 'GET', '/api/courses/lectures/' + lec.id + '/embed', undefined, cookie);
  assert.equal(yes.status, 200, JSON.stringify(yes.json));
  assert.match(yes.json.embed_url, /^https:\/\/iframe\.mediadelivery\.net\/embed\/707458\/11111111-2222-3333-4444-555555555555\?token=[0-9a-f]{64}&expires=\d+/);
});

test('fix88: quiet instructor status answers 200 for visitors and students', async () => {
  const r = await fetch(srv.base + '/api/content/instructor-portal/status');
  assert.equal(r.status, 200);
  const d = await r.json();
  assert.equal(d.signedIn, false); assert.equal(d.instructor, false);
  const r2 = await fetch(srv.base + '/api/content/instructor-portal/status', { headers: { cookie } });
  assert.equal(r2.status, 200);
  assert.equal((await r2.json()).instructor, false);
});

test('fix88b: WhatsApp numbers from any Middle East country', () => {
  const r = require('../src/utils/signupRules');
  assert.deepEqual(r.normalizePhone('07701234567'), { phone: '+9647701234567' });
  assert.deepEqual(r.normalizePhone('+966 50 123 4567'), { phone: '+966501234567' });
  assert.deepEqual(r.normalizePhone('00971501234567'), { phone: '+971501234567' });
  assert.deepEqual(r.normalizePhone('+962 0791234567'), { phone: '+962791234567' });
  assert.deepEqual(r.normalizePhone('+20 100 123 4567'), { phone: '+201001234567' });
  for (const bad of ['0501234567', '+9641234', 'abc', '+96650+1234', '12345']) assert.ok(r.normalizePhone(bad).error, bad);
});

test('fix92: agents with no balance are listed greyed out, and a student can tell them they are waiting', async () => {
  const d = new Database(ctx.file);
  const agentUser = addUser(d, { email: 'agent92@test.local' });
  const ag = insert(d, 'p2p_agents', { user_id: agentUser, display_name: 'وكيل فارغ', methods_json: JSON.stringify([{ type: 'zaincash', account: '0770SECRET', holder: 'x' }]), status: 'active', balance_cents: 0, locked_cents: 0 });
  d.close();
  const r = await fetch(srv.base + '/api/content/p2p/ads'); const j = await r.json();
  assert.equal(r.status, 200);
  const w = (j.waiting || []).find((x) => x.agent_id === Number(ag));
  assert.ok(w, JSON.stringify(j));
  assert.equal(w.reason, 'no_ad'); assert.deepEqual(w.methods, ['zaincash']);
  assert.ok(!JSON.stringify(j).includes('0770SECRET'), 'account numbers never leave the server');
  assert.ok(!j.ads.some((x) => x.agent_id === Number(ag)), 'not in the buyable list');
  const i1 = await api(srv.base, 'POST', '/api/content/p2p/agents/' + ag + '/interest', {}, cookie);
  assert.equal(i1.status, 200, JSON.stringify(i1.json));
  await api(srv.base, 'POST', '/api/content/p2p/agents/' + ag + '/interest', {}, cookie);
  const d2 = new Database(ctx.file);
  assert.equal(d2.prepare('SELECT COUNT(*) c FROM p2p_agent_interest WHERE agent_id = ?').get(ag).c, 1, 'once per student and day');
  d2.close();
  const anon = await api(srv.base, 'POST', '/api/content/p2p/agents/' + ag + '/interest', {});
  assert.equal(anon.status, 401);
});

test('fix95: a journal request in dialect becomes filters and subject words', async () => {
  const d = new Database(ctx.file);
  const uid = d.prepare('SELECT id FROM users WHERE email = ?').get('f88@test.local').id;
  d.prepare("INSERT OR REPLACE INTO orbit_publish_access (user_id, status, starts_at, expires_at) VALUES (?, 'active', datetime('now'), datetime('now','+30 days'))").run(uid);
  const add = (o) => insert(d, 'orbit_publish_journals', Object.assign({ open_access: 0, apc_usd: 0, scopus_active: 0 }, o));
  add({ title: 'Iraqi Journal of Veterinary Sciences', country: 'Iraq', subjects: 'Veterinary', latest_quartile: 'Q1', apc_usd: 0, open_access: 1 });
  add({ title: 'Veterinary World', country: 'India', subjects: 'Veterinary', latest_quartile: 'Q1', apc_usd: 500 });
  add({ title: 'Journal of Water Pollution', country: 'Iraq', subjects: 'Environmental Science; Water', latest_quartile: 'Q3', scopus_active: 1 });
  add({ title: 'Nature Fish', country: 'United Kingdom', subjects: 'Fisheries', latest_quartile: 'Q1' });
  d.close();
  const s = async (q) => (await api(srv.base, 'GET', '/api/publish/journals/search?q=' + encodeURIComponent(q), undefined, cookie)).json;
  let r = await s('اريد مجلة Q1 بالطب البيطري بدون رسوم');
  assert.deepEqual(r.results.map((x) => x.title), ['Iraqi Journal of Veterinary Sciences'], JSON.stringify(r));
  assert.ok(r.understood.labels.includes('Q1') && r.understood.labels.includes('veterinary'));
  r = await s('ابي مجله سكوبس عن تلوث المياه بالعراق');
  assert.deepEqual(r.results.map((x) => x.title), ['Journal of Water Pollution']);
  r = await s('Nature Fish');
  assert.deepEqual(r.results.map((x) => x.title), ['Nature Fish'], 'a plain journal name is searched as before');
  assert.equal(r.understood, null);
});
