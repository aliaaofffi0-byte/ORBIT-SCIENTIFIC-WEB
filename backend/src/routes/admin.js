const express = require('express');
const db = require('../db/connection');
const { requireAdmin } = require('../middleware/auth');
const { uploadProof } = require('../middleware/upload');
const { logAction } = require('../utils/audit');
const { approveSubscription, rejectSubscription } = require('../utils/subscriptionService');
const { approveMembership, rejectMembership } = require('../utils/membershipService');
const { setSetting, getSetting } = require('../utils/settings');
const walletEngine = require('../utils/wallet');

const router = express.Router();
router.use(requireAdmin); // every route below requires an authenticated admin - enforced server-side

// ---- Dashboard stats ----
router.get('/stats', (req, res) => {
  const users = db.prepare('SELECT COUNT(*) c FROM users').get().c;
  const pendingSubs = db.prepare(`SELECT COUNT(*) c FROM subscriptions WHERE status = 'pending'`).get().c;
  const pendingMemberships = db.prepare(`SELECT COUNT(*) c FROM user_memberships WHERE status = 'pending'`).get().c;
  const activeSubs = db.prepare(`SELECT COUNT(*) c FROM subscriptions WHERE status = 'active'`).get().c;
  const activeMemberships = db.prepare(`SELECT COUNT(*) c FROM user_memberships WHERE status = 'active'`).get().c;
  const courses = db.prepare(`SELECT COUNT(*) c FROM courses WHERE status = 'active'`).get().c;
  res.json({
    users, courses,
    pendingRequests: pendingSubs + pendingMemberships,
    activeSubscribers: activeSubs + activeMemberships,
  });
});


// review M-o: big admin lists are paged (?limit=&offset=, default 500, at most 2000) so they cannot grow without bound.
function orbitPage(req) {
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 500, 1), 2000);
  const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);
  return { limit, offset };
}

// ---- Users ----
router.get('/users', (req, res) => {
  const pg = orbitPage(req);
  const rows = db.prepare('SELECT id, email, first_name, last_name, phone, role, status, locale, created_at FROM users ORDER BY created_at DESC LIMIT ? OFFSET ?').all(pg.limit, pg.offset);
  res.json({ users: rows });
});

router.patch('/users/:id/status', (req, res) => {
  const { status } = req.body || {};
  if (!['active', 'disabled'].includes(status)) return res.status(400).json({ error: 'invalid_status' });
  db.prepare('UPDATE users SET status = ?, updated_at = datetime(\'now\') WHERE id = ?').run(status, req.params.id);
  logAction({ actorId: req.user.id, action: 'user_status_changed', targetType: 'user', targetId: Number(req.params.id), meta: { status } });
  res.json({ ok: true });
});

router.patch('/users/:id/role', (req, res) => {
  const { role } = req.body || {};
  if (!['user', 'admin'].includes(role)) return res.status(400).json({ error: 'invalid_role' });
  db.prepare('UPDATE users SET role = ?, updated_at = datetime(\'now\') WHERE id = ?').run(role, req.params.id);
  logAction({ actorId: req.user.id, action: 'user_role_changed', targetType: 'user', targetId: Number(req.params.id), meta: { role } });
  res.json({ ok: true });
});

// ---- Subscription requests (course purchases) ----
router.get('/subscriptions', (req, res) => {
  const status = req.query.status;
  let rows;
  if (status) {
    rows = db.prepare(`
      SELECT s.*, u.email, u.first_name, u.last_name, c.title_ar, c.title_en
      FROM subscriptions s JOIN users u ON u.id = s.user_id JOIN courses c ON c.id = s.course_id
      WHERE s.status = ? ORDER BY s.created_at DESC LIMIT ? OFFSET ?
    `).all(status, orbitPage(req).limit, orbitPage(req).offset);
  } else {
    rows = db.prepare(`
      SELECT s.*, u.email, u.first_name, u.last_name, c.title_ar, c.title_en
      FROM subscriptions s JOIN users u ON u.id = s.user_id JOIN courses c ON c.id = s.course_id
      ORDER BY s.created_at DESC LIMIT ? OFFSET ?
    `).all(orbitPage(req).limit, orbitPage(req).offset);
  }
  res.json({ subscriptions: rows });
});

router.post('/subscriptions/:id/approve', (req, res) => {
  try {
    const sub = approveSubscription(Number(req.params.id), req.user.id);
    res.json({ subscription: sub });
  } catch (e) {
    res.status(e.code === 'NOT_FOUND' ? 404 : e.code === 'CONFLICT' ? 409 : 500).json({ error: e.code || 'server_error' });
  }
});

router.post('/subscriptions/:id/reject', (req, res) => {
  try {
    const sub = rejectSubscription(Number(req.params.id), req.user.id, req.body ? req.body.reason : null);
    res.json({ subscription: sub });
  } catch (e) {
    res.status(e.code === 'NOT_FOUND' ? 404 : e.code === 'CONFLICT' ? 409 : 500).json({ error: e.code || 'server_error' });
  }
});

// ---- Membership requests ----
router.get('/memberships', (req, res) => {
  const status = req.query.status;
  const base = `
    SELECT um.*, u.email, u.first_name, u.last_name, mt.code AS tier_code, mt.name_ar, mt.name_en
    FROM user_memberships um JOIN users u ON u.id = um.user_id JOIN membership_tiers mt ON mt.id = um.tier_id
  `;
  const rows = status
    ? db.prepare(base + ' WHERE um.status = ? ORDER BY um.created_at DESC').all(status)
    : db.prepare(base + ' ORDER BY um.created_at DESC').all();
  res.json({ memberships: rows });
});

router.post('/memberships/:id/approve', (req, res) => {
  try {
    const um = approveMembership(Number(req.params.id), req.user.id);
    res.json({ membership: um });
  } catch (e) {
    res.status(e.code === 'NOT_FOUND' ? 404 : e.code === 'CONFLICT' ? 409 : 500).json({ error: e.code || 'server_error' });
  }
});

router.post('/memberships/:id/reject', (req, res) => {
  try {
    const um = rejectMembership(Number(req.params.id), req.user.id, req.body ? req.body.reason : null);
    res.json({ membership: um });
  } catch (e) {
    res.status(e.code === 'NOT_FOUND' ? 404 : e.code === 'CONFLICT' ? 409 : 500).json({ error: e.code || 'server_error' });
  }
});

// ---- Membership tier configuration (dynamic, not hard-coded) ----
router.patch('/membership-tiers/:id', (req, res) => {
  const fields = ['name_ar', 'name_en', 'monthly_price_cents', 'discount_percent', 'open_access_level',
    'includes_consultations', 'includes_trips', 'trip_tier', 'all_courses_open', 'referral_enabled', 'referral_percent'];
  const updates = [];
  const values = [];
  for (const f of fields) {
    if (req.body[f] !== undefined) { updates.push(`${f} = ?`); values.push(req.body[f]); }
  }
  if (updates.length === 0) return res.status(400).json({ error: 'no_fields' });
  values.push(req.params.id);
  db.prepare(`UPDATE membership_tiers SET ${updates.join(', ')} WHERE id = ?`).run(...values);
  logAction({ actorId: req.user.id, action: 'membership_tier_updated', targetType: 'membership_tier', targetId: Number(req.params.id), meta: req.body });
  res.json({ ok: true });
});

// ---- Instructors ----
router.post('/instructors', (req, res) => {
  const { name, bio, photo_url, specialty_tag, sort_order } = req.body || {};
  if (!name) return res.status(400).json({ error: 'missing_name' });
  const info = db.prepare('INSERT INTO instructors (name, bio, photo_url, specialty_tag, sort_order) VALUES (?, ?, ?, ?, ?)')
    .run(name, bio || null, photo_url || null, specialty_tag || null, sort_order || 0);
  logAction({ actorId: req.user.id, action: 'instructor_created', targetType: 'instructor', targetId: info.lastInsertRowid });
  res.status(201).json({ id: info.lastInsertRowid });
});

router.patch('/instructors/:id', (req, res) => {
  const fields = ['name', 'bio', 'photo_url', 'specialty_tag', 'sort_order'];
  const updates = []; const values = [];
  for (const f of fields) if (req.body[f] !== undefined) { updates.push(`${f} = ?`); values.push(req.body[f]); }
  if (updates.length === 0) return res.status(400).json({ error: 'no_fields' });
  values.push(req.params.id);
  db.prepare(`UPDATE instructors SET ${updates.join(', ')} WHERE id = ?`).run(...values);
  logAction({ actorId: req.user.id, action: 'instructor_updated', targetType: 'instructor', targetId: Number(req.params.id) });
  res.json({ ok: true });
});

// ---- Courses (full CRUD) ----
router.get('/courses', (req, res) => {
  const rows = db.prepare('SELECT * FROM courses ORDER BY sort_order ASC, id ASC').all();
  res.json({ courses: rows });
});

router.post('/courses', (req, res) => {
  const { title_ar, title_en, slug, description_ar, description_en, price_cents, currency, free_seconds, instructor_id, category, status, cover_image_url, apple_product_id, sort_order } = req.body || {};
  if (!title_ar || !title_en || !slug) return res.status(400).json({ error: 'missing_fields' });

  const appleProductId =
    String(apple_product_id || '').trim() || null;

  if (
    appleProductId &&
    !/^com\.orbitiraq\.orbitscientific\.course\.[A-Za-z0-9._-]+$/.test(appleProductId)
  ) {
    return res.status(400).json({
      error: 'invalid_apple_product_id',
      message: 'Apple Product ID غير صالح'
    });
  }

  if (
    appleProductId &&
    db.prepare(
      'SELECT id FROM courses WHERE apple_product_id=? LIMIT 1'
    ).get(appleProductId)
  ) {
    return res.status(409).json({
      error: 'apple_product_id_exists',
      message: 'Apple Product ID مستخدم لكورس آخر'
    });
  }

  const info = db.prepare(`
    INSERT INTO courses (title_ar, title_en, slug, description_ar, description_en, price_cents, currency, free_seconds, instructor_id, category, status, cover_image_url, apple_product_id, sort_order)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(title_ar, title_en, slug, description_ar || null, description_en || null, price_cents || 0, currency || 'USD', free_seconds || 600, instructor_id || null, category || null, status || 'draft', cover_image_url || null, appleProductId, sort_order || 0);
  logAction({ actorId: req.user.id, action: 'course_created', targetType: 'course', targetId: info.lastInsertRowid });
  res.status(201).json({ id: info.lastInsertRowid });
});

router.patch('/courses/:id', (req, res) => {
  const fields = ['title_ar', 'title_en', 'slug', 'description_ar', 'description_en', 'price_cents', 'currency', 'free_seconds', 'instructor_id', 'category', 'status', 'cover_image_url', 'apple_product_id', 'sort_order'];
  const updates = []; const values = [];

  for (const f of fields) {
    if (req.body[f] === undefined) continue;

    let value = req.body[f];

    if (f === 'apple_product_id') {
      value = String(value || '').trim() || null;

      if (
        value &&
        !/^com\.orbitiraq\.orbitscientific\.course\.[A-Za-z0-9._-]+$/.test(value)
      ) {
        return res.status(400).json({
          error: 'invalid_apple_product_id',
          message: 'Apple Product ID غير صالح'
        });
      }

      if (value) {
        const other = db.prepare(
          'SELECT id FROM courses WHERE apple_product_id=? AND id<>? LIMIT 1'
        ).get(value, req.params.id);

        if (other) {
          return res.status(409).json({
            error: 'apple_product_id_exists',
            message: 'Apple Product ID مستخدم لكورس آخر'
          });
        }
      }
    }

    updates.push(`${f} = ?`);
    values.push(value);
  }
  if (updates.length === 0) return res.status(400).json({ error: 'no_fields' });
  updates.push("updated_at = datetime('now')");
  values.push(req.params.id);
  db.prepare(`UPDATE courses SET ${updates.join(', ')} WHERE id = ?`).run(...values);
  logAction({ actorId: req.user.id, action: 'course_updated', targetType: 'course', targetId: Number(req.params.id) });
  res.json({ ok: true });
});

// ---- Lectures ----
router.post('/courses/:courseId/lectures', (req, res) => {
  const { title_ar, title_en, video_url, sort_order, duration_seconds } = req.body || {};
  if (!title_ar || !title_en || !video_url) return res.status(400).json({ error: 'missing_fields' });
  const info = db.prepare(`
    INSERT INTO lectures (course_id, title_ar, title_en, video_url, sort_order, duration_seconds)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(req.params.courseId, title_ar, title_en, video_url, sort_order || 0, duration_seconds || 0);
  logAction({ actorId: req.user.id, action: 'lecture_created', targetType: 'lecture', targetId: info.lastInsertRowid, meta: { courseId: req.params.courseId } });
  res.status(201).json({ id: info.lastInsertRowid });
});

router.delete('/lectures/:id', (req, res) => {
  // review H7: same archived delete as /api/content/admin/lessons/:id
  try {
    const r = require('../utils/lessonArchive').archiveAndDeleteLesson(Number(req.params.id), req.user.id);
    logAction({ actorId: req.user.id, action: 'lecture_deleted', targetType: 'lecture', targetId: Number(req.params.id), meta: { related_rows: r.related, archived: true } });
    res.json({ ok: true, archived: true });
  } catch (e) {
    if (e.code === 'not_found') return res.status(404).json({ error: 'not_found' });
    if (e.code === 'blocked') return res.status(409).json({ error: 'lesson_in_use', tables: e.tables });
    throw e;
  }
});

// ---- Articles (scientific journal) ----
router.post('/articles', (req, res) => {
  const { title, category, summary, source, publish_year, external_link } = req.body || {};
  if (!title) return res.status(400).json({ error: 'missing_title' });
  const info = db.prepare(`
    INSERT INTO articles (title, category, summary, source, publish_year, external_link, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(title, category || null, summary || null, source || null, publish_year || null, external_link || null, req.user.id);
  logAction({ actorId: req.user.id, action: 'article_published', targetType: 'article', targetId: info.lastInsertRowid });
  res.status(201).json({ id: info.lastInsertRowid });
});

router.delete('/articles/:id', (req, res) => {
  db.prepare('DELETE FROM articles WHERE id = ?').run(req.params.id);
  logAction({ actorId: req.user.id, action: 'article_deleted', targetType: 'article', targetId: Number(req.params.id) });
  res.json({ ok: true });
});

// ---- Question bank (for competitions) ----
router.get('/question-bank', (req, res) => {
  res.json({ questions: db.prepare('SELECT * FROM question_bank ORDER BY created_at DESC').all() });
});

router.post('/question-bank', (req, res) => {
  const { question_text_ar, question_text_en, choices, correct_index, category } = req.body || {};
  if (!question_text_ar || !question_text_en || !Array.isArray(choices) || choices.length < 2) {
    return res.status(400).json({ error: 'invalid_input', message: 'يجب توفير نص السؤال وخيارين على الأقل' });
  }
  if (typeof correct_index !== 'number' || correct_index < 0 || correct_index >= choices.length) {
    return res.status(400).json({ error: 'invalid_correct_index' });
  }
  const info = db.prepare(`
    INSERT INTO question_bank (question_text_ar, question_text_en, choices_json, correct_index, category)
    VALUES (?, ?, ?, ?, ?)
  `).run(question_text_ar, question_text_en, JSON.stringify(choices), correct_index, category || null);
  logAction({ actorId: req.user.id, action: 'question_bank_item_created', targetType: 'question_bank', targetId: info.lastInsertRowid });
  res.status(201).json({ id: info.lastInsertRowid });
});

router.delete('/question-bank/:id', (req, res) => {
  db.prepare('UPDATE question_bank SET active = 0 WHERE id = ?').run(req.params.id);
  logAction({ actorId: req.user.id, action: 'question_bank_item_deactivated', targetType: 'question_bank', targetId: Number(req.params.id) });
  res.json({ ok: true });
});

// ---- Competitions overview ----
router.get('/competitions', (req, res) => {
  const rows = db.prepare(`
    SELECT c.*, u.email, u.first_name, u.last_name
    FROM competitions c JOIN users u ON u.id = c.user_id
    ORDER BY c.opened_at DESC
  `).all();
  res.json({ competitions: rows });
});

// ---- Audit log viewer ----
router.get('/audit-logs', (req, res) => {
  const rows = db.prepare(`
    SELECT al.*, u.email AS actor_email
    FROM audit_logs al LEFT JOIN users u ON u.id = al.actor_id
    ORDER BY al.created_at DESC LIMIT 500
  `).all();
  res.json({ logs: rows });
});

// ---- Dynamic settings ----
router.get('/settings/:key', (req, res) => {
  res.json({ key: req.params.key, value: getSetting(req.params.key) });
});
router.put('/settings/:key', (req, res) => {
  const { value } = req.body || {};
  setSetting(req.params.key, value);
  logAction({ actorId: req.user.id, action: 'setting_updated', targetType: 'setting', targetId: null, meta: { key: req.params.key, value } });
  res.json({ ok: true });
});

// ---- Exams (one per course) ----
router.get('/courses/:courseId/exam', (req, res) => {
  const exam = db.prepare('SELECT * FROM exams WHERE course_id = ?').get(req.params.courseId);
  if (!exam) return res.json({ exam: null, questions: [] });
  const questions = db.prepare('SELECT * FROM exam_questions WHERE exam_id = ? ORDER BY sort_order ASC').all(exam.id);
  res.json({ exam, questions });
});

router.post('/courses/:courseId/exam', (req, res) => {
  const { title_ar, title_en, passing_score_percent, time_limit_seconds, status } = req.body || {};
  if (!title_ar || !title_en) return res.status(400).json({ error: 'missing_fields' });
  const existing = db.prepare('SELECT id FROM exams WHERE course_id = ?').get(req.params.courseId);
  if (existing) return res.status(409).json({ error: 'exam_exists', message: 'يوجد اختبار مسبقًا لهذا الكورس - استخدم التعديل بدل الإنشاء' });
  const info = db.prepare(`
    INSERT INTO exams (course_id, title_ar, title_en, passing_score_percent, time_limit_seconds, status)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(req.params.courseId, title_ar, title_en, passing_score_percent || 70, time_limit_seconds || 1800, status === 'active' ? 'active' : 'draft');
  logAction({ actorId: req.user.id, action: 'exam_created', targetType: 'exam', targetId: info.lastInsertRowid, meta: { courseId: req.params.courseId } });
  res.status(201).json({ id: info.lastInsertRowid });
});

router.patch('/exams/:id', (req, res) => {
  const fields = ['title_ar', 'title_en', 'passing_score_percent', 'time_limit_seconds', 'status'];
  const updates = []; const values = [];
  for (const f of fields) if (req.body[f] !== undefined) { updates.push(`${f} = ?`); values.push(req.body[f]); }
  if (updates.length === 0) return res.status(400).json({ error: 'no_fields' });
  values.push(req.params.id);
  db.prepare(`UPDATE exams SET ${updates.join(', ')} WHERE id = ?`).run(...values);
  logAction({ actorId: req.user.id, action: 'exam_updated', targetType: 'exam', targetId: Number(req.params.id) });
  res.json({ ok: true });
});

router.post('/exams/:id/questions', (req, res) => {
  const { question_text_ar, question_text_en, choices, correct_index, sort_order } = req.body || {};
  if (!question_text_ar || !question_text_en || !Array.isArray(choices) || choices.length < 2) {
    return res.status(400).json({ error: 'invalid_input' });
  }
  if (typeof correct_index !== 'number' || correct_index < 0 || correct_index >= choices.length) {
    return res.status(400).json({ error: 'invalid_correct_index' });
  }
  const info = db.prepare(`
    INSERT INTO exam_questions (exam_id, question_text_ar, question_text_en, choices_json, correct_index, sort_order)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(req.params.id, question_text_ar, question_text_en, JSON.stringify(choices), correct_index, sort_order || 0);
  logAction({ actorId: req.user.id, action: 'exam_question_added', targetType: 'exam_question', targetId: info.lastInsertRowid });
  res.status(201).json({ id: info.lastInsertRowid });
});

router.delete('/exam-questions/:id', (req, res) => {
  db.prepare('DELETE FROM exam_questions WHERE id = ?').run(req.params.id);
  logAction({ actorId: req.user.id, action: 'exam_question_deleted', targetType: 'exam_question', targetId: Number(req.params.id) });
  res.json({ ok: true });
});

// ---- Certificates overview ----
router.get('/certificates', (req, res) => {
  const rows = db.prepare(`
    SELECT cert.*, u.email, u.first_name, u.last_name, c.title_ar, c.title_en
    FROM certificates cert JOIN users u ON u.id = cert.user_id JOIN courses c ON c.id = cert.course_id
    ORDER BY cert.issued_at DESC
  `).all();
  res.json({ certificates: rows });
});

// ---- Career Hub: tag a course with career categories ----
router.get('/courses/:id/career-categories', (req, res) => {
  const rows = db.prepare('SELECT category FROM course_career_categories WHERE course_id = ?').all(req.params.id);
  res.json({ categories: rows.map(r => r.category) });
});

router.put('/courses/:id/career-categories', (req, res) => {
  const { categories } = req.body || {};
  if (!Array.isArray(categories)) return res.status(400).json({ error: 'invalid_input' });
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM course_career_categories WHERE course_id = ?').run(req.params.id);
    const insert = db.prepare('INSERT INTO course_career_categories (course_id, category) VALUES (?, ?)');
    categories.forEach(cat => insert.run(req.params.id, cat));
  });
  tx();
  logAction({ actorId: req.user.id, action: 'course_career_categories_updated', targetType: 'course', targetId: Number(req.params.id), meta: { categories } });
  res.json({ ok: true });
});

// ---- Career Hub: jobs CRUD ----
router.get('/jobs', (req, res) => {
  const rows = db.prepare(`
    SELECT j.*, c.title_ar AS related_course_title_ar,
      (SELECT COUNT(*) FROM job_applications ja WHERE ja.job_id = j.id) AS application_count
    FROM jobs j LEFT JOIN courses c ON c.id = j.related_course_id
    ORDER BY j.created_at DESC
  `).all();
  res.json({ jobs: rows });
});

router.post('/jobs', (req, res) => {
  const { title_ar, title_en, company_name, category, related_course_id, location, employment_type,
    description_ar, description_en, apply_url, status, featured, application_deadline } = req.body || {};
  if (!title_ar || !title_en || !company_name || !category) return res.status(400).json({ error: 'missing_fields' });
  const info = db.prepare(`
    INSERT INTO jobs (title_ar, title_en, company_name, category, related_course_id, location, employment_type,
      description_ar, description_en, apply_url, status, featured, application_deadline, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(title_ar, title_en, company_name, category, related_course_id || null, location || null,
    employment_type || 'full_time', description_ar || null, description_en || null, apply_url || null,
    status === 'published' ? 'published' : 'hidden', featured ? 1 : 0, application_deadline || null, req.user.id);
  logAction({ actorId: req.user.id, action: 'job_created', targetType: 'job', targetId: info.lastInsertRowid });
  res.status(201).json({ id: info.lastInsertRowid });
});

router.patch('/jobs/:id', (req, res) => {
  const fields = ['title_ar', 'title_en', 'company_name', 'category', 'related_course_id', 'location',
    'employment_type', 'description_ar', 'description_en', 'apply_url', 'status', 'featured', 'application_deadline'];
  const updates = []; const values = [];
  for (const f of fields) if (req.body[f] !== undefined) { updates.push(`${f} = ?`); values.push(req.body[f]); }
  if (updates.length === 0) return res.status(400).json({ error: 'no_fields' });
  values.push(req.params.id);
  db.prepare(`UPDATE jobs SET ${updates.join(', ')} WHERE id = ?`).run(...values);
  logAction({ actorId: req.user.id, action: 'job_updated', targetType: 'job', targetId: Number(req.params.id) });
  res.json({ ok: true });
});

router.delete('/jobs/:id', (req, res) => {
  db.prepare('DELETE FROM jobs WHERE id = ?').run(req.params.id);
  logAction({ actorId: req.user.id, action: 'job_deleted', targetType: 'job', targetId: Number(req.params.id) });
  res.json({ ok: true });
});

router.get('/jobs/:id/applications', (req, res) => {
  const rows = db.prepare(`
    SELECT ja.*, u.first_name, u.last_name, u.email
    FROM job_applications ja JOIN users u ON u.id = ja.user_id
    WHERE ja.job_id = ? ORDER BY ja.applied_at DESC
  `).all(req.params.id);
  res.json({ applications: rows });
});


// ---- Withdrawal requests (admin) ----
router.get('/withdrawals', (req, res) => {
  const status = req.query.status;
  const base = `
    SELECT w.*, u.email, u.first_name, u.last_name
    FROM withdrawal_requests w JOIN users u ON u.id = w.user_id
  `;
  const rows = status
    ? db.prepare(base + ' WHERE w.status = ? ORDER BY w.requested_at DESC').all(status)
    : db.prepare(base + ' ORDER BY w.requested_at DESC').all();
  res.json({ withdrawals: rows });
});
router.post('/withdrawals/:id/complete', (req, res) => {
  try {
    const w = walletEngine.completeWithdrawal(Number(req.params.id), req.user.id);
    res.json({ withdrawal: w });
  } catch (e) {
    res.status(e.code === 'NOT_FOUND' ? 404 : 400).json({ error: e.code || 'error' });
  }
});
router.post('/withdrawals/:id/reject', (req, res) => {
  try {
    const w = walletEngine.rejectWithdrawal(Number(req.params.id), req.user.id, req.body ? req.body.reason : null);
    res.json({ withdrawal: w });
  } catch (e) {
    res.status(e.code === 'NOT_FOUND' ? 404 : 400).json({ error: e.code || 'error' });
  }
});

// ---- Send notification to a partner ----
router.post('/notifications', (req, res) => {
  const { userId, title, message } = req.body || {};
  if (!userId || !title || !message) return res.status(400).json({ error: 'missing_fields' });
  const info = db.prepare('INSERT INTO notifications (user_id, title, message, sent_by) VALUES (?, ?, ?, ?)').run(userId, title, message, req.user.id);
  logAction({ actorId: req.user.id, action: 'notification_sent', targetType: 'notification', targetId: info.lastInsertRowid, meta: { userId } });
  res.status(201).json({ id: info.lastInsertRowid });
});


// ===== ORBIT INSTRUCTOR PROFILE ADMIN v6.0.0 =====
router.get('/instructor-profiles', (req, res) => {
  const rows = db.prepare(`
    SELECT i.id,i.name,i.name_en,i.photo_url,i.specialty_tag,
           p.bio_ar,p.bio_en,p.specialty_ar,p.specialty_en,p.academic_title_ar,p.academic_title_en,
           p.credentials_ar,p.credentials_en,p.featured_quote_ar,p.featured_quote_en,p.profile_slug
    FROM instructors i LEFT JOIN instructor_profiles p ON p.instructor_id=i.id
    ORDER BY i.sort_order ASC,i.id ASC
  `).all();
  res.json({ instructors: rows });
});

router.patch('/instructors/:id/profile', (req, res) => {
  const id = Number(req.params.id);
  const allowed = [
    'bio_ar','bio_en','specialty_ar','specialty_en','academic_title_ar','academic_title_en',
    'credentials_ar','credentials_en','featured_quote_ar','featured_quote_en','profile_slug'
  ];
  const current = db.prepare('SELECT instructor_id FROM instructor_profiles WHERE instructor_id=?').get(id);
  if (!current) db.prepare('INSERT INTO instructor_profiles(instructor_id) VALUES(?)').run(id);

  const updates=[]; const values=[];
  for (const f of allowed) {
    if (req.body?.[f] !== undefined) { updates.push(`${f}=?`); values.push(req.body[f] || null); }
  }
  if (req.body?.name_en !== undefined) {
    db.prepare('UPDATE instructors SET name_en=? WHERE id=?').run(req.body.name_en || null,id);
  }
  if (!updates.length && req.body?.name_en === undefined) return res.status(400).json({ error:'no_fields' });
  if (updates.length) {
    updates.push("updated_at=datetime('now')");
    values.push(id);
    db.prepare(`UPDATE instructor_profiles SET ${updates.join(',')} WHERE instructor_id=?`).run(...values);
  }
  logAction({ actorId:req.user.id, action:'instructor_profile_updated', targetType:'instructor', targetId:id });
  res.json({ok:true});
});

router.get('/instructors/:id/articles', (req,res) => {
  const rows=db.prepare('SELECT * FROM instructor_articles WHERE instructor_id=? ORDER BY COALESCE(published_at,created_at) DESC').all(Number(req.params.id));
  res.json({articles:rows});
});

router.post('/instructors/:id/articles', (req,res) => {
  const id=Number(req.params.id);
  const {title_ar,title_en,excerpt_ar,excerpt_en,external_link,cover_image_url,status,published_at}=req.body||{};
  if(!title_ar || !title_en) return res.status(400).json({error:'missing_title'});
  const info=db.prepare(`
    INSERT INTO instructor_articles(instructor_id,title_ar,title_en,excerpt_ar,excerpt_en,external_link,cover_image_url,status,published_at,updated_at)
    VALUES(?,?,?,?,?,?,?,?,?,datetime('now'))
  `).run(id,title_ar,title_en,excerpt_ar||null,excerpt_en||null,external_link||null,cover_image_url||null,
         ['draft','published'].includes(status)?status:'draft',published_at||null);
  logAction({ actorId:req.user.id, action:'instructor_article_created', targetType:'instructor_article', targetId:info.lastInsertRowid });
  res.status(201).json({id:info.lastInsertRowid});
});

router.patch('/instructor-articles/:id', (req,res) => {
  const allowed=['title_ar','title_en','excerpt_ar','excerpt_en','external_link','cover_image_url','status','published_at'];
  const updates=[]; const values=[];
  for(const f of allowed) if(req.body?.[f]!==undefined){updates.push(`${f}=?`);values.push(req.body[f]||null);}
  if(!updates.length) return res.status(400).json({error:'no_fields'});
  updates.push("updated_at=datetime('now')"); values.push(Number(req.params.id));
  db.prepare(`UPDATE instructor_articles SET ${updates.join(',')} WHERE id=?`).run(...values);
  res.json({ok:true});
});

router.delete('/instructor-articles/:id', (req,res) => {
  db.prepare('DELETE FROM instructor_articles WHERE id=?').run(Number(req.params.id));
  res.json({ok:true});
});

router.patch('/course-reviews/:id/status', (req,res) => {
  const status=String(req.body?.status||'');
  if(!['approved','hidden'].includes(status)) return res.status(400).json({error:'invalid_status'});
  db.prepare("UPDATE course_reviews SET status=?,updated_at=datetime('now') WHERE id=?").run(status,Number(req.params.id));
  res.json({ok:true});
});
// ===== END ORBIT INSTRUCTOR PROFILE ADMIN v6.0.0 =====


// ===== ORBIT_INSTRUCTOR_LINK_ADMIN_V1 =====

// List instructor account links.
router.get('/instructor-account-links', (req, res) => {
  const rows = db.prepare(`
    SELECT
      l.id,
      l.user_id,
      l.instructor_id,
      l.status,
      l.created_at,
      l.updated_at,

      u.email,
      u.first_name,
      u.last_name,
      u.status AS user_status,

      i.name AS instructor_name,
      i.name_en AS instructor_name_en

    FROM instructor_user_links l
    JOIN users u ON u.id = l.user_id
    JOIN instructors i ON i.id = l.instructor_id

    ORDER BY i.sort_order, i.id
  `).all();

  res.json({ links: rows });
});

// Link any current or future instructor to an existing user account.
router.post('/instructor-account-links', (req, res) => {
  const userId = Number(req.body?.user_id);
  const instructorId = Number(req.body?.instructor_id);

  if (!Number.isInteger(userId) || userId <= 0 ||
      !Number.isInteger(instructorId) || instructorId <= 0) {
    return res.status(400).json({
      error: 'invalid_input',
      message: 'يجب تحديد حساب المستخدم والمدرب'
    });
  }

  const user = db.prepare(`
    SELECT id,email,first_name,last_name,status
    FROM users
    WHERE id=?
  `).get(userId);

  if (!user) {
    return res.status(404).json({
      error: 'user_not_found',
      message: 'حساب المستخدم غير موجود'
    });
  }

  const instructor = db.prepare(`
    SELECT id,name,name_en
    FROM instructors
    WHERE id=?
  `).get(instructorId);

  if (!instructor) {
    return res.status(404).json({
      error: 'instructor_not_found',
      message: 'المدرب غير موجود'
    });
  }

  const byUser = db.prepare(`
    SELECT * FROM instructor_user_links
    WHERE user_id=?
  `).get(userId);

  if (byUser && Number(byUser.instructor_id) !== instructorId) {
    return res.status(409).json({
      error: 'user_already_linked',
      message: 'هذا الحساب مرتبط بمدرب آخر بالفعل'
    });
  }

  const byInstructor = db.prepare(`
    SELECT * FROM instructor_user_links
    WHERE instructor_id=?
  `).get(instructorId);

  if (byInstructor && Number(byInstructor.user_id) !== userId) {
    return res.status(409).json({
      error: 'instructor_already_linked',
      message: 'هذا المدرب مرتبط بحساب آخر بالفعل'
    });
  }

  db.prepare(`
    INSERT INTO instructor_user_links(
      user_id,
      instructor_id,
      status,
      created_at,
      updated_at
    )
    VALUES(?,?,'active',datetime('now'),datetime('now'))

    ON CONFLICT(user_id)
    DO UPDATE SET
      instructor_id=excluded.instructor_id,
      status='active',
      updated_at=datetime('now')
  `).run(userId, instructorId);

  logAction({
    actorId: req.user.id,
    action: 'instructor_account_linked',
    targetType: 'instructor',
    targetId: instructorId,
    meta: { userId }
  });

  // fix85: shares earned before the account was linked are paid to it now.
  let pendingPaidCents = 0;
  try { pendingPaidCents = require('../utils/instructorEarnings').creditPending(instructorId); } catch (e) { console.error('[instructor pending shares]', e.message); }

  res.json({
    ok: true,
    user,
    instructor,
    pendingPaidCents
  });
});

// Enable or disable instructor dashboard access.
router.patch('/instructor-account-links/:id/status', (req, res) => {
  const id = Number(req.params.id);
  const status = String(req.body?.status || '');

  if (!['active','disabled'].includes(status)) {
    return res.status(400).json({
      error: 'invalid_status'
    });
  }

  const link = db.prepare(`
    SELECT * FROM instructor_user_links
    WHERE id=?
  `).get(id);

  if (!link) {
    return res.status(404).json({
      error: 'not_found'
    });
  }

  db.prepare(`
    UPDATE instructor_user_links
    SET status=?, updated_at=datetime('now')
    WHERE id=?
  `).run(status, id);

  logAction({
    actorId: req.user.id,
    action: status === 'active'
      ? 'instructor_account_enabled'
      : 'instructor_account_disabled',
    targetType: 'instructor',
    targetId: link.instructor_id,
    meta: { userId: link.user_id }
  });

  res.json({ ok: true, status });
});

// Remove a link without deleting the user or instructor.
router.delete('/instructor-account-links/:id', (req, res) => {
  const id = Number(req.params.id);

  const link = db.prepare(`
    SELECT * FROM instructor_user_links
    WHERE id=?
  `).get(id);

  if (!link) {
    return res.status(404).json({
      error: 'not_found'
    });
  }

  db.prepare(`
    DELETE FROM instructor_user_links
    WHERE id=?
  `).run(id);

  logAction({
    actorId: req.user.id,
    action: 'instructor_account_unlinked',
    targetType: 'instructor',
    targetId: link.instructor_id,
    meta: { userId: link.user_id }
  });

  res.json({ ok: true });
});

// ===== END ORBIT_INSTRUCTOR_LINK_ADMIN_V1 =====




// ============================================================
// ORBIT_COURSE_INSTRUCTOR_AUTO_V1
// Called immediately after normal course creation.
// Creates/updates instructor and links course.instructor_id.
// ============================================================

router.post('/instructor-photo-upload',
  require('express').raw({
    type: 'application/octet-stream',
    limit: '8mb'
  }),
  (req,res)=>{

    try{
      if(!req.body || !req.body.length){
        return res.status(400).json({
          error:'empty_image'
        });
      }

      const extRaw =
        String(req.query.ext || 'jpg')
          .toLowerCase()
          .replace(/[^a-z0-9]/g,'');

      const ext =
        ['jpg','jpeg','png','webp'].includes(extRaw)
          ? extRaw
          : 'jpg';

      const fs = require('fs');
      const path = require('path');

      const dir =
        path.join(process.env.PUBLIC_UPLOADS_DIR || '/var/www/html/uploads', 'instructors');

      fs.mkdirSync(dir,{
        recursive:true
      });

      const fileName =
        'instructor-' +
        Date.now() +
        '-' +
        Math.random().toString(36).slice(2,8) +
        '.' +
        ext;

      const image = req.body;

      const jpeg = image.length >= 4 &&
        image[0] === 255 &&
        image[1] === 216 &&
        image[2] === 255;

      const png = image.length >= 8 &&
        image.subarray(0,8).equals(
          Buffer.from([137,80,78,71,13,10,26,10])
        );

      const webp = image.length >= 12 &&
        image.toString('ascii',0,4) === 'RIFF' &&
        image.toString('ascii',8,12) === 'WEBP';

      if (!(
        (['jpg','jpeg'].includes(ext) && jpeg) ||
        (ext === 'png' && png) ||
        (ext === 'webp' && webp)
      )) {
        return res.status(400).json({
          error:'invalid_image_signature'
        });
      }

      const os = require('os');
      const crypto = require('crypto');
      const temp = fs.mkdtempSync(
        path.join(os.tmpdir(),'orbit-photo-')
      );

      try {
        const candidate = path.join(temp,'image');

        fs.writeFileSync(candidate,image,{
          flag:'wx',mode:0o600
        });

        try {
          require('child_process').execFileSync(
            'clamdscan',
            ['--no-summary','--fdpass',candidate],
            {timeout:30000,stdio:'pipe'}
          );
        } catch(err) {
          return res.status(
            err.status === 1 ? 400 : 503
          ).json({
            error:err.status === 1
              ? 'malware_detected'
              : 'file_security_scan_unavailable'
          });
        }

        fs.writeFileSync(
          path.join(dir,fileName),
          image,
          {flag:'wx',mode:0o644}
        );
      } finally {
        fs.rmSync(temp,{recursive:true,force:true});
      }

      return res.json({
        ok:true,
        photo_url:
          '/uploads/instructors/' +
          fileName
      });

    }catch(e){
      console.error('[INSTRUCTOR PHOTO]',e);

      return res.status(500).json({
        error:'photo_upload_failed'
      });
    }
});


router.post('/course-instructor-sync', async (req,res)=>{

  try{
    const dbx =
      require('../db/connection');

    const body =
      req.body || {};

    const slug =
      String(body.course_slug || '').trim();

    const name =
      String(body.name || '').trim();

    const nameEn =
      String(body.name_en || '').trim();


    if(!slug){
      return res.status(400).json({
        error:'course_slug_required'
      });
    }

    if(!name){
      return res.status(400).json({
        error:'instructor_name_required'
      });
    }


    const course =
      dbx.prepare(`
        SELECT id,slug,instructor_id
        FROM courses
        WHERE slug=?
        ORDER BY id DESC
        LIMIT 1
      `).get(slug);


    if(!course){
      return res.status(404).json({
        error:'course_not_found'
      });
    }


    /*
     * Read actual instructor schema.
     * This makes the patch safe even if some profile
     * columns do not exist in an older installation.
     */
    const info =
      dbx.prepare(
        `PRAGMA table_info(instructors)`
      ).all();

    const cols =
      new Set(
        info.map(x=>String(x.name))
      );


    let instructor = null;


    if(cols.has('name')){
      instructor =
        dbx.prepare(`
          SELECT *
          FROM instructors
          WHERE lower(trim(name)) =
                lower(trim(?))
          LIMIT 1
        `).get(name);
    }


    if(
      !instructor &&
      nameEn &&
      cols.has('name_en')
    ){
      instructor =
        dbx.prepare(`
          SELECT *
          FROM instructors
          WHERE lower(trim(name_en)) =
                lower(trim(?))
          LIMIT 1
        `).get(nameEn);
    }


    const values = {
      name,
      name_en:nameEn,

      academic_title_ar:
        String(
          body.academic_title_ar || ''
        ).trim(),

      academic_title_en:
        String(
          body.academic_title_en || ''
        ).trim(),

      profile_specialty_ar:
        String(
          body.profile_specialty_ar || ''
        ).trim(),

      profile_specialty_en:
        String(
          body.profile_specialty_en || ''
        ).trim(),

      profile_bio_ar:
        String(
          body.profile_bio_ar || ''
        ).trim(),

      profile_bio_en:
        String(
          body.profile_bio_en || ''
        ).trim(),

      photo_url:
        String(
          body.photo_url || ''
        ).trim(),

      /*
       * Backward compatible profile fields.
       */
      specialty_tag:
        String(
          body.profile_specialty_ar || ''
        ).trim(),

      bio:
        String(
          body.profile_bio_ar || ''
        ).trim()
    };


    let instructorId;


    if(instructor){

      instructorId =
        Number(instructor.id);

      const sets=[];
      const params=[];


      Object.entries(values)
        .forEach(([key,value])=>{

          if(
            cols.has(key) &&
            value !== ''
          ){
            sets.push(`${key}=?`);
            params.push(value);
          }
        });


      if(sets.length){
        params.push(instructorId);

        dbx.prepare(`
          UPDATE instructors
          SET ${sets.join(',')}
          WHERE id=?
        `).run(...params);
      }

    }else{

      const insertCols=[];
      const placeholders=[];
      const params=[];


      Object.entries(values)
        .forEach(([key,value])=>{

          if(
            cols.has(key) &&
            (
              key === 'name' ||
              value !== ''
            )
          ){
            insertCols.push(key);
            placeholders.push('?');
            params.push(value);
          }
        });


      if(
        !insertCols.includes('name')
      ){
        return res.status(500).json({
          error:'instructor_schema_invalid'
        });
      }


      const result =
        dbx.prepare(`
          INSERT INTO instructors
          (${insertCols.join(',')})
          VALUES
          (${placeholders.join(',')})
        `).run(...params);


      instructorId =
        Number(
          result.lastInsertRowid
        );
    }


    dbx.prepare(`
      UPDATE courses
      SET instructor_id=?
      WHERE id=?
    `).run(
      instructorId,
      course.id
    );


    const savedInstructor =
      dbx.prepare(`
        SELECT *
        FROM instructors
        WHERE id=?
      `).get(instructorId);


    return res.json({
      ok:true,
      created:
        !instructor,
      instructor:
        savedInstructor,
      course_id:
        course.id
    });


  }catch(e){

    console.error(
      '[COURSE INSTRUCTOR SYNC]',
      e
    );

    return res.status(500).json({
      error:'instructor_sync_failed',
      message:e.message
    });
  }
});


// ---- fix85: instructor payouts (25% of every paid course goes to the instructor's Orbit balance) ----
const PAYOUT_METHODS = ['zaincash', 'asiahawala', 'qicard', 'fastpay', 'superqi', 'bank'];
router.get('/instructor-payouts', (req, res) => {
  const earn = require('../utils/instructorEarnings');
  const rows = db.prepare(`SELECT i.id, i.name, i.name_en, i.payout_method, i.payout_account, i.payout_holder,
      l.user_id, l.status link_status, u.email,
      (SELECT balance_cents FROM p2p_balances b WHERE b.user_id = l.user_id) orbit_balance_cents,
      (SELECT COUNT(*) FROM courses c WHERE c.instructor_id = i.id) courses
    FROM instructors i
    LEFT JOIN instructor_user_links l ON l.instructor_id = i.id
    LEFT JOIN users u ON u.id = l.user_id
    ORDER BY i.sort_order ASC, i.id ASC`).all();
  res.json({ share_percent: earn.sharePercent(), methods: PAYOUT_METHODS, instructors: rows.map((r) => ({ ...r, orbit_balance_cents: Number(r.orbit_balance_cents || 0), earnings: earn.summary(r.id) })) });
});
router.put('/instructors/:id/payout', (req, res) => {
  const id = Number(req.params.id);
  const inst = db.prepare('SELECT id FROM instructors WHERE id = ?').get(id);
  if (!inst) return res.status(404).json({ error: 'not_found', message: 'المدرب غير موجود' });
  const b = req.body || {};
  const method = String(b.payout_method || '').trim();
  const account = String(b.payout_account || '').trim().slice(0, 80);
  const holder = String(b.payout_holder || '').trim().slice(0, 80);
  if (method && !PAYOUT_METHODS.includes(method)) return res.status(400).json({ error: 'bad_method', message: 'وسيلة الاستلام غير معروفة' });
  if (account && account.length < 4) return res.status(400).json({ error: 'bad_account', message: 'رقم الحساب قصير' });
  db.prepare('UPDATE instructors SET payout_method = ?, payout_account = ?, payout_holder = ? WHERE id = ?').run(method || null, account || null, holder || null, id);
  logAction({ actorId: req.user.id, action: 'instructor_payout_account_updated', targetType: 'instructor', targetId: id, meta: { method: method || null, has_account: !!account } });
  res.json({ ok: true });
});
router.get('/instructors/:id/earnings', (req, res) => {
  const id = Number(req.params.id);
  res.json({ items: db.prepare(`SELECT e.id, e.subscription_id, e.amount_paid_cents, e.share_percent, e.share_cents, e.status, e.created_at, e.credited_at, c.slug course, u.email buyer_email
      FROM instructor_earnings e JOIN courses c ON c.id = e.course_id JOIN users u ON u.id = e.buyer_user_id
      WHERE e.instructor_id = ? ORDER BY e.id DESC LIMIT 200`).all(id) });
});
router.post('/instructors/:id/earnings/credit-pending', (req, res) => {
  const id = Number(req.params.id);
  try {
    const paid = require('../utils/instructorEarnings').creditPending(id);
    logAction({ actorId: req.user.id, action: 'instructor_pending_shares_credited', targetType: 'instructor', targetId: id, meta: { paid } });
    res.json({ ok: true, paid_cents: paid });
  } catch (e) { console.error('[credit-pending]', e); res.status(500).json({ error: 'server_error' }); }
});

module.exports = router;
