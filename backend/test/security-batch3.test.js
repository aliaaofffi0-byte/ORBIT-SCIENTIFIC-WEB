// Review H6, H7, M-h: competition prize and timer,
// archived lesson delete, sessions after a password change.
// Run: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { freshDb, insert, addUser, startServer } = require('./helpers');

const ctx = freshDb();
process.env.DB_PATH = ctx.file; // the modules below share the test database
const { archiveAndDeleteLesson } = require('../src/utils/lessonArchive');
const competitions = require('../src/utils/competitions');

let srv;
test.after(async () => { if (srv) await srv.stop(); });

async function call(method, p, body, cookie, ua) {
  const headers = { Origin: 'https://orbitiraq.com', 'User-Agent': ua || 'Mozilla/5.0 (Windows NT 10.0)', 'X-Forwarded-For': '10.9.' + Math.floor(Math.random() * 250) + '.1' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  const r = await fetch(srv.base + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  let json = null; try { json = await r.json(); } catch (e) {}
  const set = (r.headers.getSetCookie ? r.headers.getSetCookie() : []).map((c) => c.split(';')[0]).join('; ');
  return { status: r.status, json, cookie: set };
}

test('H7: deleting a lesson archives it and follows only the foreign keys', () => {
  const db = ctx.db;
  const uid = addUser(db, { email: 'learner@test.local' });
  const course = insert(db, 'courses', { title_ar: 'c', title_en: 'c', slug: 'h7-course', status: 'active' });
  const lec = insert(db, 'lectures', { course_id: course, title_ar: 'درس', title_en: 'L', video_url: 'x' });
  insert(db, 'lecture_progress', { user_id: uid, lecture_id: lec, course_id: course });
  insert(db, 'lms_security_events', { user_id: uid, lecture_id: lec });
  // A table that merely has a column called lecture_id, without a foreign key.
  db.exec('CREATE TABLE IF NOT EXISTS h7_unrelated_report (id INTEGER PRIMARY KEY, lecture_id INTEGER, note TEXT)');
  db.prepare('INSERT INTO h7_unrelated_report (lecture_id, note) VALUES (?, ?)').run(lec, 'keep me');

  const r = archiveAndDeleteLesson(lec, uid);
  assert.equal(r.ok, true);
  assert.equal(db.prepare('SELECT COUNT(*) c FROM lectures WHERE id = ?').get(lec).c, 0);
  assert.equal(db.prepare('SELECT COUNT(*) c FROM lecture_progress WHERE lecture_id = ?').get(lec).c, 0, 'CASCADE child removed');
  assert.equal(db.prepare('SELECT COUNT(*) c FROM lms_security_events WHERE user_id = ? AND lecture_id IS NULL').get(uid).c, 1, 'SET NULL child kept');
  assert.equal(db.prepare('SELECT COUNT(*) c FROM h7_unrelated_report WHERE lecture_id = ?').get(lec).c, 1, 'unrelated table untouched');
  const arch = db.prepare("SELECT data FROM orbit_deleted_records WHERE entity = 'lecture' AND entity_id = ?").get(lec);
  assert.ok(arch, 'archive row written');
  const data = JSON.parse(arch.data);
  assert.equal(data.lecture.title_ar, 'درس');
  assert.ok(Object.keys(data.related).some((k) => k.startsWith('lecture_progress.')), 'children archived');
  assert.throws(() => archiveAndDeleteLesson(lec, uid), (e) => e.code === 'not_found');
});

function makeCompetition(owner, prizeCourse) {
  const comp = insert(ctx.db, 'competitions', { user_id: owner, trigger_subscription_count: 1, status: 'open', time_limit_seconds: 60, prize_course_id: prizeCourse });
  const q = insert(ctx.db, 'competition_questions', { competition_id: comp, question_text_ar: 'س', question_text_en: 'q', choices_json: '["a","b"]', correct_index: 1 });
  return { comp, q };
}

test('H6: a late answer is refused on the server and cannot win', () => {
  const owner = addUser(ctx.db, { email: 'comp-owner1@test.local' });
  const player = addUser(ctx.db, { email: 'late@test.local' });
  const course = insert(ctx.db, 'courses', { title_ar: 'p', title_en: 'p', slug: 'h6-prize-a', status: 'active' });
  const { comp, q } = makeCompetition(owner, course);
  const att = insert(ctx.db, 'competition_attempts', { competition_id: comp, user_id: player, status: 'in_progress', started_at: new Date(Date.now() - 10 * 60 * 1000).toISOString().replace('T', ' ').slice(0, 19) });
  assert.throws(() => competitions.submitAnswer(att, q, 1), /time_up/);
  const a = ctx.db.prepare('SELECT status FROM competition_attempts WHERE id = ?').get(att);
  assert.equal(a.status, 'completed');
  assert.equal(ctx.db.prepare('SELECT winner_user_id FROM competitions WHERE id = ?').get(comp).winner_user_id, null);
});

test('H6: a won prize waits for admin approval and never touches an active course', () => {
  const owner = addUser(ctx.db, { email: 'comp-owner2@test.local' });
  const player = addUser(ctx.db, { email: 'winner@test.local' });
  const course = insert(ctx.db, 'courses', { title_ar: 'p', title_en: 'p', slug: 'h6-prize-b', status: 'active' });
  const { comp, q } = makeCompetition(owner, course);
  const att = insert(ctx.db, 'competition_attempts', { competition_id: comp, user_id: player, status: 'in_progress' });
  assert.equal(competitions.submitAnswer(att, q, 1).isCorrect, true);
  const done = competitions.finishAttempt(att);
  assert.equal(done.won, true);
  const sub = ctx.db.prepare('SELECT status, payment_method FROM subscriptions WHERE user_id = ? AND course_id = ?').get(player, course);
  assert.equal(sub.status, 'pending');
  assert.equal(sub.payment_method, 'competition_prize');
  const { approveSubscription } = require('../src/utils/subscriptionService');
  const admin = addUser(ctx.db, { email: 'prize-admin@test.local', role: 'admin' });
  const subId = ctx.db.prepare('SELECT id FROM subscriptions WHERE user_id = ? AND course_id = ?').get(player, course).id;
  assert.equal(approveSubscription(subId, admin).status, 'active', 'an admin can approve the prize without a transfer proof');
});

test('M-h: changing the password signs out the other devices, not this one', async () => {
  addUser(ctx.db, { email: 'twodevices@test.local' });
  srv = await startServer(ctx.file);
  const pc = await call('POST', '/api/auth/login', { email: 'twodevices@test.local', password: 'Test-password-123' });
  const phone = await call('POST', '/api/auth/login', { email: 'twodevices@test.local', password: 'Test-password-123' }, null, 'Mozilla/5.0 (iPhone; Mobile)');
  assert.equal(pc.status, 200); assert.equal(phone.status, 200);
  assert.equal((await call('GET', '/api/auth/me', undefined, phone.cookie, 'Mozilla/5.0 (iPhone; Mobile)')).status, 200);
  const ch = await call('POST', '/api/auth/change-password', { currentPassword: 'Test-password-123', newPassword: 'Brand-new-pass-456' }, pc.cookie);
  assert.equal(ch.status, 200, JSON.stringify(ch.json));
  assert.equal((await call('GET', '/api/auth/me', undefined, pc.cookie)).status, 200, 'this device stays signed in');
  assert.equal((await call('GET', '/api/auth/me', undefined, phone.cookie, 'Mozilla/5.0 (iPhone; Mobile)')).status, 401, 'other device signed out');
});

test('fix97: a student stays signed in while visiting; only 30 days with no visit end the session', async () => {
  const login = await call('POST', '/api/auth/login', { email: 'learner@test.local', password: 'Test-password-123' });
  assert.equal(login.status, 200);
  const uid = "(SELECT id FROM users WHERE email = 'learner@test.local')";
  // signed in long ago but visiting regularly: still signed in
  ctx.db.prepare(`UPDATE sessions SET created_at = datetime('now', '-200 days') WHERE user_id = ${uid}`).run();
  assert.equal((await call('GET', '/api/auth/me', undefined, login.cookie)).status, 200);
  // 29 days with no visit: still signed in, and the visit gives 30 new days
  ctx.db.prepare(`UPDATE sessions SET expires_at = ? WHERE user_id = ${uid}`).run(new Date(Date.now() + 24 * 3600 * 1000).toISOString());
  assert.equal((await call('GET', '/api/auth/me', undefined, login.cookie)).status, 200);
  const exp = ctx.db.prepare(`SELECT expires_at e FROM sessions WHERE user_id = ${uid} AND revoked_at IS NULL ORDER BY id DESC LIMIT 1`).get().e;
  assert.ok(new Date(exp).getTime() - Date.now() > 29 * 24 * 3600 * 1000, 'pushed 30 days forward');
  // more than 30 days with no visit: signed out
  ctx.db.prepare(`UPDATE sessions SET expires_at = ? WHERE user_id = ${uid}`).run(new Date(Date.now() - 60000).toISOString());
  assert.equal((await call('GET', '/api/auth/me', undefined, login.cookie)).status, 401);
});


test('fix97b: signing in always keeps a 30-day cookie, even if the request says not to remember', async () => {
  const r = await fetch(srv.base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://orbitiraq.com', 'X-Forwarded-For': '10.8.8.1' }, body: JSON.stringify({ email: 'learner@test.local', password: 'Test-password-123', rememberMe: false }) });
  assert.equal(r.status, 200);
  const sc = (r.headers.getSetCookie ? r.headers.getSetCookie() : []).find((c) => c.startsWith('orbit_session='));
  assert.ok(sc && /Max-Age=2592000/i.test(sc), sc);
});

test('fix98: a second phone signs the first phone out and tells it why; a computer stays signed in', async () => {
  const A = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Mobile', B = 'Mozilla/5.0 (Linux; Android 14) Mobile', PC = 'Mozilla/5.0 (Windows NT 10.0)';
  const login = (ua) => call('POST', '/api/auth/login', { email: 'learner@test.local', password: 'Test-password-123' }, undefined, ua);
  const pc = await login(PC), p1 = await login(A);
  assert.equal((await call('GET', '/api/auth/me', undefined, p1.cookie, A)).status, 200);
  const p2 = await login(B);
  assert.equal((await call('GET', '/api/auth/me', undefined, p2.cookie, B)).status, 200);
  const first = await call('GET', '/api/auth/me', undefined, p1.cookie, A);
  assert.equal(first.status, 401);
  assert.equal(first.json.error, 'signed_in_elsewhere');
  assert.equal((await call('GET', '/api/auth/me', undefined, pc.cookie, PC)).status, 200, 'the computer stays');
});

test('fix112: a browser with an older browser-only cookie (no orbit_p mark) gets a 30-day cookie on its next visit', async () => {
  const r = await fetch(srv.base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://orbitiraq.com', 'X-Forwarded-For': '10.8.8.2' }, body: JSON.stringify({ email: 'learner@test.local', password: 'Test-password-123' }) });
  const all = r.headers.getSetCookie ? r.headers.getSetCookie() : [];
  assert.ok(all.some((c) => /^orbit_p=1/.test(c) && /Max-Age=2592000/i.test(c)), 'sign-in sets the mark');
  const session = all.find((c) => c.startsWith('orbit_session=')).split(';')[0];
  // the old browser sends only the session cookie (no mark), as before the 30-day rule
  const v = await fetch(srv.base + '/api/auth/me', { headers: { Cookie: session, Origin: 'https://orbitiraq.com' } });
  assert.equal(v.status, 200);
  const back = v.headers.getSetCookie ? v.headers.getSetCookie() : [];
  assert.ok(back.some((c) => c.startsWith('orbit_session=') && /Max-Age=2592000/i.test(c)), 'session cookie renewed as a 30-day cookie');
  assert.ok(back.some((c) => /^orbit_p=1/.test(c)), 'mark set');
  // with the mark, a normal visit writes nothing
  const w = await fetch(srv.base + '/api/auth/me', { headers: { Cookie: session + '; orbit_p=1', Origin: 'https://orbitiraq.com' } });
  assert.equal(w.status, 200);
  assert.ok(!(w.headers.getSetCookie ? w.headers.getSetCookie() : []).some((c) => c.startsWith('orbit_session=')), 'no rewrite on every visit');
});
