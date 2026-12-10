// Review medium items: M-e avatars, M-f quiz retries, M-g conversation status, M-j expected IQD,
// M-o paged admin lists, M-p money records kept.
// Run: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const { freshDb, addUser, insert, startServer } = require('./helpers');

let srv, ctx, db, ids = {};
async function call(method, p, body, cookie) {
  const headers = { Origin: 'https://orbitiraq.com', 'X-Forwarded-For': '10.6.' + Math.floor(Math.random() * 250) + '.' + Math.floor(Math.random() * 250) };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  const r = await fetch(srv.base + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  let json = null; try { json = await r.json(); } catch (e) {}
  return { status: r.status, json, cookie: (r.headers.getSetCookie ? r.headers.getSetCookie() : []).map((c) => c.split(';')[0]).join('; ') };
}
const login = async (email) => (await call('POST', '/api/auth/login', { email, password: 'Test-password-123' })).cookie;

test.before(async () => {
  ctx = freshDb(); db = ctx.db;
  ids.client = addUser(db, { email: 'client6@test.local' });
  ids.expert = addUser(db, { email: 'expert6@test.local' });
  ids.other = addUser(db, { email: 'other6@test.local' });
  ids.conv = insert(db, 'expert_conversations', { client_user_id: ids.client, expert_user_id: ids.expert, status: 'open' });
  ids.course = insert(db, 'courses', { title_ar: 'c', title_en: 'c', slug: 'm-course', status: 'active', price_cents: 1000, currency: 'USD' });
  ids.lec = insert(db, 'lectures', { course_id: ids.course, title_ar: 'l', title_en: 'l', video_url: 'x', published: 1, required_watch_percent: 0, duration_seconds: 100 });
  insert(db, 'video_progress', { user_id: ids.client, lecture_id: ids.lec, course_id: ids.course, watched_seconds: 100 });
  insert(db, 'subscriptions', { user_id: ids.client, course_id: ids.course, status: 'active', price_paid_cents: 1000 });
  ids.quiz = insert(db, 'lesson_quizzes', { lecture_id: ids.lec, passing_percent: 100, questions_per_attempt: 1, active: 1 });
  insert(db, 'lesson_quiz_questions', { quiz_id: ids.quiz, question_ar: 'q', question_en: 'q', choices_json: '["a","b"]', correct_index: 1, explanation_ar: 'لأن', active: 1 });
  db.prepare('INSERT INTO orbit_exchange_rates (iqd_per_usd) VALUES (1310)').run();
  db.close();
  srv = await startServer(ctx.file);
  db = new Database(ctx.file);
});
test.after(async () => { if (srv) await srv.stop(); });

test('M-g: only the expert marks an agreement, and a closed conversation stays closed', async () => {
  const c = await login('client6@test.local'); const e = await login('expert6@test.local');
  const p = `/api/expert-conversations/conversations/${ids.conv}/status`;
  assert.equal((await call('PATCH', p, { status: 'negotiating' }, c)).status, 200);
  assert.equal((await call('PATCH', p, { status: 'agreed' }, c)).status, 409, 'client cannot mark agreed');
  assert.equal((await call('PATCH', p, { status: 'agreed' }, e)).status, 200);
  assert.equal((await call('PATCH', p, { status: 'closed' }, c)).status, 200);
  assert.equal((await call('PATCH', p, { status: 'open' }, e)).status, 409, 'closed cannot be reopened by a participant');
});

test('M-e: a user cannot point their profile at someone else\'s picture', async () => {
  const o = await login('other6@test.local');
  await call('PATCH', '/api/account-center/profile', { avatarUrl: `/uploads/avatars/user-${ids.client}-123-abc.jpg` }, o);
  const row = db.prepare('SELECT avatar_url FROM users WHERE id = ?').get(ids.other);
  assert.ok(!row.avatar_url, 'someone else\'s picture was not accepted');
});

test('M-f: a failed lesson quiz hides the right answers and needs a pause before retrying', async () => {
  const c = await login('client6@test.local');
  const start = await call('POST', `/api/lms/lectures/${ids.lec}/quiz/start`, {}, c);
  assert.equal(start.status, 200, JSON.stringify(start.json));
  const q = start.json.questions[0];
  const fin = await call('POST', `/api/lms/quiz-attempts/${start.json.attempt.id}/finish`, { answers: { [q.id]: 0 } }, c);
  assert.equal(fin.json.passed, false);
  assert.deepEqual(fin.json.results, [], 'no right/wrong per question after failing');
  const again = await call('POST', `/api/lms/lectures/${ids.lec}/quiz/start`, {}, c);
  assert.equal(again.status, 429);
});

test('M-j: the server records the dinar amount to transfer', () => {
  process.env.DB_PATH = ctx.file;
  const { expectedIqd } = require('../src/utils/iqdAmount');
  const r = expectedIqd(1000, 'USD');
  assert.equal(r.iqd_rate, 1310);
  assert.equal(r.expected_iqd, 13250, '10 USD x 1310 = 13100, rounded up to 250');
});

test('M-o: admin lists accept limit/offset (paged)', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'src', 'routes', 'admin.js'), 'utf8');
  assert.match(src, /FROM users ORDER BY created_at DESC LIMIT \? OFFSET \?/);
});

test('M-p: a user with money records cannot be hard-deleted', () => {
  assert.throws(() => db.prepare('DELETE FROM users WHERE id = ?').run(ids.client), /user_has_financial_records/);
});
