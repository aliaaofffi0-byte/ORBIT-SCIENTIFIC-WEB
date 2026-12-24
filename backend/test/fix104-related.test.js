// fix104: a course page lists other courses of the same specialty first, with chapters and quizzes on lectures.
const test = require('node:test');
const assert = require('node:assert/strict');
const { freshDb, insert, startServer } = require('./helpers');

let srv, ctx;
test.before(async () => {
  ctx = freshDb(); const d = ctx.db;
  const a = insert(d, 'courses', { slug: 'bio-1', status: 'active', price_cents: 100, category: 'bio' });
  insert(d, 'courses', { slug: 'bio-2', status: 'active', price_cents: 200, category: 'bio' });
  insert(d, 'courses', { slug: 'path-1', status: 'active', price_cents: 300, category: 'path' });
  insert(d, 'courses', { slug: 'bio-off', status: 'draft', price_cents: 300, category: 'bio' });
  const l = insert(d, 'lectures', { course_id: a, title_ar: 'l1', title_en: 'l1', sort_order: 1, published: 1, module_title_ar: 'ch1' });
  insert(d, 'lesson_quizzes', { lecture_id: l, title_ar: 'q', title_en: 'q', active: 1 });
  d.close();
  srv = await startServer(ctx.file);
});
test.after(async () => { if (srv) await srv.stop(); });

test('same specialty first, drafts never, others only to fill up to 3', async () => {
  const r = await fetch(srv.base + '/api/courses/bio-1'); const j = await r.json();
  assert.equal(r.status, 200);
  assert.deepEqual(j.related.map((x) => x.slug), ['bio-2', 'path-1']);
  assert.equal(j.related[0].other_specialty, undefined); assert.equal(j.related[1].other_specialty, true);
  assert.equal(j.lectures[0].module_title_ar, 'ch1'); assert.equal(j.lectures[0].has_quiz, true);
});
