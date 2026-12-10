// Review H5, H6, H7, M-h: Apple sandbox in production, competition prize and timer,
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

test('H5: production accepts only App Store (not Sandbox) purchases unless allowed', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'services', 'appleIapVerification.js'), 'utf8');
  assert.match(src, /ORBIT_APPLE_NO_SANDBOX_IN_PROD_V1/);
  assert.match(src, /process\.env\.NODE_ENV !== 'production' \|\| process\.env\.ORBIT_APPLE_ALLOW_SANDBOX === '1'/);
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

test('M-h: a session older than 30 days is refused even if it was kept active', async () => {
  const login = await call('POST', '/api/auth/login', { email: 'learner@test.local', password: 'Test-password-123' });
  assert.equal(login.status, 200);
  ctx.db.prepare("UPDATE sessions SET created_at = datetime('now', '-31 days') WHERE user_id = (SELECT id FROM users WHERE email = 'learner@test.local')").run();
  assert.equal((await call('GET', '/api/auth/me', undefined, login.cookie)).status, 401);
});
