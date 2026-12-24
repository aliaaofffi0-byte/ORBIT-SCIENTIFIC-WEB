const express = require('express');
const db = require('../db/connection');
const { requireAuth, attachUser } = require('../middleware/auth');
const { getActiveMembership } = require('../utils/pricing');
const { logAction } = require('../utils/audit');

const router = express.Router();

// orbit-fix13: hide instructors whose only linked courses are drafts
function orbitIsDraftOnlyInstructor(id) {
  try {
    const r = db.prepare("SELECT COUNT(*) AS total, SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END) AS drafts FROM courses WHERE instructor_id = ?").get(id);
    return !!r && r.total > 0 && r.drafts === r.total;
  } catch (e) { return false; }
}

// ---- Instructors (public) ----
router.get('/instructors', (req, res) => {
  const instructors = db.prepare('SELECT * FROM instructors ORDER BY sort_order ASC').all().filter(i => !orbitIsDraftOnlyInstructor(i.id));
  const courseStmt = db.prepare(`SELECT title_ar, title_en, slug FROM courses WHERE instructor_id = ? AND status = 'active'`);
  const withCourses = instructors.map(i => ({ ...i, courses: courseStmt.all(i.id) }));
  res.json({ instructors: withCourses });
});

// ---- Scientific journal articles (public) ----
router.get('/articles', (req, res) => {
  const rows = db.prepare('SELECT * FROM articles ORDER BY published_at DESC LIMIT 50').all();
  res.json({ articles: rows });
});

// ---- Open Access resources (requires an active membership; tier-gated) ----
const TIER_RANK = { bronze: 1, gold: 2, diamond: 3 };
router.get('/open-access', requireAuth, (req, res) => {
  const membership = getActiveMembership(req.user.id);
  if (!membership) return res.status(403).json({ error: 'no_membership', message: 'يتطلب اشتراكًا بإحدى الباقات الشهرية' });

  const myRank = TIER_RANK[membership.tier_code] || 0;
  const resources = db.prepare('SELECT * FROM open_access_resources ORDER BY created_at DESC').all();
  const accessible = resources.filter(r => (TIER_RANK[r.tier_required] || 0) <= myRank);
  res.json({ resources: accessible, myTier: membership.tier_code });
});

// ---- Scientific trips (gold/diamond only) ----
router.get('/trips', requireAuth, (req, res) => {
  const membership = getActiveMembership(req.user.id);
  if (!membership || !membership.includes_trips) {
    return res.status(403).json({ error: 'no_access', message: 'هذه الميزة متاحة لباقتي الذهبي والماسي فقط' });
  }
  const trips = db.prepare(`
    SELECT * FROM scientific_trips
    WHERE tier_required = 'gold' OR (tier_required = 'diamond' AND ? = 'diamond')
    ORDER BY trip_date ASC
  `).all(membership.tier_code);
  res.json({ trips });
});

// ---- Request a free scientific consultation (bronze+ only) ----
router.post('/consultations', requireAuth, (req, res) => {
  const membership = getActiveMembership(req.user.id);
  if (!membership || !membership.includes_consultations) {
    return res.status(403).json({ error: 'no_access', message: 'هذه الميزة تتطلب اشتراكًا فعّالًا بإحدى الباقات' });
  }
  const { topic, message } = req.body || {};
  if (!topic) return res.status(400).json({ error: 'missing_topic', message: 'الموضوع مطلوب' });
  const info = db.prepare('INSERT INTO consultations (user_id, topic, message) VALUES (?, ?, ?)').run(req.user.id, topic, message || null);
  logAction({ actorId: req.user.id, action: 'consultation_requested', targetType: 'consultation', targetId: info.lastInsertRowid });
  res.status(201).json({ consultationId: info.lastInsertRowid });
});

router.get('/consultations/mine', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT * FROM consultations WHERE user_id = ? ORDER BY created_at DESC').all(req.user.id);
  res.json({ consultations: rows });
});

// ===== ORBIT LIVE AUTO BILINGUAL v5.0.0 =====
const OpenAI = require('openai');
const orbitI18nOpenAI = new OpenAI({ apiKey: process.env.OPENAI_API_KEY || 'not-configured' }); // review P3: the server starts without an OpenAI key; AI answers fail until it is set
const orbitI18nModel = process.env.ORBIT_TRANSLATION_MODEL || process.env.ANAS_OPENAI_MODEL || process.env.OPENAI_MODEL || 'gpt-5-mini';

// i18n_runtime_cache schema is prepared explicitly outside runtime startup.

const orbitI18nRate = new Map();
function orbitI18nAllow(req) {
  const ip = String(
    req.ip ||
    req.headers['x-forwarded-for'] ||
    'unknown'
  ).split(',')[0].trim();

  const ua = String(req.headers['user-agent'] || '')
    .slice(0, 160);

  const userId =
    req.user && req.user.id
      ? String(req.user.id)
      : '';

  // Never make all visitors behind one public IP share one quota.
  const key = userId
    ? 'user:' + userId
    : 'device:' + ip + ':' + ua;

  const now = Date.now();

  let slot = orbitI18nRate.get(key);

  if (!slot || now - slot.start >= 60000) {
    slot = { start: now, count: 0 };
  }

  slot.count += 1;
  orbitI18nRate.set(key, slot);

  // Runtime translation is batched and cached.
  // Keep protection without breaking normal page rendering.
  return slot.count <= 300;
}

function orbitHasArabic(s) { return /[\u0600-\u06ff]/.test(String(s || '')); }
function orbitHasLatin(s) { return /[A-Za-z]/.test(String(s || '')); }
function orbitCleanText(s) { return String(s || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim(); }
function orbitTranslationNeeded(text, target) {
  if (!text) return false;
  if (target === 'en') return orbitHasArabic(text);
  if (!orbitHasLatin(text)) return false;
  if (/^(https?:\/\/|www\.|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,})/.test(text)) return false;
  return true;
}
function orbitParseTranslationJSON(text) {
  const raw = String(text || '').trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  try { return JSON.parse(raw); } catch (_) {}
  const a = raw.indexOf('{'), b = raw.lastIndexOf('}');
  if (a >= 0 && b > a) return JSON.parse(raw.slice(a, b + 1));
  throw new Error('invalid_translation_json');
}

const orbitI18nNew = new Map(); let orbitI18nDay = { day: '', count: 0 };
function orbitI18nNewBudget(req, wanted) {
  const today = new Date().toISOString().slice(0, 10);
  if (orbitI18nDay.day !== today) orbitI18nDay = { day: today, count: 0 };
  const dailyLeft = Math.max(0, Number(process.env.ORBIT_I18N_DAILY_NEW || 5000) - orbitI18nDay.count);
  const key = req.user && req.user.id ? 'u:' + req.user.id : 'ip:' + String(req.ip || 'unknown');
  const cap = req.user && req.user.id ? 600 : 60;
  const now = Date.now();
  let slot = orbitI18nNew.get(key);
  if (!slot || now - slot.start >= 3600000) slot = { start: now, count: 0 };
  const n = Math.max(0, Math.min(wanted, cap - slot.count, dailyLeft));
  slot.count += n; orbitI18nNew.set(key, slot); orbitI18nDay.count += n;
  if (orbitI18nNew.size > 20000) orbitI18nNew.clear();
  return n;
}

router.post('/i18n/translate', async (req, res) => {
  try {
    if (!orbitI18nAllow(req)) {
      return res.status(429).json({ error: 'rate_limited', message: 'Too many translation requests' });
    }
    if (!process.env.OPENAI_API_KEY) {
      return res.status(503).json({ error: 'translation_unavailable', message: 'OPENAI_API_KEY is not configured' });
    }

    const target = req.body?.target_lang === 'en' ? 'en' : req.body?.target_lang === 'ar' ? 'ar' : null;
    let texts = Array.isArray(req.body?.texts) ? req.body.texts : [];
    if (!target) return res.status(400).json({ error: 'invalid_target' });

    texts = [...new Set(texts.map(orbitCleanText).filter(Boolean))].slice(0, 50);
    const totalChars = texts.reduce((n, s) => n + s.length, 0);
    if (totalChars > 18000) return res.status(413).json({ error: 'payload_too_large' });

    const sourceLang = target === 'en' ? 'ar' : 'en';
    const getCache = db.prepare(`
      SELECT translated_text FROM i18n_runtime_cache
      WHERE source_text = ? AND source_lang = ? AND target_lang = ?
    `);
    const putCache = db.prepare(`
      INSERT INTO i18n_runtime_cache (source_text, source_lang, target_lang, translated_text, updated_at)
      VALUES (?, ?, ?, ?, datetime('now'))
      ON CONFLICT(source_text, source_lang, target_lang)
      DO UPDATE SET translated_text = excluded.translated_text, updated_at = datetime('now')
    `);

    const translations = [];
    const missing = [];
    for (const text of texts) {
      if (!orbitTranslationNeeded(text, target)) {
        translations.push({ source: text, translation: text, cached: true });
        continue;
      }
      const row = getCache.get(text, sourceLang, target);
      if (row?.translated_text) translations.push({ source: text, translation: row.translated_text, cached: true });
      else missing.push(text);
    }

    // ORBIT_I18N_BUDGET_V1 (review M-b): cached translations are free for everyone. New strings
    // (paid OpenAI calls) are limited per address (60/hour for visitors, 600/hour signed in) and
    // to ORBIT_I18N_DAILY_NEW (default 5000) for the whole site per day; the rest stay untranslated.
    if (missing.length) {
      const allowed = orbitI18nNewBudget(req, missing.length);
      for (const text of missing.splice(allowed)) translations.push({ source: text, translation: text, cached: false, limited: true });
    }
    if (missing.length) {
      const numbered = missing.map((text, id) => ({ id, text }));
      const instructions = target === 'en'
        ? `Translate every supplied visible UI/content string into professional natural English for Orbit Scientific, a medical and scientific education platform in Iraq.
Return ONLY valid JSON exactly as {"translations":[{"id":0,"text":"..."}]}.
Rules: translate the ENTIRE string; never leave Arabic words mixed into English. Preserve only true brand names/technical identifiers such as Orbit, SPSS, NCBI, QR Code, URLs, email addresses, numbers, percentages, and model/product codes. Translate names/titles naturally when appropriate. Do not omit any id.`
        : `Translate every supplied visible UI/content string into professional Modern Standard Arabic suitable for an Iraqi medical and scientific education platform.
Return ONLY valid JSON exactly as {"translations":[{"id":0,"text":"..."}]}.
Rules: translate the ENTIRE string; never leave ordinary English words mixed into Arabic. Preserve only true brand names/technical identifiers such as Orbit, SPSS, NCBI, QR Code, URLs, email addresses, numbers, percentages, and model/product codes. Transliterate personal names naturally into Arabic. Do not omit any id.`;

      const ai = await orbitI18nOpenAI.responses.create({
        model: orbitI18nModel,
        instructions,
        input: JSON.stringify(numbered)
      });

      const parsed = orbitParseTranslationJSON(ai.output_text || '');
      const items = Array.isArray(parsed.translations) ? parsed.translations : [];
      const byId = new Map(items.map(x => [Number(x.id), String(x.text || '').trim()]));

      missing.forEach((source, id) => {
        const translated = byId.get(id);
        if (!translated) return;
        putCache.run(source, sourceLang, target, translated);
        translations.push({ source, translation: translated, cached: false });
      });
    }

    const order = new Map(texts.map((t, i) => [t, i]));
    translations.sort((a, b) => order.get(a.source) - order.get(b.source));
    res.json({ ok: true, target_lang: target, translations });
  } catch (e) {
    console.error('[i18n runtime translate]', e);
    res.status(500).json({ error: 'translation_failed', message: 'Runtime translation failed' });
  }
});
// ===== END ORBIT LIVE AUTO BILINGUAL v5.0.0 =====



// ===== ORBIT INSTRUCTOR PROFILES v6.0.0 =====
router.get('/instructors/:id/profile', attachUser, (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'invalid_instructor_id' });

    const instructor = db.prepare(`
      SELECT i.*,
             p.bio_ar AS profile_bio_ar, p.bio_en AS profile_bio_en,
             p.specialty_ar AS profile_specialty_ar, p.specialty_en AS profile_specialty_en,
             p.academic_title_ar, p.academic_title_en,
             p.credentials_ar, p.credentials_en,
             p.profile_slug, p.featured_quote_ar, p.featured_quote_en
      FROM instructors i
      LEFT JOIN instructor_profiles p ON p.instructor_id = i.id
      WHERE i.id = ?
    `).get(id);
    if (!instructor) return res.status(404).json({ error: 'instructor_not_found' });

    const currentCourses = db.prepare(`
      SELECT id,title_ar,title_en,slug,description_ar,description_en,category,cover_image_url,price_cents,currency,status,created_at,updated_at
      FROM courses
      WHERE instructor_id=? AND status='active'
      ORDER BY sort_order ASC,id ASC
    `).all(id);

    const upcomingCourses = db.prepare(`
      SELECT id,title_ar,title_en,slug,description_ar,description_en,category,cover_image_url,status,created_at,updated_at
      FROM courses
      WHERE instructor_id=? AND status='draft'
      ORDER BY sort_order ASC,id ASC
    `).all(id);

    const articles = db.prepare(`
      SELECT id,title_ar,title_en,excerpt_ar,excerpt_en,external_link,published_at,cover_image_url
      FROM instructor_articles
      WHERE instructor_id=? AND status='published'
      ORDER BY COALESCE(published_at,created_at) DESC,id DESC
    `).all(id);

    const reviews = db.prepare(`
      SELECT r.id,r.course_id,r.rating,r.review_text,r.created_at,
             c.title_ar AS course_title_ar,c.title_en AS course_title_en,
             u.first_name,u.last_name
      FROM course_reviews r
      JOIN courses c ON c.id=r.course_id
      JOIN users u ON u.id=r.user_id
      WHERE c.instructor_id=? AND r.status='approved'
      ORDER BY r.created_at DESC
      LIMIT 100
    `).all(id);

    const ratingStats = db.prepare(`
      SELECT COUNT(*) AS count,
             ROUND(AVG(r.rating),2) AS average,
             SUM(CASE WHEN r.rating=5 THEN 1 ELSE 0 END) AS five,
             SUM(CASE WHEN r.rating=4 THEN 1 ELSE 0 END) AS four,
             SUM(CASE WHEN r.rating=3 THEN 1 ELSE 0 END) AS three,
             SUM(CASE WHEN r.rating=2 THEN 1 ELSE 0 END) AS two,
             SUM(CASE WHEN r.rating=1 THEN 1 ELSE 0 END) AS one
      FROM course_reviews r
      JOIN courses c ON c.id=r.course_id
      WHERE c.instructor_id=? AND r.status='approved'
    `).get(id);

    const canReviewCourseIds = [];
    if (req.user) {
      const rows = db.prepare(`
        SELECT DISTINCT c.id
        FROM courses c
        JOIN subscriptions s ON s.course_id=c.id
        WHERE c.instructor_id=? AND s.user_id=? AND s.status='active'
      `).all(id, req.user.id);
      canReviewCourseIds.push(...rows.map(x => x.id));
    }

    res.json({
      instructor,
      currentCourses,
      upcomingCourses,
      articles,
      reviews,
      ratingStats: {
        count: Number(ratingStats?.count || 0),
        average: Number(ratingStats?.average || 0),
        breakdown: {
          5: Number(ratingStats?.five || 0),
          4: Number(ratingStats?.four || 0),
          3: Number(ratingStats?.three || 0),
          2: Number(ratingStats?.two || 0),
          1: Number(ratingStats?.one || 0),
        }
      },
      canReviewCourseIds
    });
  } catch (e) {
    console.error('[instructor profile]', e);
    res.status(500).json({ error: 'server_error' });
  }
});

router.post('/instructors/:id/reviews', requireAuth, (req, res) => {
  try {
    const instructorId = Number(req.params.id);
    const courseId = Number(req.body?.course_id);
    const rating = Number(req.body?.rating);
    const reviewText = String(req.body?.review_text || '').trim().slice(0, 1200);

    if (!Number.isInteger(courseId) || !Number.isInteger(rating) || rating < 1 || rating > 5) {
      return res.status(400).json({ error: 'invalid_review' });
    }

    const eligible = db.prepare(`
      SELECT c.id
      FROM courses c
      JOIN subscriptions s ON s.course_id=c.id
      WHERE c.id=? AND c.instructor_id=? AND s.user_id=? AND s.status='active'
      LIMIT 1
    `).get(courseId, instructorId, req.user.id);
    if (!eligible) return res.status(403).json({ error: 'review_not_allowed', message: 'يتطلب التقييم اشتراكًا فعّالًا بالكورس' });

    db.prepare(`
      INSERT INTO course_reviews(user_id,course_id,rating,review_text,status,updated_at)
      VALUES(?,?,?,?, 'approved', datetime('now'))
      ON CONFLICT(user_id,course_id)
      DO UPDATE SET rating=excluded.rating,review_text=excluded.review_text,status='approved',updated_at=datetime('now')
    `).run(req.user.id, courseId, rating, reviewText || null);

    res.json({ ok: true });
  } catch (e) {
    console.error('[course review]', e);
    res.status(500).json({ error: 'server_error' });
  }
});
// ===== END ORBIT INSTRUCTOR PROFILES v6.0.0 =====




// ============================================================
// ORBIT_PUBLIC_INSTRUCTOR_DIRECTORY_V1
// Dynamic public instructor directory.
// ============================================================

router.get('/instructors/directory', (req,res)=>{

  try{
    const dbx =
      require('../db/connection');


    const instructors =
      dbx.prepare(`
        SELECT *
        FROM instructors
        ORDER BY id
      `).all().filter(i => !orbitIsDraftOnlyInstructor(i.id));


    const result =
      instructors.map(i=>{

        const courses =
          dbx.prepare(`
            SELECT
              id,
              slug,
              title_ar,
              title_en,
              status
            FROM courses
            WHERE instructor_id=?
            ORDER BY id DESC
          `).all(i.id);


        return {
          id:i.id,

          name:
            i.name || '',

          name_en:
            i.name_en || '',

          photo_url:
            i.photo_url || '',

          academic_title_ar:
            i.academic_title_ar || '',

          academic_title_en:
            i.academic_title_en || '',

          specialty_ar:
            i.profile_specialty_ar ||
            i.specialty_tag ||
            '',

          specialty_en:
            i.profile_specialty_en ||
            '',

          bio_ar:
            i.profile_bio_ar ||
            i.bio ||
            '',

          bio_en:
            i.profile_bio_en ||
            '',

          course_count:
            courses.length,

          latest_course:
            courses.length
              ? courses[0]
              : null
        };
      });


    res.json({
      instructors:result
    });

  }catch(e){

    console.error(
      '[INSTRUCTOR DIRECTORY]',
      e
    );

    res.status(500).json({
      error:'directory_failed'
    });
  }
});


// orbit-fix14: admin can suspend / reactivate an active research expert
function orbitAdminOnly(req, res, next) {
  attachUser(req, res, () => {
    if (!req.user) return res.status(401).json({ error: 'unauthenticated' });
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'forbidden' });
    next();
  });
}
router.get('/admin/expert-profiles', orbitAdminOnly, (req, res) => {
  try {
    const profiles = db.prepare('SELECT user_id, application_id, active, suspended_at, suspension_reason FROM research_expert_profiles').all();
    res.json({ profiles });
  } catch (e) { res.status(500).json({ error: 'server_error' }); }
});
router.post('/admin/expert-profiles/:userId/suspend', orbitAdminOnly, (req, res) => {
  try {
    const uid = Number(req.params.userId);
    const reason = String((req.body && req.body.reason) || '').slice(0, 1000) || 'إيقاف من الإدارة';
    const r = db.prepare("UPDATE research_expert_profiles SET active = 0, suspended_at = datetime('now'), suspension_reason = ?, updated_at = datetime('now') WHERE user_id = ?").run(reason, uid);
    if (!r.changes) return res.status(404).json({ error: 'not_found', message: 'الخبير غير موجود' });
    logAction({ actorId: req.user.id, action: 'research_expert_suspended', targetType: 'user', targetId: uid, meta: { reason } });
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: 'server_error' }); }
});
router.post('/admin/expert-profiles/:userId/reactivate', orbitAdminOnly, (req, res) => {
  try {
    const uid = Number(req.params.userId);
    const r = db.prepare("UPDATE research_expert_profiles SET active = 1, suspended_at = NULL, suspension_reason = NULL, updated_at = datetime('now') WHERE user_id = ?").run(uid);
    if (!r.changes) return res.status(404).json({ error: 'not_found', message: 'الخبير غير موجود' });
    try { db.prepare("UPDATE research_expert_suspensions SET active = 0, lifted_by = ?, lifted_at = datetime('now'), lift_notes = 'إعادة تفعيل من الإدارة' WHERE expert_user_id = ? AND active = 1").run(req.user.id, uid); } catch (_) {}
    logAction({ actorId: req.user.id, action: 'research_expert_reactivated', targetType: 'user', targetId: uid });
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: 'server_error' }); }
});

// orbit-fix15: instructor portal (final exam questions + trainee results). Lessons/videos stay admin-only.
function orbitPortalUser(req, res, next) {
  attachUser(req, res, () => {
    if (!req.user) return res.status(401).json({ error: 'unauthenticated', message: 'سجّل دخولك أولًا' });
    if (req.user.role === 'admin') { req.orbitIsAdmin = true; return next(); }
    const link = db.prepare(`SELECT l.instructor_id, i.name FROM instructor_user_links l JOIN instructors i ON i.id = l.instructor_id
      WHERE l.user_id = ? AND l.status = 'active' LIMIT 1`).get(req.user.id);
    if (!link) return res.status(403).json({ error: 'instructor_required', message: 'هذا الحساب غير مربوط بمدرب' });
    req.orbitInstructor = link; next();
  });
}
function orbitOwnCourse(req, courseId) {
  const c = db.prepare('SELECT id, title_ar, title_en, status, instructor_id FROM courses WHERE id = ?').get(Number(courseId));
  if (!c) return null;
  if (req.orbitIsAdmin) return c;
  return req.orbitInstructor && Number(c.instructor_id) === Number(req.orbitInstructor.instructor_id) ? c : null;
}
function orbitExamWithCourse(req, examId) {
  const e = db.prepare('SELECT * FROM exams WHERE id = ?').get(Number(examId));
  if (!e) return null;
  return orbitOwnCourse(req, e.course_id) ? e : null;
}
function orbitQuestions(examId) {
  return db.prepare('SELECT id, question_text_ar, question_text_en, choices_json, correct_index, sort_order FROM exam_questions WHERE exam_id = ? ORDER BY sort_order ASC, id ASC')
    .all(examId).map(q => { let ch = []; try { ch = JSON.parse(q.choices_json || '[]'); } catch (_) {} return { ...q, choices: ch }; });
}
// fix88: quiet role check for the account menu (always 200, no console error for students/visitors)
router.get('/instructor-portal/status', (req, res) => {
  attachUser(req, res, () => {
    if (!req.user) return res.json({ signedIn: false, instructor: false, isAdmin: false });
    if (req.user.role === 'admin') return res.json({ signedIn: true, instructor: false, isAdmin: true });
    const link = db.prepare(`SELECT 1 FROM instructor_user_links WHERE user_id = ? AND status = 'active' LIMIT 1`).get(req.user.id);
    res.json({ signedIn: true, instructor: !!link, isAdmin: false });
  });
});
router.get('/instructor-portal/me', orbitPortalUser, (req, res) => {
  try {
    const courses = req.orbitIsAdmin
      ? db.prepare('SELECT id, title_ar, title_en, status FROM courses ORDER BY id').all()
      : db.prepare('SELECT id, title_ar, title_en, status FROM courses WHERE instructor_id = ? ORDER BY id').all(req.orbitInstructor.instructor_id);
    const ex = db.prepare('SELECT e.id, e.status, e.passing_score_percent, e.time_limit_seconds, (SELECT COUNT(*) FROM exam_questions q WHERE q.exam_id = e.id) AS questions FROM exams e WHERE e.course_id = ?');
    res.json({
      instructor: req.orbitIsAdmin ? { name: 'الإدارة' } : { id: req.orbitInstructor.instructor_id, name: req.orbitInstructor.name },
      isAdmin: !!req.orbitIsAdmin,
      courses: courses.map(c => ({ ...c, exam: ex.get(c.id) || null }))
    });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server_error' }); }
});
router.get('/instructor-portal/courses/:courseId/exam', orbitPortalUser, (req, res) => {
  const c = orbitOwnCourse(req, req.params.courseId);
  if (!c) return res.status(404).json({ error: 'not_found', message: 'الكورس غير موجود أو ليس من كورساتك' });
  const exam = db.prepare('SELECT * FROM exams WHERE course_id = ?').get(c.id);
  res.json({ course: c, exam: exam || null, questions: exam ? orbitQuestions(exam.id) : [] });
});
router.post('/instructor-portal/courses/:courseId/exam', orbitPortalUser, (req, res) => {
  const c = orbitOwnCourse(req, req.params.courseId);
  if (!c) return res.status(404).json({ error: 'not_found', message: 'الكورس غير موجود أو ليس من كورساتك' });
  if (db.prepare('SELECT 1 FROM exams WHERE course_id = ?').get(c.id)) return res.status(409).json({ error: 'exam_exists', message: 'يوجد اختبار لهذا الكورس' });
  const b = req.body || {};
  const pass = Math.min(100, Math.max(1, Number(b.passing_score_percent) || 70));
  const mins = Math.min(600, Math.max(1, Number(b.time_limit_minutes) || 30));
  const info = db.prepare("INSERT INTO exams (course_id, title_ar, title_en, passing_score_percent, time_limit_seconds, status) VALUES (?, ?, ?, ?, ?, 'draft')")
    .run(c.id, String(b.title_ar || 'الاختبار النهائي').slice(0, 200), String(b.title_en || 'Final Exam').slice(0, 200), pass, mins * 60);
  logAction({ actorId: req.user.id, action: 'exam_created', targetType: 'exam', targetId: info.lastInsertRowid, meta: { courseId: c.id, by: req.orbitIsAdmin ? 'admin' : 'instructor' } });
  res.status(201).json({ id: info.lastInsertRowid });
});
router.patch('/instructor-portal/exams/:examId', orbitPortalUser, (req, res) => {
  const e = orbitExamWithCourse(req, req.params.examId);
  if (!e) return res.status(404).json({ error: 'not_found' });
  const b = req.body || {}; const sets = []; const vals = [];
  if (b.status !== undefined) {
    if (!['active', 'draft'].includes(b.status)) return res.status(400).json({ error: 'invalid_status' });
    if (b.status === 'active' && db.prepare('SELECT COUNT(*) AS c FROM exam_questions WHERE exam_id = ?').get(e.id).c === 0)
      return res.status(400).json({ error: 'exam_has_no_questions', message: 'أضف سؤالًا واحدًا على الأقل قبل تفعيل الاختبار' });
    sets.push('status = ?'); vals.push(b.status);
  }
  if (b.passing_score_percent !== undefined) { sets.push('passing_score_percent = ?'); vals.push(Math.min(100, Math.max(1, Number(b.passing_score_percent) || 70))); }
  if (b.time_limit_minutes !== undefined) { sets.push('time_limit_seconds = ?'); vals.push(Math.min(600, Math.max(1, Number(b.time_limit_minutes) || 30)) * 60); }
  if (b.title_ar !== undefined) { sets.push('title_ar = ?'); vals.push(String(b.title_ar).slice(0, 200) || 'الاختبار النهائي'); }
  if (!sets.length) return res.status(400).json({ error: 'no_fields' });
  vals.push(e.id);
  db.prepare(`UPDATE exams SET ${sets.join(', ')} WHERE id = ?`).run(...vals);
  logAction({ actorId: req.user.id, action: 'exam_updated', targetType: 'exam', targetId: e.id, meta: { status: b.status } });
  res.json({ ok: true });
});
router.post('/instructor-portal/exams/:examId/questions', orbitPortalUser, (req, res) => {
  const e = orbitExamWithCourse(req, req.params.examId);
  if (!e) return res.status(404).json({ error: 'not_found' });
  const b = req.body || {};
  const qAr = String(b.question_text_ar || '').trim();
  const choices = Array.isArray(b.choices) ? b.choices.map(x => String(x || '').trim()).filter(Boolean).slice(0, 8) : [];
  const ci = Number(b.correct_index);
  if (!qAr) return res.status(400).json({ error: 'missing_question', message: 'اكتب نص السؤال' });
  if (choices.length < 2) return res.status(400).json({ error: 'few_choices', message: 'أضف خيارين على الأقل' });
  if (!Number.isInteger(ci) || ci < 0 || ci >= choices.length) return res.status(400).json({ error: 'bad_correct', message: 'حدد الإجابة الصحيحة' });
  const next = db.prepare('SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM exam_questions WHERE exam_id = ?').get(e.id).n;
  const info = db.prepare('INSERT INTO exam_questions (exam_id, question_text_ar, question_text_en, choices_json, correct_index, sort_order) VALUES (?, ?, ?, ?, ?, ?)')
    .run(e.id, qAr.slice(0, 2000), String(b.question_text_en || qAr).slice(0, 2000), JSON.stringify(choices), ci, next);
  logAction({ actorId: req.user.id, action: 'exam_question_added', targetType: 'exam_question', targetId: info.lastInsertRowid });
  res.status(201).json({ id: info.lastInsertRowid });
});
router.delete('/instructor-portal/exam-questions/:id', orbitPortalUser, (req, res) => {
  const q = db.prepare('SELECT id, exam_id FROM exam_questions WHERE id = ?').get(Number(req.params.id));
  if (!q || !orbitExamWithCourse(req, q.exam_id)) return res.status(404).json({ error: 'not_found' });
  if (db.prepare('SELECT 1 FROM exam_answers WHERE question_id = ? LIMIT 1').get(q.id))
    return res.status(409).json({ error: 'question_answered', message: 'ما ينحذف هذا السؤال لأن متدربين جاوبوا عليه. تكدر توقف الاختبار وتضيف أسئلة جديدة.' });
  db.prepare('DELETE FROM exam_questions WHERE id = ?').run(q.id);
  if (db.prepare('SELECT COUNT(*) AS c FROM exam_questions WHERE exam_id = ?').get(q.exam_id).c === 0)
    db.prepare("UPDATE exams SET status = 'draft' WHERE id = ?").run(q.exam_id);
  logAction({ actorId: req.user.id, action: 'exam_question_deleted', targetType: 'exam_question', targetId: q.id });
  res.json({ ok: true });
});
router.get('/instructor-portal/courses/:courseId/results', orbitPortalUser, (req, res) => {
  const c = orbitOwnCourse(req, req.params.courseId);
  if (!c) return res.status(404).json({ error: 'not_found' });
  const exam = db.prepare('SELECT * FROM exams WHERE course_id = ?').get(c.id);
  if (!exam) return res.json({ course: c, exam: null, attempts: [], certificates: [] });
  const attempts = db.prepare(`SELECT a.id, a.status, a.score, a.total_questions, a.passed, a.started_at, a.finished_at,
      u.first_name, u.last_name FROM exam_attempts a JOIN users u ON u.id = a.user_id WHERE a.exam_id = ? ORDER BY a.id DESC LIMIT 500`).all(exam.id)
    .map(a => ({ ...a, percent: a.total_questions > 0 ? Math.round(a.score * 100 / a.total_questions) : 0 }));
  let certificates = [];
  try { certificates = db.prepare(`SELECT ct.certificate_code, ct.issued_at, u.first_name, u.last_name FROM certificates ct JOIN users u ON u.id = ct.user_id WHERE ct.course_id = ? ORDER BY ct.id DESC LIMIT 500`).all(c.id); } catch (_) {}
  res.json({ course: c, exam: { id: exam.id, status: exam.status, passing_score_percent: exam.passing_score_percent }, attempts, certificates });
});

// orbit-fix17: admin adds trainer login accounts (trainer gets exam/results/certificate access only)
router.get('/admin/instructors-basic', orbitAdminOnly, (req, res) => {
  try {
    const rows = db.prepare(`SELECT i.id, i.name, i.name_en, l.user_id AS linked_user_id, l.status AS link_status, u.email AS linked_email
      FROM instructors i LEFT JOIN instructor_user_links l ON l.instructor_id = i.id LEFT JOIN users u ON u.id = l.user_id ORDER BY i.id`).all();
    res.json({ instructors: rows });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server_error' }); }
});
router.post('/admin/instructor-accounts', orbitAdminOnly, (req, res) => {
  try {
    const b = req.body || {};
    const email = String(b.email || '').trim().toLowerCase();
    const first = String(b.first_name || '').trim().slice(0, 80);
    const last = String(b.last_name || '').trim().slice(0, 80);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'bad_email', message: 'اكتب إيميل صحيح للمدرب' });
    let instructorId = Number(b.instructor_id) || 0;
    const result = db.transaction(() => {
      if (!instructorId) {
        const nameAr = String(b.instructor_name || '').trim().slice(0, 150);
        if (!nameAr) { const e = new Error('اختر مدرب موجود أو اكتب اسم المدرب الجديد'); e.code = 400; throw e; }
        instructorId = db.prepare('INSERT INTO instructors (name, name_en) VALUES (?, ?)').run(nameAr, String(b.instructor_name_en || '').trim().slice(0, 150) || null).lastInsertRowid;
      } else if (!db.prepare('SELECT 1 FROM instructors WHERE id = ?').get(instructorId)) { const e = new Error('المدرب غير موجود'); e.code = 404; throw e; }
      if (db.prepare('SELECT 1 FROM instructor_user_links WHERE instructor_id = ?').get(instructorId)) { const e = new Error('هذا المدرب مربوط بحساب مسبقًا، فك الربط أولًا من القائمة أدناه'); e.code = 409; throw e; }
      let user = db.prepare('SELECT id, role, status FROM users WHERE email = ?').get(email);
      let created = false;
      if (user) {
        if (user.role === 'admin') { const e = new Error('هذا الإيميل لحساب إدارة، استخدم إيميل ثاني للمدرب'); e.code = 409; throw e; }
        if (db.prepare('SELECT 1 FROM instructor_user_links WHERE user_id = ?').get(user.id)) { const e = new Error('هذا الحساب مربوط بمدرب ثاني'); e.code = 409; throw e; }
      } else {
        if (!first) { const e = new Error('اكتب اسم المدرب الأول'); e.code = 400; throw e; }
        const bcrypt = require('bcryptjs');
        const randomPass = require('crypto').randomBytes(32).toString('hex');
        const hash = bcrypt.hashSync(randomPass, 10);
        const id = db.prepare(`INSERT INTO users (email, password_hash, first_name, last_name, locale, email_verified) VALUES (?, ?, ?, ?, 'ar', 1)`)
          .run(email, hash, first, last || '-').lastInsertRowid;
        user = { id }; created = true;
      }
      db.prepare("INSERT INTO instructor_user_links (user_id, instructor_id, status) VALUES (?, ?, 'active')").run(user.id, instructorId);
      return { userId: user.id, created, instructorId };
    })();
    logAction({ actorId: req.user.id, action: 'instructor_account_created', targetType: 'instructor', targetId: result.instructorId, meta: { userId: result.userId, created: result.created } });
    res.status(201).json({ ok: true, ...result,
      message: result.created
        ? 'تم إنشاء حساب المدرب. خلي المدرب يفتح orbitiraq.com/login.html ويختار "نسيت كلمة المرور؟" بنفس الإيميل حتى يحدد كلمة مروره، بعدها يدخل ويلكى "لوحة المدرب" بمركز الحساب.'
        : 'الإيميل عنده حساب مسبقًا، وتم ربطه بالمدرب. يدخل بحسابه ويلكى "لوحة المدرب" بمركز الحساب.' });
  } catch (e) {
    if (e.code && Number.isInteger(e.code)) return res.status(e.code).json({ error: 'invalid', message: e.message });
    console.error(e); res.status(500).json({ error: 'server_error', message: 'تعذر إنشاء الحساب' });
  }
});

// orbit-fix18: weekly exchange rate (IQD per USD) set by admin.
// review M-m: the table is created by migration 035, never at startup.
function orbitCurrentRate() {
  try { return db.prepare('SELECT iqd_per_usd, created_at FROM orbit_exchange_rates ORDER BY id DESC LIMIT 1').get() || null; } catch (e) { return null; }
}
router.get('/exchange-rate', (req, res) => {
  const r = orbitCurrentRate();
  res.json({ rate: r ? { iqd_per_usd: r.iqd_per_usd, updated_at: r.created_at } : null });
});
router.get('/admin/exchange-rate', orbitAdminOnly, (req, res) => {
  try {
    const history = db.prepare('SELECT r.iqd_per_usd, r.created_at, u.email FROM orbit_exchange_rates r LEFT JOIN users u ON u.id = r.set_by ORDER BY r.id DESC LIMIT 10').all();
    res.json({ current: history[0] || null, history });
  } catch (e) { res.status(500).json({ error: 'server_error' }); }
});
router.post('/admin/exchange-rate', orbitAdminOnly, (req, res) => {
  const v = Number((req.body || {}).iqd_per_usd);
  if (!Number.isFinite(v) || v < 500 || v > 5000) return res.status(400).json({ error: 'bad_rate', message: 'اكتب سعر صرف صحيح (مثلاً 1480 دينار لكل دولار)' });
  db.prepare('INSERT INTO orbit_exchange_rates (iqd_per_usd, set_by) VALUES (?, ?)').run(Math.round(v * 100) / 100, req.user.id);
  logAction({ actorId: req.user.id, action: 'exchange_rate_updated', targetType: 'setting', targetId: null, meta: { iqd_per_usd: v } });
  res.json({ ok: true });
});

// orbit-fix19: experts market open/closed switch (closed = only expert applications)
function orbitMarketOpen() {
  try { const r = db.prepare("SELECT value FROM settings WHERE key = 'experts_market_open'").get(); return !!r && r.value === '1'; } catch (e) { return false; }
}
router.get('/experts-market-status', (req, res) => {
  let experts = 0;
  try { experts = db.prepare("SELECT COUNT(*) AS c FROM research_expert_profiles p JOIN research_expert_applications a ON a.id = p.application_id WHERE p.active = 1 AND a.status = 'active'").get().c; } catch (e) {}
  res.json({ open: orbitMarketOpen(), active_experts: experts });
});
router.post('/admin/experts-market', orbitAdminOnly, (req, res) => {
  const open = !!(req.body && req.body.open);
  db.prepare("INSERT INTO settings (key, value, updated_at) VALUES ('experts_market_open', ?, datetime('now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at").run(open ? '1' : '0');
  logAction({ actorId: req.user.id, action: 'experts_market_toggled', targetType: 'setting', targetId: null, meta: { open } });
  res.json({ ok: true, open });
});

// orbit-fix21: admin tools (course cover upload, lesson delete)
router.post('/admin/course-cover', orbitAdminOnly, express.raw({ type: 'multipart/form-data', limit: '8mb' }), (req, res) => {
  try {
    const buf = orbitMultipartFile(req);
    if (!Buffer.isBuffer(buf) || buf.length < 100) return res.status(400).json({ error: 'no_image', message: 'اختاري صورة JPG أو PNG أو WEBP' });
    let ext = null;
    if (buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF) ext = 'jpg';
    else if (buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]))) ext = 'png';
    else if (buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP') ext = 'webp';
    if (!ext) return res.status(400).json({ error: 'bad_type', message: 'الصيغة غير مدعومة، استخدمي JPG أو PNG أو WEBP' });
    const fs = require('fs');
    const crypto = require('crypto');
    const dir = require('path').join(process.env.PUBLIC_UPLOADS_DIR || '/var/www/html/uploads', 'course-covers');
    fs.mkdirSync(dir, { recursive: true });
    const name = Date.now() + '-' + crypto.randomBytes(6).toString('hex') + '.' + ext;
    fs.writeFileSync(dir + '/' + name, buf, { mode: 0o644 });
    const url = String(process.env.PUBLIC_BASE_URL || 'https://orbitiraq.com').replace(/\/+$/, '') + '/uploads/course-covers/' + name; // review H9
    try { logAction({ actorId: req.user.id, action: 'course_cover_uploaded', targetType: 'file', targetId: null, meta: { url, bytes: buf.length } }); } catch (e) {}
    res.json({ ok: true, url });
  } catch (e) { console.error('[course-cover]', e); res.status(500).json({ error: 'upload_failed', message: 'تعذر رفع الصورة' }); }
});

// ORBIT_LESSON_ARCHIVE_V1 (review H7): archive first, then delete following the foreign keys only.
const { archiveAndDeleteLesson } = require('../utils/lessonArchive');
router.delete('/admin/lessons/:id', orbitAdminOnly, (req, res) => {
  try {
    const id = Number(req.params.id);
    const r = archiveAndDeleteLesson(id, req.user.id);
    try { logAction({ actorId: req.user.id, action: 'lesson_deleted', targetType: 'lecture', targetId: id, meta: { title: r.lesson.title_ar, course_id: r.lesson.course_id, related_rows: r.related, archived: true } }); } catch (e) {}
    res.json({ ok: true, related_rows: r.related, archived: true });
  } catch (e) {
    if (e.code === 'not_found') return res.status(404).json({ error: 'not_found', message: 'الحلقة غير موجودة' });
    if (e.code === 'blocked') return res.status(409).json({ error: 'lesson_in_use', tables: e.tables, message: 'الحلقة مرتبطة بسجلات أخرى. أخفِها (إلغاء النشر) بدل الحذف.' });
    console.error('[lesson delete]', e); res.status(500).json({ error: 'delete_failed', message: 'تعذر حذف الحلقة' });
  }
});


// ===================== orbit-p2p-v1: Binance-style P2P for Orbit balance =====================
const P2P_PAY_MINUTES = 15;      // buyer must pay and press "paid" within this window
const P2P_RELEASE_MINUTES = 60;  // after "paid", buyer may appeal if the agent has not released
// fix85: cash-out (side 'buy'): the agent buys Orbit balance from a user and pays them in dinars.
const P2P_CASHOUT_PAY_MINUTES = 30; // the agent must pay the user and press "paid" within this window
function p2pCashoutCap() { const n = Number(process.env.ORBIT_P2P_CASHOUT_DAILY_CAP_CENTS || 50000); return Number.isFinite(n) && n >= 0 ? n : 50000; }
const P2P_METHODS = { zaincash: 'زين كاش', asiahawala: 'آسيا حوالة', qicard: 'كي كارد', fastpay: 'FastPay', superqi: 'سوبر كي', bank: 'تحويل بنكي' };
const P2P_DOCS = require('path').join(__dirname, '..', '..', 'data', 'p2p-files'); // review H9/H12: no hardcoded /root path
// review M-m: the P2P tables are created by migration 035, never at startup.
function p2pNow(min) { return new Date(Date.now() + (min || 0) * 60000).toISOString().slice(0, 19).replace('T', ' '); }
function p2pAgentOf(userId) { return userId ? db.prepare('SELECT * FROM p2p_agents WHERE user_id = ?').get(userId) : null; }
function p2pBalance(userId) { const r = db.prepare('SELECT balance_cents FROM p2p_balances WHERE user_id = ?').get(userId); return r ? r.balance_cents : 0; }
function p2pAddBalance(userId, cents) {
  db.prepare(`INSERT INTO p2p_balances (user_id, balance_cents) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET balance_cents = balance_cents + excluded.balance_cents, updated_at = datetime('now')`).run(userId, cents);
}
function p2pSys(orderId, body) { db.prepare('INSERT INTO p2p_messages (order_id, system, body) VALUES (?, 1, ?)').run(orderId, body); }
function p2pUserName(id) { const u = db.prepare('SELECT first_name, last_name, email FROM users WHERE id = ?').get(id); return u ? ((u.first_name || '') + ' ' + (u.last_name || '')).trim() || u.email : ''; }
function p2pMail(userId, subject, text) {
  try {
    const u = db.prepare('SELECT email FROM users WHERE id = ?').get(userId); if (!u || !u.email) return;
    const { sendMail } = require('../utils/mailer');
    sendMail({ to: u.email, subject: 'Orbit P2P | ' + subject, html: '<div dir="rtl" style="font-family:Tahoma,Arial;line-height:1.9">' + text + '<p><a href="https://orbitiraq.com/p2p-orders.html">فتح طلباتي</a></p></div>' }).catch(() => {});
  } catch (e) {}
}
function p2pUnlock(o, status, reason) {
  if (o.side === 'buy') {
    // cash-out not completed: the user's held balance goes back to the user.
    p2pAddBalance(o.buyer_id, o.usd_cents);
    db.prepare("UPDATE p2p_orders SET status = ?, cancelled_at = datetime('now'), cancel_reason = ?, updated_at = datetime('now') WHERE id = ?").run(status, reason || null, o.id);
    db.prepare('INSERT INTO p2p_ledger (kind, user_id, agent_id, order_id, amount_cents, note) VALUES (?, ?, ?, ?, ?, ?)').run('cashout_unlock', o.buyer_id, o.agent_id, o.id, o.usd_cents, status);
    return;
  }
  db.prepare('UPDATE p2p_agents SET locked_cents = MAX(0, locked_cents - ?), updated_at = datetime(\'now\') WHERE id = ?').run(o.usd_cents, o.agent_id);
  db.prepare("UPDATE p2p_orders SET status = ?, cancelled_at = datetime('now'), cancel_reason = ?, updated_at = datetime('now') WHERE id = ?").run(status, reason || null, o.id);
  db.prepare('INSERT INTO p2p_ledger (kind, agent_id, order_id, amount_cents, note) VALUES (?, ?, ?, ?, ?)').run('unlock', o.agent_id, o.id, o.usd_cents, status);
}
function p2pRelease(o, actorId, how) {
  const a = db.prepare('SELECT * FROM p2p_agents WHERE id = ?').get(o.agent_id);
  if (o.side === 'buy') {
    // cash-out completed: the user confirmed the dinars arrived, so the held balance goes to the agent.
    db.prepare("UPDATE p2p_agents SET balance_cents = balance_cents + ?, updated_at = datetime('now') WHERE id = ?").run(o.usd_cents, o.agent_id);
    db.prepare("UPDATE p2p_orders SET status = 'released', released_at = datetime('now'), updated_at = datetime('now') WHERE id = ?").run(o.id);
    db.prepare('INSERT INTO p2p_ledger (kind, user_id, agent_id, order_id, amount_cents, note, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)').run('cashout_release', o.buyer_id, o.agent_id, o.id, o.usd_cents, how, actorId);
    return a;
  }
  db.prepare("UPDATE p2p_agents SET balance_cents = balance_cents - ?, locked_cents = MAX(0, locked_cents - ?), updated_at = datetime('now') WHERE id = ?").run(o.usd_cents, o.usd_cents, o.agent_id);
  p2pAddBalance(o.buyer_id, o.usd_cents);
  db.prepare("UPDATE p2p_orders SET status = 'released', released_at = datetime('now'), updated_at = datetime('now') WHERE id = ?").run(o.id);
  db.prepare('INSERT INTO p2p_ledger (kind, user_id, agent_id, order_id, amount_cents, note, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)').run('release', o.buyer_id, o.agent_id, o.id, o.usd_cents, how, actorId);
  return a;
}
function p2pSweep() {
  try {
    const exp = db.prepare("SELECT * FROM p2p_orders WHERE status = 'pending_payment' AND pay_deadline < ?").all(p2pNow(0));
    for (const o of exp) db.transaction(() => { p2pUnlock(o, 'expired', 'انتهى وقت الدفع'); p2pSys(o.id, o.side === 'buy' ? 'الوكيل ما دفع خلال الوقت، فانلغى الطلب تلقائيًا ورجع رصيدك لحسابك.' : 'انتهى وقت الدفع وانلغى الطلب تلقائيًا، ورجع الرصيد المحجوز للوكيل.'); })();
  } catch (e) { console.error('[p2p sweep]', e.message); }
}
setInterval(p2pSweep, 60000).unref();
function p2pStats(agentId) {
  const r = db.prepare(`SELECT
      SUM(CASE WHEN status = 'released' THEN 1 ELSE 0 END) done,
      SUM(CASE WHEN status IN ('released','resolved_agent','resolved_buyer') OR (status = 'cancelled' AND cancel_reason = 'agent') THEN 1 ELSE 0 END) counted,
      AVG(CASE WHEN status = 'released' AND paid_at IS NOT NULL THEN (julianday(released_at) - julianday(paid_at)) * 1440 END) avg_min
    FROM p2p_orders WHERE agent_id = ? AND created_at > datetime('now', '-30 days')`).get(agentId);
  const total = db.prepare("SELECT COUNT(*) c FROM p2p_orders WHERE agent_id = ? AND status = 'released'").get(agentId).c;
  const fb = db.prepare('SELECT COUNT(*) n, COALESCE(SUM(positive),0) pos FROM p2p_feedback WHERE agent_id = ?').get(agentId);
  return { orders_30d: r.done || 0, completion: r.counted ? Math.round((r.done || 0) * 100 / r.counted) : 100, avg_release_min: r.avg_min ? Math.max(1, Math.round(r.avg_min)) : null, total_orders: total,
    feedback_total: fb.n, feedback_positive: fb.pos, feedback_negative: fb.n - fb.pos, positive_rate: fb.n ? Math.round(fb.pos * 100 / fb.n) : null };
}
function p2pCleanMethods(list) {
  if (!Array.isArray(list)) return [];
  return list.filter(m => m && P2P_METHODS[m.type]).slice(0, 6).map(m => ({ type: m.type, account: String(m.account || '').trim().slice(0, 80), holder: String(m.holder || '').trim().slice(0, 80) })).filter(m => m.account);
}
function p2pSaveFile(buf, prefix) {
  const fs = require('fs'); const crypto = require('crypto');
  let ext = null;
  if (buf[0] === 0xFF && buf[1] === 0xD8) ext = 'jpg'; else if (buf.slice(0, 4).toString('hex') === '89504e47') ext = 'png'; else if (buf.slice(8, 12).toString('ascii') === 'WEBP') ext = 'webp'; else if (buf.slice(0, 4).toString('ascii') === '%PDF') ext = 'pdf';
  if (!ext) { const e = new Error('الصيغة غير مدعومة (JPG أو PNG أو PDF)'); e.code = 400; throw e; }
  fs.mkdirSync(P2P_DOCS, { recursive: true, mode: 0o700 });
  const name = prefix + '-' + Date.now() + '-' + crypto.randomBytes(6).toString('hex') + '.' + ext;
  fs.writeFileSync(P2P_DOCS + '/' + name, buf, { mode: 0o600 });
  return name;
}
function p2pSendFile(res, name) {
  const fs = require('fs'); const p = P2P_DOCS + '/' + String(name || '').replace(/[^a-zA-Z0-9._-]/g, '');
  if (!name || !fs.existsSync(p)) return res.status(404).json({ error: 'not_found' });
  const t = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', pdf: 'application/pdf' }[p.split('.').pop()] || 'application/octet-stream';
  res.setHeader('Content-Type', t); res.setHeader('Cache-Control', 'private, no-store'); res.setHeader('X-Content-Type-Options', 'nosniff');
  fs.createReadStream(p).pipe(res);
}
function p2pErr(res, e, tag) {
  if (e && e.code && Number(e.code) >= 400 && Number(e.code) < 600 && Number(e.code) !== 500) return res.status(Number(e.code)).json({ error: e.error || 'p2p_error', message: e.message, ...(e.expiresAt ? { expiresAt: e.expiresAt } : {}) });
  console.error('[p2p ' + tag + ']', e); return res.status(500).json({ error: 'server_error', message: 'صار خطأ، حاول مرة ثانية' });
}
function p2pFail(code, msg) { const e = new Error(msg); e.code = code; return e; }
const p2pRawParser = express.raw({ type: 'multipart/form-data', limit: '8mb' });
function p2pRaw(req, res, next) { p2pRawParser(req, res, function (err) { if (err) return next(err); req.body = orbitMultipartFile(req) || Buffer.alloc(0); next(); }); }

// ---- market ----
router.get('/p2p/ads', attachUser, (req, res) => {
  p2pSweep();
  // fix85: ?side=buy lists the agents who BUY balance (cash-out), best price (highest) first.
  const side = req.query.side === 'buy' ? 'buy' : 'sell';
  const rows = db.prepare(`SELECT ad.*, a.display_name, a.balance_cents, a.locked_cents, a.user_id agent_user_id FROM p2p_ads ad JOIN p2p_agents a ON a.id = ad.agent_id
    WHERE ad.active = 1 AND a.status = 'active' AND ad.side = ? ORDER BY ad.price_iqd ${side === 'buy' ? 'DESC' : 'ASC'}, ad.id ASC`).all(side);
  const ads = rows.map(r => {
    const avail = side === 'buy' ? r.max_cents : Math.max(0, r.balance_cents - r.locked_cents);
    return { id: r.id, side, agent_id: r.agent_id, agent_name: r.display_name, price_iqd: r.price_iqd, min_cents: r.min_cents, max_cents: Math.min(r.max_cents, avail), available_cents: avail,
      methods: JSON.parse(r.methods_json || '[]'), terms: r.terms || '', mine: !!(req.user && req.user.id === r.agent_user_id), stats: p2pStats(r.agent_id) };
  });
  const ready = ads.filter(a => a.max_cents >= a.min_cents);
  // fix92: agents who cannot sell right now (no balance left, or no sale ad yet) are still listed, greyed out.
  let waiting = [];
  if (side === 'sell') {
    const readyAgents = new Set(ready.map(a => a.agent_id)); const seen = new Set();
    ads.filter(a => a.max_cents < a.min_cents).forEach(a => {
      if (readyAgents.has(a.agent_id) || seen.has(a.agent_id)) return; seen.add(a.agent_id);
      waiting.push({ agent_id: a.agent_id, agent_name: a.agent_name, price_iqd: a.price_iqd, methods: a.methods, mine: a.mine, stats: a.stats, reason: 'no_balance' });
    });
    db.prepare(`SELECT a.id, a.display_name, a.methods_json, a.user_id FROM p2p_agents a WHERE a.status = 'active'
      AND NOT EXISTS (SELECT 1 FROM p2p_ads ad WHERE ad.agent_id = a.id AND ad.active = 1 AND ad.side = 'sell') ORDER BY a.id`).all().forEach(a => {
      if (readyAgents.has(a.id) || seen.has(a.id)) return; seen.add(a.id);
      let m = []; try { m = [...new Set(JSON.parse(a.methods_json || '[]').map(x => (x && typeof x === 'object') ? x.type : x).filter(x => typeof x === 'string' && P2P_METHODS[x]))]; } catch (e) {} // only the method name, never the account number
      waiting.push({ agent_id: a.id, agent_name: a.display_name, price_iqd: null, methods: m, mine: !!(req.user && req.user.id === a.user_id), stats: p2pStats(a.id), reason: 'no_ad' });
    });
  }
  res.json({ ads: ready, waiting, side, methods: P2P_METHODS, pay_minutes: side === 'buy' ? P2P_CASHOUT_PAY_MINUTES : P2P_PAY_MINUTES });
});
// fix92: "I wanted to buy from this agent" — one mark per student, agent and day; the agent sees how many are waiting.
router.post('/p2p/agents/:id/interest', requireAuth, (req, res) => {
  try {
    const a = db.prepare("SELECT id, user_id FROM p2p_agents WHERE id = ? AND status = 'active'").get(Number(req.params.id));
    if (!a) return res.status(404).json({ error: 'not_found' });
    if (Number(a.user_id) === Number(req.user.id)) return res.json({ ok: true, own: true });
    db.prepare("INSERT OR IGNORE INTO p2p_agent_interest (agent_id, user_id, day) VALUES (?, ?, date('now'))").run(a.id, req.user.id);
    res.json({ ok: true });
  } catch (e) { console.error('[p2p interest]', e.message); res.status(500).json({ error: 'server_error' }); }
});
router.get('/p2p/me', requireAuth, (req, res) => {
  p2pSweep();
  const a = p2pAgentOf(req.user.id);
  // fix92: customers who tried to buy from this agent since the last top-up (at most the last 7 days)
  let waitingCustomers = 0;
  if (a) { try {
    const last = db.prepare("SELECT MAX(created_at) t FROM p2p_ledger WHERE agent_id = ? AND kind = 'topup'").get(a.id).t || '1970-01-01';
    waitingCustomers = db.prepare("SELECT COUNT(DISTINCT user_id) c FROM p2p_agent_interest WHERE agent_id = ? AND created_at > ? AND created_at > datetime('now','-7 days')").get(a.id, last).c;
  } catch (e) {} }
  const open = db.prepare("SELECT COUNT(*) c FROM p2p_orders WHERE (buyer_id = ? OR agent_id = ?) AND status IN ('pending_payment','paid','appeal')").get(req.user.id, a ? a.id : -1).c;
  const held = db.prepare("SELECT COALESCE(SUM(usd_cents),0) s FROM p2p_orders WHERE buyer_id = ? AND side = 'buy' AND status IN ('pending_payment','paid','appeal')").get(req.user.id).s;
  res.json({ balance_cents: p2pBalance(req.user.id), cashout_held_cents: held, cashout_daily_cap_cents: p2pCashoutCap(), open_orders: open, methods: P2P_METHODS,
    agent: a ? { waiting_customers: waitingCustomers, id: a.id, status: a.status, display_name: a.display_name, phone: a.phone, city: a.city, methods: JSON.parse(a.methods_json || '[]'), balance_cents: a.balance_cents, locked_cents: a.locked_cents, available_cents: a.balance_cents - a.locked_cents, admin_note: a.admin_note, has_id_doc: !!a.id_doc, stats: p2pStats(a.id) } : null });
});
router.get('/p2p/ledger', requireAuth, (req, res) => {
  res.json({ items: db.prepare("SELECT kind, order_id, amount_cents, note, created_at FROM p2p_ledger WHERE user_id = ? AND kind IN ('release','spend','admin_user','referral','instructor_share','wallet_move','cashout_lock','cashout_unlock') ORDER BY id DESC LIMIT 50").all(req.user.id) });
});

// ---- orders ----
// ORBIT_P2P_KILL_SWITCH_V2: P2P (Binance-style) is Orbit's payment method, so it is
// OPEN by default. ORBIT_P2P_ENABLED=0 in .env closes every change (orders, agent
// sign-up, ads, paying from balance) in an emergency; reading stays open. Admin
// routes (/admin/p2p/...) are never affected.
router.use((req, res, next) => {
  if (process.env.ORBIT_P2P_ENABLED !== '0') return next();
  const p = String(req.path || '').toLowerCase();
  if (!/^\/p2p(\/|$)/.test(p) || ['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  return res.status(503).json({ error: 'p2p_closed', message: 'سوق P2P مغلق حاليًا.' });
});

router.post('/p2p/orders', requireAuth, (req, res) => {
  try {
    p2pSweep();
    const b = req.body || {}; const cents = Math.round(Number(b.usd_cents) || 0);
    const out = db.transaction(() => {
      const ad = db.prepare('SELECT ad.*, a.status agent_status, a.user_id agent_user_id, a.balance_cents, a.locked_cents FROM p2p_ads ad JOIN p2p_agents a ON a.id = ad.agent_id WHERE ad.id = ?').get(Number(b.ad_id));
      if (!ad || !ad.active || ad.agent_status !== 'active') throw p2pFail(404, 'الإعلان غير متاح');
      if (ad.agent_user_id === req.user.id) throw p2pFail(400, ad.side === 'buy' ? 'ما تكدر تبيع لإعلانك' : 'ما تكدر تشتري من إعلانك');
      if (ad.side === 'buy') return p2pCashoutCreate(ad, b, cents, req.user.id);
      const methods = JSON.parse(ad.methods_json || '[]');
      if (!methods.includes(b.method)) throw p2pFail(400, 'اختار وسيلة دفع من وسائل الوكيل');
      if (cents < ad.min_cents || cents > ad.max_cents) throw p2pFail(400, 'المبلغ لازم يكون بين ' + (ad.min_cents / 100) + ' و ' + (ad.max_cents / 100) + ' دولار');
      if (cents > ad.balance_cents - ad.locked_cents) throw p2pFail(409, 'رصيد الوكيل ما يكفي لهذا المبلغ هسه، جرب مبلغ أقل أو وكيل ثاني');
      const open = db.prepare("SELECT COUNT(*) c FROM p2p_orders WHERE buyer_id = ? AND status IN ('pending_payment','paid','appeal')").get(req.user.id).c;
      if (open >= 2) throw p2pFail(409, 'عندك طلبين مفتوحين، كمّلهم أو ألغيهم أولًا');
      const cancels = db.prepare("SELECT COUNT(*) c FROM p2p_orders WHERE buyer_id = ? AND status IN ('cancelled','expired') AND cancel_reason <> 'agent' AND created_at > datetime('now','-1 day')").get(req.user.id).c;
      if (cancels >= 3) throw p2pFail(429, 'لغيت 3 طلبات خلال 24 ساعة، تكدر تفتح طلب جديد باچر');
      db.prepare("UPDATE p2p_agents SET locked_cents = locked_cents + ?, updated_at = datetime('now') WHERE id = ?").run(cents, ad.agent_id);
      const iqd = Math.ceil((cents / 100) * ad.price_iqd / 50) * 50;
      const r = db.prepare('INSERT INTO p2p_orders (ad_id, agent_id, buyer_id, usd_cents, price_iqd, iqd_amount, method, pay_deadline) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(ad.id, ad.agent_id, req.user.id, cents, ad.price_iqd, iqd, b.method, p2pNow(P2P_PAY_MINUTES));
      db.prepare('INSERT INTO p2p_ledger (kind, agent_id, order_id, amount_cents) VALUES (?, ?, ?, ?)').run('lock', ad.agent_id, r.lastInsertRowid, cents);
      p2pSys(r.lastInsertRowid, 'انفتح الطلب وانحجز ' + (cents / 100).toFixed(2) + '$ من رصيد الوكيل. حوّل ' + iqd.toLocaleString('en-US') + ' دينار خلال ' + P2P_PAY_MINUTES + ' دقيقة، بعدين اضغط "تم التحويل".');
      return { id: Number(r.lastInsertRowid), agent_user_id: ad.agent_user_id, iqd };
    })();
    if (out.side === 'buy') p2pMail(out.agent_user_id, 'طلب سحب جديد #' + out.id, '<p>مستخدم يريد يبيعك ' + (cents / 100).toFixed(2) + '$ رصيد أوربت. حوّله ' + out.iqd.toLocaleString('en-US') + ' دينار خلال ' + P2P_CASHOUT_PAY_MINUTES + ' دقيقة على الحساب المكتوب بالطلب، بعدين اضغط "تم التحويل".</p>');
    else p2pMail(out.agent_user_id, 'طلب شراء جديد #' + out.id, '<p>عندك طلب شراء رصيد جديد بقيمة ' + (cents / 100).toFixed(2) + '$ (' + out.iqd.toLocaleString('en-US') + ' دينار). انتظر تحويل المشتري.</p>');
    res.json({ ok: true, id: out.id });
  } catch (e) { p2pErr(res, e, 'create'); }
});
// fix85: a user sells Orbit balance to an agent (cash-out). The balance leaves the user's account
// into the order at once (held), the agent pays the dinars to the account the user wrote, and the
// held balance goes to the agent only when the user confirms the money arrived (or an admin decides).
function p2pCashoutCreate(ad, b, cents, userId) {
  const methods = JSON.parse(ad.methods_json || '[]');
  if (!methods.includes(b.method)) throw p2pFail(400, 'اختار وسيلة استلام من وسائل الوكيل');
  if (cents < ad.min_cents || cents > ad.max_cents) throw p2pFail(400, 'المبلغ لازم يكون بين ' + (ad.min_cents / 100) + ' و ' + (ad.max_cents / 100) + ' دولار');
  const account = String(b.payout_account || '').trim().slice(0, 80), holder = String(b.payout_holder || '').trim().slice(0, 80);
  if (account.length < 4) throw p2pFail(400, 'اكتب رقم حسابك أو هاتفك اللي يحوّل عليه الوكيل');
  if (holder.length < 3) throw p2pFail(400, 'اكتب الاسم الموجود على حسابك');
  const open = db.prepare("SELECT COUNT(*) c FROM p2p_orders WHERE buyer_id = ? AND status IN ('pending_payment','paid','appeal')").get(userId).c;
  if (open >= 2) throw p2pFail(409, 'عندك طلبين مفتوحين، كمّلهم أولًا');
  const cap = p2pCashoutCap();
  if (cap > 0) {
    const today = -Number(db.prepare("SELECT COALESCE(SUM(amount_cents),0) s FROM p2p_ledger WHERE kind = 'cashout_lock' AND user_id = ? AND created_at >= datetime('now','start of day')").get(userId).s || 0)
      - Number(db.prepare("SELECT COALESCE(SUM(l.amount_cents),0) s FROM p2p_ledger l WHERE l.kind = 'cashout_unlock' AND l.user_id = ? AND l.created_at >= datetime('now','start of day')").get(userId).s || 0);
    if (today + cents > cap) throw p2pFail(429, 'الحد اليومي للسحب ' + (cap / 100).toFixed(2) + '$. تكدر تسحب الباقي باچر.');
  }
  const r0 = db.prepare("UPDATE p2p_balances SET balance_cents = balance_cents - ?, updated_at = datetime('now') WHERE user_id = ? AND balance_cents >= ?").run(cents, userId, cents);
  if (r0.changes !== 1) throw p2pFail(409, 'رصيدك ' + (p2pBalance(userId) / 100).toFixed(2) + '$، ما يكفي لهذا المبلغ');
  const iqd = Math.floor((cents / 100) * ad.price_iqd / 50) * 50;
  const r = db.prepare("INSERT INTO p2p_orders (ad_id, agent_id, buyer_id, usd_cents, price_iqd, iqd_amount, method, pay_deadline, side, payout_account, payout_holder) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'buy', ?, ?)")
    .run(ad.id, ad.agent_id, userId, cents, ad.price_iqd, iqd, b.method, p2pNow(P2P_CASHOUT_PAY_MINUTES), account, holder);
  db.prepare('INSERT INTO p2p_ledger (kind, user_id, agent_id, order_id, amount_cents) VALUES (?, ?, ?, ?, ?)').run('cashout_lock', userId, ad.agent_id, r.lastInsertRowid, -cents);
  p2pSys(r.lastInsertRowid, 'انفتح طلب السحب وانحجز ' + (cents / 100).toFixed(2) + '$ من رصيدك. الوكيل يحوّلك ' + iqd.toLocaleString('en-US') + ' دينار خلال ' + P2P_CASHOUT_PAY_MINUTES + ' دقيقة، وبعد ما توصلك الفلوس اضغط "استلمت الفلوس".');
  return { id: Number(r.lastInsertRowid), agent_user_id: ad.agent_user_id, iqd, side: 'buy' };
}
router.get('/p2p/orders', requireAuth, (req, res) => {
  p2pSweep();
  const a = p2pAgentOf(req.user.id);
  const rows = db.prepare(`SELECT o.*, ag.display_name agent_name, ag.user_id agent_user_id FROM p2p_orders o JOIN p2p_agents ag ON ag.id = o.agent_id
    WHERE o.buyer_id = ? OR o.agent_id = ? ORDER BY o.id DESC LIMIT 100`).all(req.user.id, a ? a.id : -1);
  res.json({ orders: rows.map(o => ({ id: o.id, side: o.side || 'sell', role: o.buyer_id === req.user.id ? 'buyer' : 'agent', status: o.status, usd_cents: o.usd_cents, iqd_amount: o.iqd_amount, price_iqd: o.price_iqd, method: o.method,
    counterpart: o.buyer_id === req.user.id ? o.agent_name : p2pUserName(o.buyer_id), created_at: o.created_at })) });
});
function p2pLoad(req, id) {
  const o = db.prepare('SELECT o.*, ag.user_id agent_user_id, ag.display_name agent_name, ag.methods_json agent_methods, ag.phone agent_phone FROM p2p_orders o JOIN p2p_agents ag ON ag.id = o.agent_id WHERE o.id = ?').get(Number(id));
  if (!o) throw p2pFail(404, 'الطلب غير موجود');
  const role = o.buyer_id === req.user.id ? 'buyer' : (o.agent_user_id === req.user.id ? 'agent' : (req.user.role === 'admin' ? 'admin' : null));
  if (!role) throw p2pFail(404, 'الطلب غير موجود');
  return { o, role };
}
router.get('/p2p/orders/:id', requireAuth, (req, res) => {
  try {
    p2pSweep();
    const { o, role } = p2pLoad(req, req.params.id);
    const pay = JSON.parse(o.agent_methods || '[]').filter(m => m.type === o.method);
    const msgs = db.prepare('SELECT id, sender_id, system, body, created_at FROM p2p_messages WHERE order_id = ? ORDER BY id ASC LIMIT 300').all(o.id);
    res.json({ role, server_time: p2pNow(0), order: { id: o.id, side: o.side || 'sell', payout_account: o.side === 'buy' ? o.payout_account : null, payout_holder: o.side === 'buy' ? o.payout_holder : null, status: o.status, usd_cents: o.usd_cents, iqd_amount: o.iqd_amount, price_iqd: o.price_iqd, method: o.method, method_name: P2P_METHODS[o.method] || o.method,
      pay_deadline: o.pay_deadline, paid_at: o.paid_at, release_after: o.release_after, released_at: o.released_at, cancelled_at: o.cancelled_at, cancel_reason: o.cancel_reason, created_at: o.created_at,
      has_proof: !!o.proof_file, appeal_by: o.appeal_by ? (o.appeal_by === o.buyer_id ? 'buyer' : (o.appeal_by === o.agent_user_id ? 'agent' : 'admin')) : null, appeal_reason: o.appeal_reason, resolution: o.resolution, resolution_note: o.resolution_note,
      agent_name: o.agent_name, buyer_name: p2pUserName(o.buyer_id), pay_to: pay, agent_stats: p2pStats(o.agent_id),
      can_rate: role === 'buyer' && P2P_RATEABLE.includes(o.status),
      feedback: (() => { const f = db.prepare('SELECT positive, comment, created_at FROM p2p_feedback WHERE order_id = ?').get(o.id); return f ? { positive: !!f.positive, comment: f.comment || '', created_at: f.created_at } : null; })() },
      messages: msgs.map(m => ({ id: m.id, mine: m.sender_id === req.user.id, system: !!m.system, from: m.system ? 'system' : (m.sender_id === o.buyer_id ? 'buyer' : (m.sender_id === o.agent_user_id ? 'agent' : 'admin')), body: m.body, created_at: m.created_at })) });
  } catch (e) { p2pErr(res, e, 'get'); }
});
router.post('/p2p/orders/:id/proof', requireAuth, p2pRaw, (req, res) => {
  try {
    const { o, role } = p2pLoad(req, req.params.id);
    if (role !== (o.side === 'buy' ? 'agent' : 'buyer') || !['pending_payment', 'paid'].includes(o.status)) throw p2pFail(400, 'ما تكدر ترفع إثبات هسه');
    if (!Buffer.isBuffer(req.body) || req.body.length < 100) throw p2pFail(400, 'اختار صورة التحويل');
    const name = p2pSaveFile(req.body, 'proof-' + o.id);
    db.prepare("UPDATE p2p_orders SET proof_file = ?, updated_at = datetime('now') WHERE id = ?").run(name, o.id);
    p2pSys(o.id, (o.side === 'buy' ? 'الوكيل' : 'المشتري') + ' رفع صورة إثبات التحويل.');
    res.json({ ok: true });
  } catch (e) { p2pErr(res, e, 'proof'); }
});
router.get('/p2p/orders/:id/proof', requireAuth, (req, res) => {
  try { const { o } = p2pLoad(req, req.params.id); p2pSendFile(res, o.proof_file); } catch (e) { p2pErr(res, e, 'proof-get'); }
});
router.post('/p2p/orders/:id/paid', requireAuth, (req, res) => {
  try {
    p2pSweep();
    const { o, role } = p2pLoad(req, req.params.id);
    if (role !== (o.side === 'buy' ? 'agent' : 'buyer')) throw p2pFail(403, o.side === 'buy' ? 'هذا الزر للوكيل' : 'هذا الزر للمشتري');
    if (o.status !== 'pending_payment') throw p2pFail(409, o.status === 'expired' ? 'انتهى وقت الدفع وانلغى الطلب' : 'حالة الطلب ما تسمح');
    db.prepare("UPDATE p2p_orders SET status = 'paid', paid_at = datetime('now'), release_after = ?, updated_at = datetime('now') WHERE id = ? AND status = 'pending_payment'").run(p2pNow(P2P_RELEASE_MINUTES), o.id);
    if (o.side === 'buy') {
      p2pSys(o.id, 'الوكيل أكد إنه حوّلك ' + o.iqd_amount.toLocaleString('en-US') + ' دينار. افتح حسابك وتأكد بنفسك إن الفلوس وصلت، بعدين اضغط "استلمت الفلوس". إذا ما وصلت افتح اعتراض.');
      p2pMail(o.buyer_id, 'الوكيل حوّلك — طلب سحب #' + o.id, '<p>الوكيل يكول إنه حوّلك ' + o.iqd_amount.toLocaleString('en-US') + ' دينار لطلب السحب #' + o.id + '. تأكد من وصولها واضغط "استلمت الفلوس".</p>');
      return res.json({ ok: true });
    }
    p2pSys(o.id, 'المشتري أكد إنه حوّل المبلغ. على الوكيل يتأكد من وصول الفلوس ويحرر الرصيد. إذا ما تحرر خلال ' + P2P_RELEASE_MINUTES + ' دقيقة يكدر المشتري يفتح اعتراض.');
    p2pMail(o.agent_user_id, 'المشتري حوّل — طلب #' + o.id, '<p>المشتري ضغط "تم التحويل" لطلب #' + o.id + ' بمبلغ ' + o.iqd_amount.toLocaleString('en-US') + ' دينار. تأكد من وصول الفلوس وحرر الرصيد.</p>');
    res.json({ ok: true });
  } catch (e) { p2pErr(res, e, 'paid'); }
});
router.post('/p2p/orders/:id/cancel', requireAuth, (req, res) => {
  try {
    const { o, role } = p2pLoad(req, req.params.id);
    if (o.side === 'buy') {
      // only the agent (who pays) cancels a cash-out, and only before saying he paid; the user's balance comes back.
      if (role !== 'agent') throw p2pFail(403, 'طلب السحب يلغيه الوكيل قبل ما يحوّل، أو ينلغى تلقائيًا إذا ما حوّل بالوقت');
      if (o.status !== 'pending_payment') throw p2pFail(409, 'ما يمكن إلغاء الطلب بعد التحويل. إذا اكو مشكلة افتح اعتراض');
      db.transaction(() => { p2pUnlock(o, 'cancelled', 'agent'); p2pSys(o.id, 'الوكيل لغى طلب السحب ورجع ' + (o.usd_cents / 100).toFixed(2) + '$ لرصيدك.'); })();
      return res.json({ ok: true });
    }
    if (role !== 'buyer') throw p2pFail(403, 'بس المشتري يكدر يلغي الطلب');
    if (!['pending_payment', 'paid'].includes(o.status)) throw p2pFail(409, 'ما يمكن إلغاء الطلب بهذي الحالة');
    db.transaction(() => { p2pUnlock(o, 'cancelled', 'buyer'); p2pSys(o.id, 'المشتري لغى الطلب ورجع الرصيد المحجوز للوكيل.'); })();
    res.json({ ok: true });
  } catch (e) { p2pErr(res, e, 'cancel'); }
});
router.post('/p2p/orders/:id/release', requireAuth, (req, res) => {
  try {
    const { o, role } = p2pLoad(req, req.params.id);
    if (o.side === 'buy') {
      if (role !== 'buyer') throw p2pFail(403, 'بس صاحب الطلب يأكد إن الفلوس وصلته');
      if (o.status !== 'paid') throw p2pFail(409, o.status === 'appeal' ? 'الطلب بيه اعتراض، الإدارة تقرر' : 'انتظر الوكيل يحوّلك ويضغط "تم التحويل"');
      db.transaction(() => { p2pRelease(o, req.user.id, 'user'); p2pSys(o.id, 'صاحب الطلب أكد إن الفلوس وصلته، وانتقل ' + (o.usd_cents / 100).toFixed(2) + '$ لرصيد الوكيل. ✅'); })();
      p2pMail(o.agent_user_id, 'اكتمل طلب السحب #' + o.id, '<p>انضاف ' + (o.usd_cents / 100).toFixed(2) + '$ لرصيدك كوكيل.</p>');
      return res.json({ ok: true });
    }
    if (role !== 'agent') throw p2pFail(403, 'بس الوكيل يكدر يحرر الرصيد');
    if (!['paid', 'pending_payment'].includes(o.status)) throw p2pFail(409, o.status === 'appeal' ? 'الطلب بيه اعتراض، الإدارة تقرر' : 'حالة الطلب ما تسمح');
    db.transaction(() => { p2pRelease(o, req.user.id, 'agent'); p2pSys(o.id, 'الوكيل أكد استلام الفلوس وتحرر ' + (o.usd_cents / 100).toFixed(2) + '$ لرصيد المشتري. ✅'); })();
    p2pMail(o.buyer_id, 'وصلك الرصيد — طلب #' + o.id, '<p>انضاف ' + (o.usd_cents / 100).toFixed(2) + '$ لرصيد أوربت مالك. تكدر هسه تدفع بيه أي كورس.</p>');
    res.json({ ok: true });
  } catch (e) { p2pErr(res, e, 'release'); }
});
router.post('/p2p/orders/:id/appeal', requireAuth, (req, res) => {
  try {
    const { o, role } = p2pLoad(req, req.params.id);
    const reason = String((req.body || {}).reason || '').trim().slice(0, 1000);
    if (!reason) throw p2pFail(400, 'اكتب سبب الاعتراض');
    if (o.status !== 'paid') throw p2pFail(409, 'الاعتراض متاح بعد ما المشتري يضغط "تم التحويل"');
    // the side that paid waits for the other side's window before appealing; the side that should receive may appeal at once.
    const payer = o.side === 'buy' ? 'agent' : 'buyer';
    if (role === payer && o.release_after > p2pNow(0)) throw p2pFail(409, 'تكدر تفتح اعتراض بعد ' + P2P_RELEASE_MINUTES + ' دقيقة من التحويل إذا الطرف الثاني ما أكد');
    if (!['buyer', 'agent'].includes(role)) throw p2pFail(403, 'غير مسموح');
    db.prepare("UPDATE p2p_orders SET status = 'appeal', appeal_by = ?, appeal_reason = ?, appeal_at = datetime('now'), updated_at = datetime('now') WHERE id = ?").run(req.user.id, reason, o.id);
    p2pSys(o.id, 'انفتح اعتراض من ' + (role === 'buyer' ? (o.side === 'buy' ? 'صاحب طلب السحب' : 'المشتري') : 'الوكيل') + '. الرصيد يبقى محجوز لحد ما الإدارة تراجع المحادثة والإثباتات وتقرر.');
    p2pMail(role === 'buyer' ? o.agent_user_id : o.buyer_id, 'اعتراض على طلب #' + o.id, '<p>انفتح اعتراض على الطلب #' + o.id + '. ارفع أي إثبات بالمحادثة، والإدارة راح تقرر.</p>');
    res.json({ ok: true });
  } catch (e) { p2pErr(res, e, 'appeal'); }
});
// ---- Binance-style feedback: the buyer rates the agent after a completed order ----
const P2P_RATEABLE = ['released', 'resolved_buyer'];
router.post('/p2p/orders/:id/feedback', requireAuth, (req, res) => {
  try {
    const { o, role } = p2pLoad(req, req.params.id);
    if (role !== 'buyer') throw p2pFail(403, 'التقييم للمشتري بس');
    if (!P2P_RATEABLE.includes(o.status)) throw p2pFail(409, 'تكدر تقيّم بعد ما يكتمل الطلب');
    const b = req.body || {};
    if (typeof b.positive !== 'boolean') throw p2pFail(400, 'اختار تقييم إيجابي أو سلبي');
    const comment = String(b.comment || '').replace(/\s+/g, ' ').trim().slice(0, 200) || null;
    db.prepare(`INSERT INTO p2p_feedback (order_id, agent_id, buyer_id, positive, comment) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(order_id) DO UPDATE SET positive = excluded.positive, comment = excluded.comment, updated_at = datetime('now')`).run(o.id, o.agent_id, o.buyer_id, b.positive ? 1 : 0, comment);
    res.json({ ok: true, stats: p2pStats(o.agent_id) });
  } catch (e) { p2pErr(res, e, 'feedback'); }
});
router.get('/p2p/agents/:id/feedback', (req, res) => {
  const rows = db.prepare(`SELECT f.positive, f.comment, f.created_at, u.first_name FROM p2p_feedback f JOIN users u ON u.id = f.buyer_id
    JOIN p2p_agents a ON a.id = f.agent_id WHERE f.agent_id = ? AND a.status = 'active' ORDER BY f.id DESC LIMIT 30`).all(Number(req.params.id));
  // buyer names are shortened (first letter only), like Binance
  res.json({ items: rows.map(r => ({ positive: !!r.positive, comment: r.comment || '', created_at: r.created_at, buyer: (String(r.first_name || '؟').trim().charAt(0) || '؟') + '***' })) });
});
router.post('/p2p/orders/:id/messages', requireAuth, (req, res) => {
  try {
    const { o, role } = p2pLoad(req, req.params.id);
    const body = String((req.body || {}).body || '').trim().slice(0, 1000);
    if (!body) throw p2pFail(400, 'اكتب رسالة');
    if (['released', 'cancelled', 'expired', 'resolved_buyer', 'resolved_agent'].includes(o.status) && role !== 'admin') throw p2pFail(409, 'الطلب مسكّر');
    db.prepare('INSERT INTO p2p_messages (order_id, sender_id, body) VALUES (?, ?, ?)').run(o.id, req.user.id, body);
    res.json({ ok: true });
  } catch (e) { p2pErr(res, e, 'msg'); }
});

// ---- agent ----
router.post('/p2p/agent/apply', requireAuth, (req, res) => {
  try {
    const b = req.body || {}; const ex = p2pAgentOf(req.user.id);
    if (ex && ['active', 'suspended'].includes(ex.status)) throw p2pFail(409, 'أنت مسجل كوكيل');
    const name = String(b.display_name || '').trim().slice(0, 40), phone = String(b.phone || '').trim().slice(0, 20), city = String(b.city || '').trim().slice(0, 40);
    const methods = p2pCleanMethods(b.methods);
    if (name.length < 3) throw p2pFail(400, 'اكتب اسم الوكيل (3 أحرف على الأقل)');
    if (!/^07\d{9}$/.test(phone.replace(/\s/g, ''))) throw p2pFail(400, 'رقم الهاتف لازم يبدي بـ07 ويكون 11 رقم');
    if (!methods.length) throw p2pFail(400, 'أضف وسيلة دفع وحدة على الأقل');
    if (ex) db.prepare("UPDATE p2p_agents SET display_name = ?, phone = ?, city = ?, note = ?, methods_json = ?, status = 'pending', updated_at = datetime('now') WHERE id = ?").run(name, phone, city, String(b.note || '').slice(0, 500), JSON.stringify(methods), ex.id);
    else db.prepare('INSERT INTO p2p_agents (user_id, display_name, phone, city, note, methods_json) VALUES (?, ?, ?, ?, ?, ?)').run(req.user.id, name, phone, city, String(b.note || '').slice(0, 500), JSON.stringify(methods));
    try { logAction({ actorId: req.user.id, action: 'p2p_agent_applied', targetType: 'p2p_agent', targetId: null, meta: { name } }); } catch (e) {}
    res.json({ ok: true });
  } catch (e) { p2pErr(res, e, 'apply'); }
});
router.post('/p2p/agent/id-doc', requireAuth, p2pRaw, (req, res) => {
  try {
    const a = p2pAgentOf(req.user.id); if (!a) throw p2pFail(400, 'قدّم طلب الوكالة أولًا');
    if (!Buffer.isBuffer(req.body) || req.body.length < 100) throw p2pFail(400, 'اختار صورة الهوية');
    const name = p2pSaveFile(req.body, 'id-' + a.id);
    db.prepare("UPDATE p2p_agents SET id_doc = ?, updated_at = datetime('now') WHERE id = ?").run(name, a.id);
    res.json({ ok: true });
  } catch (e) { p2pErr(res, e, 'iddoc'); }
});
router.put('/p2p/agent/methods', requireAuth, (req, res) => {
  try {
    const a = p2pAgentOf(req.user.id); if (!a || a.status !== 'active') throw p2pFail(403, 'حساب الوكيل غير مفعل');
    const methods = p2pCleanMethods((req.body || {}).methods); if (!methods.length) throw p2pFail(400, 'أضف وسيلة دفع وحدة على الأقل');
    db.prepare("UPDATE p2p_agents SET methods_json = ?, updated_at = datetime('now') WHERE id = ?").run(JSON.stringify(methods), a.id);
    res.json({ ok: true });
  } catch (e) { p2pErr(res, e, 'methods'); }
});
router.get('/p2p/agent/ads', requireAuth, (req, res) => {
  const a = p2pAgentOf(req.user.id); if (!a) return res.json({ ads: [] });
  res.json({ ads: db.prepare('SELECT * FROM p2p_ads WHERE agent_id = ? ORDER BY id DESC').all(a.id).map(x => ({ ...x, methods: JSON.parse(x.methods_json || '[]') })) });
});
function p2pAdInput(a, b) {
  const price = Math.round(Number(b.price_iqd)); const min = Math.round(Number(b.min_usd) * 100); const max = Math.round(Number(b.max_usd) * 100);
  const own = JSON.parse(a.methods_json || '[]').map(m => m.type);
  const methods = (Array.isArray(b.methods) ? b.methods : []).filter(m => own.includes(m));
  if (!(price >= 500 && price <= 5000)) throw p2pFail(400, 'سعر الدولار لازم يكون بين 500 و 5000 دينار');
  if (!(min >= 100) || !(max >= min) || max > 1000000) throw p2pFail(400, 'الحد الأدنى دولار واحد على الأقل، والأعلى أكبر من الأدنى');
  if (!methods.length) throw p2pFail(400, 'اختار وسيلة دفع من وسائلك');
  return { price, min, max, methods: JSON.stringify(methods), terms: String(b.terms || '').trim().slice(0, 500), side: b.side === 'buy' ? 'buy' : 'sell' };
}
router.post('/p2p/agent/ads', requireAuth, (req, res) => {
  try {
    const a = p2pAgentOf(req.user.id); if (!a || a.status !== 'active') throw p2pFail(403, 'حساب الوكيل غير مفعل');
    const v = p2pAdInput(a, req.body || {});
    if (db.prepare('SELECT COUNT(*) c FROM p2p_ads WHERE agent_id = ? AND active = 1 AND side = ?').get(a.id, v.side).c >= 3) throw p2pFail(409, 'الحد الأعلى 3 إعلانات فعالة من نفس النوع');
    const r = db.prepare('INSERT INTO p2p_ads (agent_id, price_iqd, min_cents, max_cents, methods_json, terms, side) VALUES (?, ?, ?, ?, ?, ?, ?)').run(a.id, v.price, v.min, v.max, v.methods, v.terms, v.side);
    res.json({ ok: true, id: Number(r.lastInsertRowid) });
  } catch (e) { p2pErr(res, e, 'ad-create'); }
});
router.patch('/p2p/agent/ads/:id', requireAuth, (req, res) => {
  try {
    const a = p2pAgentOf(req.user.id); if (!a || a.status !== 'active') throw p2pFail(403, 'حساب الوكيل غير مفعل');
    const ad = db.prepare('SELECT * FROM p2p_ads WHERE id = ? AND agent_id = ?').get(Number(req.params.id), a.id); if (!ad) throw p2pFail(404, 'الإعلان غير موجود');
    const b = req.body || {};
    if (b.active !== undefined && Object.keys(b).length === 1) { db.prepare("UPDATE p2p_ads SET active = ?, updated_at = datetime('now') WHERE id = ?").run(b.active ? 1 : 0, ad.id); return res.json({ ok: true }); }
    const v = p2pAdInput(a, b);
    db.prepare("UPDATE p2p_ads SET price_iqd = ?, min_cents = ?, max_cents = ?, methods_json = ?, terms = ?, updated_at = datetime('now') WHERE id = ?").run(v.price, v.min, v.max, v.methods, v.terms, ad.id);
    res.json({ ok: true });
  } catch (e) { p2pErr(res, e, 'ad-edit'); }
});

// ---- fix118: today's occasion (site decoration) and the new-year offer ----
router.get('/occasions/current', (req, res) => {
  try {
    const pr = require('../utils/promo');
    const uid = req.user && req.user.id;
    res.set('Cache-Control', 'no-store');
    res.json({ occasion: require('../utils/occasions').current(), promo: { active: pr.active(), percent: pr.OFFER.percent, ends_at: pr.OFFER.endsAt, eligible: uid ? pr.eligible(uid) : null } });
  } catch (e) { res.json({ occasion: null, promo: null }); }
});
router.get('/occasions/unsubscribe', (req, res) => {
  const uid = Number(req.query.u), ok = uid > 0 && require('../utils/occasionMailer').checkOptout(uid, req.query.t);
  if (ok) db.prepare('INSERT OR IGNORE INTO mail_optout (user_id) VALUES (?)').run(uid);
  res.set('Content-Type', 'text/html; charset=utf-8').status(ok ? 200 : 400).send('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Orbit</title><div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;max-width:480px;margin:60px auto;padding:28px;border-radius:18px;background:#0b2545;color:#fff;text-align:center;line-height:2"><h2 style="margin:0 0 8px">' + (ok ? 'تم إيقاف رسائل المناسبات' : 'الرابط غير صالح') + '</h2><p style="margin:0;color:#cfe0ee">' + (ok ? 'ما راح توصلك رسائل التهنئة بعد. رسائل حسابك المهمة (مثل رمز التحقق) تبقى توصلك.' : 'افتح الرابط من الرسالة نفسها.') + '</p><p><a href="https://orbitiraq.com" style="color:#fcd535">رجوع لأوربت</a></p></div>');
});

// ---- spend Orbit balance on a course ----
router.post('/p2p/pay-course', requireAuth, (req, res) => {
  try {
    const slug = String((req.body || {}).slug || '');
    const sp = require('../utils/p2pSpend');
    const key = sp.readKey(req);
    const out = db.transaction(() => {
      sp.claimKey(req.user.id, key, 'pay-course');
      const c = db.prepare("SELECT * FROM courses WHERE slug = ? AND status = 'active'").get(slug);
      if (!c) throw p2pFail(404, 'الكورس غير متاح');
      let price = c.price_cents;
      try { price = require('../utils/pricing').calculateCoursePrice(req.user.id, c).finalPriceCents; } catch (e) {}
      const sub = db.prepare('SELECT * FROM subscriptions WHERE user_id = ? AND course_id = ?').get(req.user.id, c.id);
      if (sub && sub.status === 'active') throw sp.fail(409, 'الكورس مفعل عندك', 'already_active');
      // fix74: the same helper as every other balance purchase (daily cap, balance, ledger, duplicate window).
      const led = { lastInsertRowid: sp.spend(req.user.id, price, 'course:' + c.slug, { dedupe: 'course:' + c.slug }) };
      const proof = 'orbit-balance:' + led.lastInsertRowid;
      let subId;
      if (sub) { db.prepare("UPDATE subscriptions SET status = 'pending', proof_image_url = ?, price_paid_cents = ?, rejection_reason = NULL, updated_at = datetime('now') WHERE id = ?").run(proof, price, sub.id); subId = sub.id; }
      else subId = Number(db.prepare("INSERT INTO subscriptions (user_id, course_id, status, proof_image_url, price_paid_cents) VALUES (?, ?, 'pending', ?, ?)").run(req.user.id, c.id, proof, price).lastInsertRowid);
      // ORBIT_P2P_BALANCE_ACTIVATION_V2 (review C4): like Binance, paying from balance
      // activates the course at once, because the balance was already deducted in this
      // same transaction. The approval is recorded as the system (reviewed_by NULL),
      // never as the buyer.
      db.prepare("UPDATE subscriptions SET purchase_source = 'orbit_balance' WHERE id = ?").run(subId);
      require('../utils/subscriptionService').approveSubscription(subId, null);
      return { price, slug: c.slug, subscriptionId: subId, status: 'active' };
    })();
    try { logAction({ actorId: req.user.id, action: 'course_paid_orbit_balance', targetType: 'course', targetId: null, meta: out }); } catch (e) {}
    res.json({ ok: true, status: 'active', message: 'تم الدفع من رصيدك وتفعيل الكورس.', paid_cents: out.price, balance_cents: p2pBalance(req.user.id) });
  } catch (e) { p2pErr(res, e, 'pay-course'); }
});

// ---- fix73: P2P only. One helper takes money from the buyer's balance (daily cap, ledger),
// used by the membership and publishing-access purchases below (courses use pay-course above).
function p2pSpend(userId, price, note) { return require('../utils/p2pSpend').spend(userId, price, note); }

router.post('/p2p/pay-membership', requireAuth, (req, res) => {
  try {
    const tierCode = String((req.body || {}).tierCode || '');
    const cycle = (req.body || {}).billingCycle === 'annual' ? 'annual' : 'monthly';
    const sp = require('../utils/p2pSpend');
    const key = sp.readKey(req);
    const out = db.transaction(() => {
      sp.claimKey(req.user.id, key, 'pay-membership');
      const tier = db.prepare('SELECT * FROM membership_tiers WHERE code = ?').get(tierCode);
      if (!tier) throw p2pFail(404, 'الباقة غير موجودة');
      // fix74 (third review, part 1 point 3): buying a plan used to expire the active one at once,
      // so its paid days were lost. Now an account with an active plan cannot buy another; it can
      // buy again when the plan ends. The page shows this before the button (orbit-p2p-only.js).
      const act = db.prepare("SELECT um.expires_at, t.code, t.name_ar, t.sort_order FROM user_memberships um JOIN membership_tiers t ON t.id = um.tier_id WHERE um.user_id = ? AND um.status = 'active' AND (um.expires_at IS NULL OR datetime(um.expires_at) > datetime('now')) ORDER BY um.id DESC LIMIT 1").get(req.user.id);
      // fix100: in the last RENEW_WINDOW_DAYS days the plan can be renewed, or moved up a tier.
      // The new period is added after the current end date, so no paid day is lost;
      // a higher tier starts at once (its benefits begin now). A lower tier waits for the end.
      const RENEW_DAYS = require('../utils/membershipInsights').RENEW_WINDOW_DAYS;
      const utc = (v) => { const t = String(v || ''); return new Date(/^\d{4}-\d\d-\d\d \d/.test(t) ? t.replace(' ', 'T') + 'Z' : t).getTime(); }; // SQLite datetime() has no zone: it is UTC
      const leftMs = act && act.expires_at ? utc(act.expires_at) - Date.now() : Infinity;
      const renewing = !!act && leftMs <= RENEW_DAYS * 86400000 && Number(tier.sort_order) >= Number(act.sort_order);
      // fix114: before the window, a higher tier is an upgrade: pay the difference for the days left,
      // the new tier starts now and keeps the current end date (and the current billing cycle).
      if (act && !renewing && Number(tier.sort_order) > Number(act.sort_order)) {
        const ins = require('../utils/membershipInsights');
        const cur = db.prepare('SELECT um.*, t.id tid FROM user_memberships um JOIN membership_tiers t ON t.id = um.tier_id WHERE um.user_id = ? AND um.status = ? ORDER BY um.id DESC LIMIT 1').get(req.user.id, 'active');
        const fromTier = db.prepare('SELECT * FROM membership_tiers WHERE id = ?').get(cur.tid);
        const q = ins.upgradeQuote(cur, fromTier, tier);
        q.diff_cents = require('../utils/promo').apply(req.user.id, q.diff_cents); // fix118: the new-year offer
        if (!(q.diff_cents > 0)) throw p2pFail(400, 'سعر الترقية غير صالح');
        const led = sp.spend(req.user.id, q.diff_cents, 'membership-upgrade:' + act.code + '>' + tier.code + ':' + q.cycle, { dedupe: 'membership', cap: sp.membershipCap() });
        const id = Number(db.prepare("INSERT INTO user_memberships (user_id, tier_id, status, payment_method, billing_cycle, proof_image_url) VALUES (?, ?, 'pending', 'orbit_balance', ?, ?)").run(req.user.id, tier.id, q.cycle, 'orbit-balance:' + led).lastInsertRowid);
        require('../utils/membershipService').approveMembership(id, null);
        db.prepare('UPDATE user_memberships SET expires_at = ?, price_paid_cents = ? WHERE id = ?').run(cur.expires_at, q.diff_cents, id);
        // the referral commission (held for an admin) is on what was paid now, not the plan's full price
        db.prepare("UPDATE p2p_held_commissions SET amount_paid_cents = ? WHERE source_type = 'membership' AND source_id = ?").run(q.diff_cents, id);
        return { price: q.diff_cents, membershipId: id, tier: tier.code, cycle: q.cycle, renewed: true, upgraded: true, difference: true, expiresAt: cur.expires_at };
      }
      if (act && !renewing) {
        const lower = leftMs <= RENEW_DAYS * 86400000;
        const e = sp.fail(409, lower
          ? 'باقتك ' + (act.name_ar || act.code) + ' فعالة لغاية ' + String(act.expires_at || '').slice(0, 10) + '. الباقة الأقل تكدر تختارها بعد ما تنتهي باقتك.'
          : 'عندك باقة ' + (act.name_ar || act.code) + ' فعالة لغاية ' + String(act.expires_at || '').slice(0, 10) + '. التجديد يفتح قبل نهايتها بـ ' + RENEW_DAYS + ' أيام، حتى ما تضيع أيامك المدفوعة.', 'active_membership');
        e.expiresAt = act.expires_at; throw e;
      }
      const price = require('../utils/promo').apply(req.user.id, cycle === 'annual' ? (tier.annual_price_cents || tier.monthly_price_cents * 12) : tier.monthly_price_cents); // fix118: the new-year offer
      if (!(price > 0)) throw p2pFail(400, 'سعر الباقة غير صالح');
      // point 5 (platform decision): plans have a higher daily cap ($1000 by default) so the annual Diamond plan can be bought.
      const led = sp.spend(req.user.id, price, 'membership:' + tier.code + ':' + cycle, { dedupe: 'membership:', cap: sp.membershipCap() });
      const id = Number(db.prepare("INSERT INTO user_memberships (user_id, tier_id, status, payment_method, billing_cycle, proof_image_url) VALUES (?, ?, 'pending', 'orbit_balance', ?, ?)").run(req.user.id, tier.id, cycle, 'orbit-balance:' + led).lastInsertRowid);
      // Like pay-course: the money is already deducted in this transaction, so it activates at once, as the system.
      // The referral commission on it is held for an admin (membershipService, point 4).
      require('../utils/membershipService').approveMembership(id, null);
      // fix118: what was charged (the offer can lower it) is kept on the plan, and the held referral
      // commission is on that amount, not on the list price
      db.prepare('UPDATE user_memberships SET price_paid_cents = ? WHERE id = ?').run(price, id);
      db.prepare("UPDATE p2p_held_commissions SET amount_paid_cents = ? WHERE source_type = 'membership' AND source_id = ?").run(price, id);
      let expiresAt = null;
      if (renewing) {
        // approveMembership counted the period from now; count it from the old end date instead.
        const days = cycle === 'annual' ? 365 : 30;
        expiresAt = new Date(utc(act.expires_at) + days * 86400000).toISOString();
        db.prepare('UPDATE user_memberships SET expires_at = ? WHERE id = ?').run(expiresAt, id);
      }
      return { price, membershipId: id, tier: tier.code, cycle, renewed: renewing, upgraded: renewing && tier.code !== act.code, expiresAt };
    })();
    try { logAction({ actorId: req.user.id, action: 'membership_paid_orbit_balance', targetType: 'user_membership', targetId: out.membershipId, meta: out }); } catch (e) {}
    res.json({ ok: true, status: 'active', difference: !!out.difference, message: out.renewed ? (out.upgraded ? 'تمت الترقية، ومزايا باقتك الجديدة تبدأ الآن.' : 'تم تجديد باقتك.') : 'تم الدفع من رصيدك وتفعيل الباقة.', renewed: out.renewed, upgraded: out.upgraded, expires_at: out.expiresAt, paid_cents: out.price, balance_cents: p2pBalance(req.user.id) });
  } catch (e) { p2pErr(res, e, 'pay-membership'); }
});

// fix74: the same function as POST /api/publish/access/request (utils/publishAccess): refused while access is active.
router.post('/p2p/pay-publish-access', requireAuth, (req, res) => {
  try {
    const sp = require('../utils/p2pSpend');
    const key = sp.readKey(req);
    const out = db.transaction(() => { sp.claimKey(req.user.id, key, 'publish-access'); return require('../utils/publishAccess').payFromBalance(req.user.id); })();
    try { logAction({ actorId: req.user.id, action: 'publish_access_paid_orbit_balance', targetType: 'orbit_publish_access_request', targetId: out.requestId, meta: out }); } catch (e) {}
    res.json({ ok: true, status: 'active', expiresAt: out.expiresAt, paid_cents: out.price, balance_cents: p2pBalance(req.user.id) });
  } catch (e) { p2pErr(res, e, 'pay-publish-access'); }
});

// ---- admin: daily check of P2P money and held referral commissions (second review) ----
router.get('/admin/p2p/reconciliation', orbitAdminOnly, (req, res) => {
  try { res.json(require('../utils/p2pReconcile').reconcile(req.query.day)); } catch (e) { p2pErr(res, e, 'reconcile'); }
});
router.get('/admin/p2p/held-commissions', orbitAdminOnly, (req, res) => {
  const st = ['pending', 'released', 'rejected'].includes(String(req.query.status)) ? String(req.query.status) : 'pending';
  // fix74: held commissions come from courses (subscription) and plans (membership).
  res.json({ items: db.prepare(`SELECT h.*, u.email buyer_email, c.slug course, t.code membership_tier, r.referrer_id,
        COALESCE(c.slug, 'membership:' || t.code) item
      FROM p2p_held_commissions h JOIN users u ON u.id = h.buyer_user_id
      LEFT JOIN subscriptions s ON h.source_type = 'subscription' AND s.id = h.source_id
      LEFT JOIN courses c ON c.id = s.course_id
      LEFT JOIN user_memberships um ON h.source_type = 'membership' AND um.id = h.source_id
      LEFT JOIN membership_tiers t ON t.id = um.tier_id
      LEFT JOIN referrals r ON r.referred_id = h.buyer_user_id
      WHERE h.status = ? ORDER BY h.id DESC LIMIT 500`).all(st) });
});
router.post('/admin/p2p/held-commissions/:id/:decision', orbitAdminOnly, (req, res) => {
  try {
    const decision = String(req.params.decision);
    if (!['release', 'reject'].includes(decision)) throw p2pFail(400, 'release أو reject');
    const note = String((req.body || {}).note || '').trim().slice(0, 300) || null;
    const out = db.transaction(() => {
      const h = db.prepare('SELECT * FROM p2p_held_commissions WHERE id = ?').get(Number(req.params.id));
      if (!h) throw p2pFail(404, 'غير موجود');
      if (h.status !== 'pending') throw p2pFail(409, 'تمت مراجعتها سابقًا');
      const ref = db.prepare('SELECT referrer_id FROM referrals WHERE referred_id = ?').get(h.buyer_user_id);
      if (Number(h.buyer_user_id) === Number(req.user.id) || (ref && Number(ref.referrer_id) === Number(req.user.id))) throw p2pFail(409, 'ما تكدر تراجع عمولة تخصك');
      db.prepare("UPDATE p2p_held_commissions SET status = ?, reviewed_by = ?, reviewed_at = datetime('now'), note = ? WHERE id = ? AND status = 'pending'").run(decision === 'release' ? 'released' : 'rejected', req.user.id, note, h.id);
      let credited = null;
      if (decision === 'release') credited = require('../utils/referral').creditReferralCommissionIfEligible({ buyerUserId: h.buyer_user_id, amountPaidCents: h.amount_paid_cents, sourceType: h.source_type || 'subscription', sourceId: h.source_id || h.subscription_id });
      return { id: h.id, status: decision === 'release' ? 'released' : 'rejected', credited: !!credited };
    })();
    try { logAction({ actorId: req.user.id, action: 'p2p_held_commission_' + out.status, targetType: 'p2p_held_commission', targetId: out.id, meta: { note } }); } catch (e) {}
    res.json({ ok: true, ...out });
  } catch (e) { p2pErr(res, e, 'held-commission'); }
});

// ---- admin ----
router.get('/admin/p2p/agents', orbitAdminOnly, (req, res) => {
  const rows = db.prepare('SELECT a.*, u.email FROM p2p_agents a JOIN users u ON u.id = a.user_id ORDER BY CASE a.status WHEN \'pending\' THEN 0 ELSE 1 END, a.id DESC').all();
  res.json({ agents: rows.map(a => ({ ...a, methods: JSON.parse(a.methods_json || '[]'), stats: p2pStats(a.id), has_id_doc: !!a.id_doc })) });
});
router.get('/admin/p2p/agents/:id/id-doc', orbitAdminOnly, (req, res) => {
  const a = db.prepare('SELECT id_doc FROM p2p_agents WHERE id = ?').get(Number(req.params.id)); p2pSendFile(res, a && a.id_doc);
});
router.post('/admin/p2p/agents/:id/status', orbitAdminOnly, (req, res) => {
  const st = String((req.body || {}).status || ''); if (!['active', 'rejected', 'suspended'].includes(st)) return res.status(400).json({ error: 'bad_status' });
  const a = db.prepare('SELECT * FROM p2p_agents WHERE id = ?').get(Number(req.params.id)); if (!a) return res.status(404).json({ error: 'not_found' });
  if (Number(a.user_id) === Number(req.user.id)) return res.status(409).json({ error: 'self_review', message: 'ما تكدر تغيّر حالة حساب الوكيل مالتك' });
  db.prepare("UPDATE p2p_agents SET status = ?, admin_note = ?, approved_at = CASE WHEN ? = 'active' THEN COALESCE(approved_at, datetime('now')) ELSE approved_at END, updated_at = datetime('now') WHERE id = ?").run(st, String((req.body || {}).note || '').slice(0, 300) || null, st, a.id);
  if (st !== 'active') db.prepare('UPDATE p2p_ads SET active = 0 WHERE agent_id = ?').run(a.id);
  try { logAction({ actorId: req.user.id, action: 'p2p_agent_status', targetType: 'p2p_agent', targetId: a.id, meta: { status: st } }); } catch (e) {}
  p2pMail(a.user_id, st === 'active' ? 'تم قبولك كوكيل' : 'تحديث حساب الوكيل', st === 'active' ? '<p>تم قبولك كوكيل P2P في أوربت. اشحن رصيدك عند الإدارة، وبعدين نزّل إعلانك من لوحة الوكيل.</p>' : '<p>تم تحديث حالة حساب الوكيل إلى: ' + st + '</p>');
  res.json({ ok: true });
});
router.post('/admin/p2p/agents/:id/balance', orbitAdminOnly, (req, res) => {
  try {
    const cents = Math.round(Number((req.body || {}).amount_usd) * 100); const note = String((req.body || {}).note || '').trim().slice(0, 300);
    if (!cents) throw p2pFail(400, 'اكتب المبلغ (موجب للشحن، سالب للسحب)');
    if (!note) throw p2pFail(400, 'اكتب ملاحظة (مثلًا: وصل تحويل زين كاش رقم...)');
    db.transaction(() => {
      const a = db.prepare('SELECT * FROM p2p_agents WHERE id = ?').get(Number(req.params.id)); if (!a) throw p2pFail(404, 'الوكيل غير موجود');
      if (Number(a.user_id) === Number(req.user.id)) throw p2pFail(409, 'ما تكدر تشحن أو تسحب من رصيد الوكيل مالتك');
      if (a.balance_cents + cents < a.locked_cents) throw p2pFail(409, 'أقصى مبلغ تكدر تسحبه هسه ' + (Math.max(0, a.balance_cents - a.locked_cents) / 100).toFixed(2) + '$ (الباقي محجوز بطلبات مفتوحة أو غير موجود)');
      db.prepare("UPDATE p2p_agents SET balance_cents = balance_cents + ?, updated_at = datetime('now') WHERE id = ?").run(cents, a.id);
      db.prepare('INSERT INTO p2p_ledger (kind, agent_id, amount_cents, note, created_by) VALUES (?, ?, ?, ?, ?)').run(cents > 0 ? 'topup' : 'withdraw', a.id, cents, note, req.user.id);
    })();
    try { logAction({ actorId: req.user.id, action: 'p2p_agent_balance', targetType: 'p2p_agent', targetId: Number(req.params.id), meta: { cents, note } }); } catch (e) {}
    res.json({ ok: true });
  } catch (e) { p2pErr(res, e, 'balance'); }
});
router.get('/admin/p2p/agents/:id/ledger', orbitAdminOnly, (req, res) => {
  res.json({ items: db.prepare('SELECT l.*, u.email by_email FROM p2p_ledger l LEFT JOIN users u ON u.id = l.created_by WHERE l.agent_id = ? ORDER BY l.id DESC LIMIT 100').all(Number(req.params.id)) });
});
router.get('/admin/p2p/orders', orbitAdminOnly, (req, res) => {
  p2pSweep();
  const st = String(req.query.status || '');
  const rows = db.prepare(`SELECT o.*, a.display_name agent_name, u.email buyer_email FROM p2p_orders o JOIN p2p_agents a ON a.id = o.agent_id JOIN users u ON u.id = o.buyer_id
    ${st ? 'WHERE o.status = ?' : ''} ORDER BY CASE o.status WHEN 'appeal' THEN 0 WHEN 'paid' THEN 1 ELSE 2 END, o.id DESC LIMIT 200`).all(...(st ? [st] : []));
  res.json({ orders: rows });
});
router.post('/admin/p2p/orders/:id/resolve', orbitAdminOnly, (req, res) => {
  try {
    const to = String((req.body || {}).to || ''); const note = String((req.body || {}).note || '').trim().slice(0, 500);
    if (!['buyer', 'agent'].includes(to)) throw p2pFail(400, 'اختار لمن يروح الرصيد');
    if (!note) throw p2pFail(400, 'اكتب سبب القرار');
    db.transaction(() => {
      const o = db.prepare('SELECT * FROM p2p_orders WHERE id = ?').get(Number(req.params.id)); if (!o) throw p2pFail(404, 'الطلب غير موجود');
      if (!['appeal', 'paid'].includes(o.status)) throw p2pFail(409, 'الطلب مو بحالة اعتراض');
      { const ag = db.prepare('SELECT user_id FROM p2p_agents WHERE id = ?').get(o.agent_id); if (Number(o.buyer_id) === Number(req.user.id) || (ag && Number(ag.user_id) === Number(req.user.id))) throw p2pFail(409, 'ما تكدر تحكم بطلب إنت طرف بيه. لازم أدمن ثاني يحكم'); }
      if (o.side === 'buy') {
        // cash-out: 'buyer' = the user gets the held balance back (the agent did not pay); 'agent' = the agent paid, the balance is his.
        if (to === 'buyer') { p2pUnlock(o, 'resolved_buyer', 'admin'); p2pSys(o.id, 'قرار الإدارة: رجع الرصيد لصاحب طلب السحب. السبب: ' + note); }
        else { p2pRelease(o, req.user.id, 'admin'); db.prepare("UPDATE p2p_orders SET status = 'resolved_agent' WHERE id = ?").run(o.id); p2pSys(o.id, 'قرار الإدارة: الرصيد للوكيل لأن التحويل وصل. السبب: ' + note); }
      } else if (to === 'buyer') { p2pRelease(o, req.user.id, 'admin'); db.prepare("UPDATE p2p_orders SET status = 'resolved_buyer' WHERE id = ?").run(o.id); p2pSys(o.id, 'قرار الإدارة: تحرر الرصيد للمشتري. السبب: ' + note); }
      else { p2pUnlock(o, 'resolved_agent', 'admin'); p2pSys(o.id, 'قرار الإدارة: رجع الرصيد للوكيل. السبب: ' + note); }
      db.prepare("UPDATE p2p_orders SET resolved_by = ?, resolution = ?, resolution_note = ?, updated_at = datetime('now') WHERE id = ?").run(req.user.id, to, note, o.id);
    })();
    try { logAction({ actorId: req.user.id, action: 'p2p_appeal_resolved', targetType: 'p2p_order', targetId: Number(req.params.id), meta: { to, note } }); } catch (e) {}
    res.json({ ok: true });
  } catch (e) { p2pErr(res, e, 'resolve'); }
});
// ===================== end orbit-p2p-v1 =====================

// orbit-fix24: multipart single-file reader (server only accepts multipart for uploads)
function orbitMultipartFile(req) {
  const buf = req.body;
  if (!Buffer.isBuffer(buf)) return null;
  const m = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(req.headers['content-type'] || '');
  if (!m) return null;
  const boundary = Buffer.from('--' + (m[1] || m[2]).trim());
  let pos = buf.indexOf(boundary);
  while (pos !== -1) {
    const start = pos + boundary.length;
    const next = buf.indexOf(boundary, start);
    if (next === -1) break;
    const part = buf.slice(start, next);
    const sep = part.indexOf('\r\n\r\n');
    if (sep !== -1) {
      const head = part.slice(0, sep).toString('utf8');
      if (/filename=/i.test(head)) {
        let body = part.slice(sep + 4);
        if (body.length >= 2 && body[body.length - 2] === 0x0D && body[body.length - 1] === 0x0A) body = body.slice(0, body.length - 2);
        return body;
      }
    }
    pos = next;
  }
  return null;
}


// ===================== orbit-monitor-v1: error & performance monitoring =====================
// review M-m: the monitoring tables are created by migration 035, never at startup.
const MON_KINDS = { js_error: 'خطأ بالكود', api_fail: 'فشل طلب بيانات', api_slow: 'طلب بيانات بطيء', page_slow: 'صفحة بطيئة', resource_fail: 'ملف ما تحمّل', net_offline: 'انقطاع إنترنت', server_error: 'خطأ بالسيرفر', server_slow: 'السيرفر بطيء', custom: 'ملاحظة' };
const monRate = new Map();
let monPending = [], monTimer = null, monLastMail = 0, monLastPrune = 0;
function monRole(user) {
  if (!user) return 'زائر';
  if (user.role === 'admin') return 'إدارة';
  try { if (db.prepare("SELECT 1 FROM instructor_user_links WHERE user_id = ? AND status = 'active'").get(user.id)) return 'مدرب'; } catch (e) {}
  try { if (db.prepare('SELECT 1 FROM research_expert_profiles WHERE user_id = ? AND active = 1').get(user.id)) return 'خبير'; } catch (e) {}
  try { if (db.prepare("SELECT 1 FROM subscriptions WHERE user_id = ? AND status = 'active'").get(user.id)) return 'متدرب'; } catch (e) {}
  return 'مستخدم مسجل';
}
function monUA(ua) {
  ua = String(ua || '');
  const device = /iPhone|iPad|iPod/i.test(ua) ? 'iOS' : /Android/i.test(ua) ? 'Android' : /Windows/i.test(ua) ? 'Windows' : /Mac OS/i.test(ua) ? 'Mac' : 'آخر';
  const browser = /Edg\//.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : /Firefox\//.test(ua) ? 'Firefox' : 'آخر';
  return { device, browser };
}
function monFingerprint(kind, title, page) {
  const t = String(title).replace(/\d{2,}/g, 'N').replace(/:id|:hash/g, '').slice(0, 200);
  const p = (kind === 'page_slow' || kind === 'js_error' || kind === 'resource_fail') ? String(page || '').replace(/\?.*$/, '') : '';
  return require('crypto').createHash('sha1').update(kind + '|' + t + '|' + p).digest('hex');
}
function monNotify(issue, why) {
  monPending.push({ id: issue.id, kind: issue.kind, title: issue.title, page: issue.page, why });
  if (monTimer) return;
  const wait = Math.max(0, 10 * 60000 - (Date.now() - monLastMail));
  monTimer = setTimeout(() => {
    monTimer = null; const list = monPending.splice(0, 30); if (!list.length) return; monLastMail = Date.now();
    try {
      const admins = db.prepare("SELECT email FROM users WHERE role = 'admin' AND status = 'active'").all().map(r => r.email).filter(Boolean);
      const { sendMail } = require('../utils/mailer');
      const rows = list.map(x => '<li><b>' + (MON_KINDS[x.kind] || x.kind) + '</b> — ' + String(x.title).replace(/</g, '&lt;') + '<br><small>' + (x.page || '') + ' — ' + x.why + '</small></li>').join('');
      for (const to of admins) sendMail({ to, subject: 'Orbit | تنبيه مراقبة: ' + list.length + ' مشكلة تحتاج نظرة', html: '<div dir="rtl" style="font-family:Tahoma,Arial;line-height:1.9"><p>نظام المراقبة لاحظ:</p><ul>' + rows + '</ul><p><a href="https://dashboard.orbitiraq.com/admin.html">افتحي قسم مراقبة النظام بالداشبورد</a></p></div>' }).catch(() => {});
    } catch (e) { console.error('[monitor mail]', e.message); }
  }, wait);
  monTimer.unref && monTimer.unref();
}
function monRecord(ev, user, ua, ipKey) {
  const kind = MON_KINDS[ev.kind] ? ev.kind : 'custom';
  const title = String(ev.title || '').slice(0, 300) || kind;
  const page = String(ev.page || '').slice(0, 200);
  const fp = monFingerprint(kind, title, page);
  let issue = db.prepare('SELECT * FROM orbit_issues WHERE fingerprint = ?').get(fp);
  if (!issue) {
    const r = db.prepare('INSERT INTO orbit_issues (fingerprint, kind, title, page, count) VALUES (?, ?, ?, ?, 1)').run(fp, kind, title, page);
    issue = { id: Number(r.lastInsertRowid), kind, title, page, count: 1, status: 'new' };
    if (kind !== 'net_offline') monNotify(issue, 'مشكلة جديدة');
  } else {
    const reopen = issue.status === 'resolved';
    db.prepare("UPDATE orbit_issues SET count = count + 1, last_seen = datetime('now'), status = CASE WHEN status = 'resolved' THEN 'new' ELSE status END, reopened = reopened + ? WHERE id = ?").run(reopen ? 1 : 0, issue.id);
    const c = issue.count + 1;
    if (reopen) monNotify(issue, 'رجعت بعد ما انحلت');
    else if (kind !== 'net_offline' && [10, 100, 1000].includes(c)) monNotify(issue, 'وصلت ' + c + ' مرة');
  }
  const n = ev.net || {}; const u = monUA(ua);
  db.prepare('INSERT INTO orbit_issue_events (issue_id, user_key, role, page, net_type, online, rtt, device, browser, duration_ms, detail_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(issue.id, user ? 'u' + user.id : ipKey, ipKey === 'server' ? 'السيرفر' : (user && user.__monRole ? user.__monRole : monRole(user)), page, n.type ? String(n.type).slice(0, 10) : null, n.online === false ? 0 : 1, Number(n.rtt) || null,
      u.device, u.browser, Number(ev.duration_ms) || null, JSON.stringify(ev.detail || {}).slice(0, 2000));
}
function monPrune() {
  if (Date.now() - monLastPrune < 6 * 3600000) return; monLastPrune = Date.now();
  try { db.prepare("DELETE FROM orbit_issue_events WHERE created_at < datetime('now', '-30 days')").run(); } catch (e) {}
}
global.orbitRecordServerEvent = function (ev) {
  try { monRecord(ev, null, 'server', 'server'); } catch (e) { console.error('[monitor server]', e.message); }
};
router.post('/telemetry', attachUser, (req, res) => {
  try {
    const ip = String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim();
    const ipKey = 'ip' + require('crypto').createHash('sha1').update(ip + 'orbit').digest('hex').slice(0, 12);
    const now = Date.now(); const r = monRate.get(ipKey) || { t: now, n: 0 };
    if (now - r.t > 60000) { r.t = now; r.n = 0; }
    const events = Array.isArray((req.body || {}).events) ? req.body.events.slice(0, 40) : [];
    if (r.n + events.length > 150) return res.status(204).end();
    r.n += events.length; monRate.set(ipKey, r);
    if (monRate.size > 5000) monRate.clear();
    if (req.user) req.user.__monRole = monRole(req.user);
    db.transaction(() => { for (const ev of events) monRecord(ev || {}, req.user, req.headers['user-agent'], ipKey); })();
    monPrune();
    res.status(204).end();
  } catch (e) { console.error('[telemetry]', e.message); res.status(204).end(); }
});
router.get('/admin/monitor/summary', orbitAdminOnly, (req, res) => {
  const k = db.prepare("SELECT i.kind, COUNT(*) c FROM orbit_issue_events e JOIN orbit_issues i ON i.id = e.issue_id WHERE e.created_at > datetime('now','-1 day') GROUP BY i.kind").all();
  const users = db.prepare("SELECT COUNT(DISTINCT user_key) c FROM orbit_issue_events WHERE created_at > datetime('now','-1 day') AND user_key <> 'server'").get().c;
  const open = db.prepare("SELECT COUNT(*) c FROM orbit_issues WHERE status IN ('new','investigating')").get().c;
  const hourly = db.prepare("SELECT strftime('%H', created_at, '+3 hours') h, COUNT(*) c FROM orbit_issue_events WHERE created_at > datetime('now','-1 day') GROUP BY h ORDER BY h").all();
  res.json({ by_kind: k, affected_users_24h: users, open_issues: open, hourly, kinds: MON_KINDS });
});
router.get('/admin/monitor/issues', orbitAdminOnly, (req, res) => {
  const st = String(req.query.status || 'open');
  const where = st === 'open' ? "status IN ('new','investigating')" : st === 'all' ? '1=1' : 'status = ?';
  const args = (st === 'open' || st === 'all') ? [] : [st];
  const rows = db.prepare(`SELECT * FROM orbit_issues WHERE ${where} ORDER BY CASE status WHEN 'new' THEN 0 WHEN 'investigating' THEN 1 ELSE 2 END, last_seen DESC LIMIT 200`).all(...args);
  const out = rows.map(i => {
    const agg = db.prepare("SELECT COUNT(*) n, COUNT(DISTINCT user_key) users, SUM(CASE WHEN online = 0 OR net_type IN ('slow-2g','2g','3g') OR rtt > 600 THEN 1 ELSE 0 END) weak, AVG(duration_ms) avg_ms FROM orbit_issue_events WHERE issue_id = ? AND created_at > datetime('now','-7 days')").get(i.id);
    const roles = db.prepare("SELECT role, COUNT(*) c FROM orbit_issue_events WHERE issue_id = ? AND created_at > datetime('now','-7 days') GROUP BY role ORDER BY c DESC").all(i.id);
    const pages = db.prepare("SELECT page, COUNT(*) c FROM orbit_issue_events WHERE issue_id = ? AND created_at > datetime('now','-7 days') GROUP BY page ORDER BY c DESC LIMIT 3").all(i.id);
    let cause;
    if (i.kind === 'net_offline') cause = 'انقطاع إنترنت عند المستخدم';
    else if (i.kind === 'server_error') cause = 'خطأ بالسيرفر (كود الخلفية)';
    else if (i.kind === 'server_slow') cause = 'بطء بمعالجة البيانات بالسيرفر';
    else if (agg.n && agg.weak / agg.n >= 0.6) cause = 'غالبًا ضعف إنترنت عند المستخدمين';
    else if (i.kind === 'js_error') cause = 'خطأ بكود الصفحة';
    else if (i.kind === 'api_fail') cause = 'مشكلة بنقل البيانات بين الصفحة والسيرفر';
    else if (i.kind === 'resource_fail') cause = 'ملف أو صورة مفقودة أو رابطها غلط';
    else cause = 'بطء بالصفحة أو السيرفر';
    return { ...i, kind_name: MON_KINDS[i.kind] || i.kind, week: agg, roles, pages, cause };
  });
  res.json({ issues: out });
});
router.get('/admin/monitor/issues/:id/events', orbitAdminOnly, (req, res) => {
  res.json({ events: db.prepare('SELECT role, page, net_type, online, rtt, device, browser, duration_ms, detail_json, created_at FROM orbit_issue_events WHERE issue_id = ? ORDER BY id DESC LIMIT 25').all(Number(req.params.id)) });
});
router.patch('/admin/monitor/issues/:id', orbitAdminOnly, (req, res) => {
  const st = String((req.body || {}).status || '');
  if (!['new', 'investigating', 'resolved', 'ignored'].includes(st)) return res.status(400).json({ error: 'bad_status' });
  db.prepare("UPDATE orbit_issues SET status = ?, note = COALESCE(?, note), resolved_at = CASE WHEN ? = 'resolved' THEN datetime('now') ELSE resolved_at END WHERE id = ?").run(st, (req.body || {}).note ? String(req.body.note).slice(0, 500) : null, st, Number(req.params.id));
  res.json({ ok: true });
});
// ===================== end orbit-monitor-v1 =====================

/* orbit-fix28-membership-cancel */
function orbitMemTierName(tid) {
  for (const t of ['membership_tiers', 'tiers']) { try { const r = db.prepare('SELECT name_ar FROM ' + t + ' WHERE id = ?').get(tid); if (r) return r.name_ar; } catch (e) {} }
  return '';
}
function orbitCancelMembershipRow(id) {
  for (const st of ['cancelled', 'canceled', 'expired']) {
    try { db.prepare("UPDATE user_memberships SET status = ?, expires_at = datetime('now') WHERE id = ? AND status = 'active'").run(st, id); return st; }
    catch (e) { if (!/CHECK/i.test(String(e.message))) throw e; }
  }
  throw new Error('no_cancel_status');
}
// fix100: the consultations students ask for from their plan card, for the admin.
router.get('/admin/consultations', orbitAdminOnly, (req, res) => {
  const rows = db.prepare(`SELECT c.*, u.email, u.first_name, u.last_name,
      (SELECT t.name_ar FROM user_memberships um JOIN membership_tiers t ON t.id = um.tier_id WHERE um.user_id = c.user_id AND um.status = 'active' ORDER BY um.id DESC LIMIT 1) tier_name
    FROM consultations c LEFT JOIN users u ON u.id = c.user_id ORDER BY (c.status = 'pending') DESC, c.id DESC LIMIT 300`).all();
  res.json({ consultations: rows, pending: rows.filter((r) => r.status === 'pending').length });
});
router.post('/admin/consultations/:id', orbitAdminOnly, (req, res) => {
  const b = req.body || {}; const st = String(b.status || '');
  if (!['pending', 'scheduled', 'completed', 'cancelled'].includes(st)) return res.status(400).json({ error: 'invalid_status', message: 'حالة غير صالحة' });
  const at = b.scheduledAt ? String(b.scheduledAt).slice(0, 40) : null;
  const notes = b.notes != null ? String(b.notes).slice(0, 1000) : null;
  const r = db.prepare('UPDATE consultations SET status = ?, scheduled_at = COALESCE(?, scheduled_at), notes = COALESCE(?, notes) WHERE id = ?').run(st, at, notes, Number(req.params.id));
  if (!r.changes) return res.status(404).json({ error: 'not_found', message: 'غير موجود' });
  logAction({ actorId: req.user.id, action: 'consultation_updated', targetType: 'consultation', targetId: Number(req.params.id), meta: { status: st } });
  res.json({ ok: true });
});
router.get('/admin/memberships/active', orbitAdminOnly, (req, res) => {
  try {
    const rows = db.prepare("SELECT um.id, um.user_id, um.tier_id, um.billing_cycle, um.started_at, um.expires_at, u.email FROM user_memberships um LEFT JOIN users u ON u.id = um.user_id WHERE um.status = 'active' ORDER BY um.id DESC LIMIT 200").all();
    res.json({ memberships: rows.map(r => ({ ...r, tier_name: orbitMemTierName(r.tier_id) })) });
  } catch (e) { res.status(500).json({ error: 'server_error', message: 'تعذر تحميل العضويات' }); }
});
router.post('/admin/memberships/:id/cancel', orbitAdminOnly, (req, res) => {
  try {
    const m = db.prepare("SELECT * FROM user_memberships WHERE id = ? AND status = 'active'").get(Number(req.params.id));
    if (!m) return res.status(404).json({ error: 'not_found', message: 'العضوية غير موجودة أو ملغية' });
    const st = orbitCancelMembershipRow(m.id);
    try { logAction({ actorId: req.user.id, action: 'membership_cancelled_by_admin', targetType: 'membership', targetId: m.id, meta: { user_id: m.user_id, status: st } }); } catch (e) {}
    res.json({ ok: true, status: st });
  } catch (e) { res.status(500).json({ error: 'server_error', message: 'تعذر إلغاء العضوية' }); }
});
router.post('/membership/cancel-mine', requireAuth, (req, res) => {
  try {
    const rows = db.prepare("SELECT id FROM user_memberships WHERE user_id = ? AND status = 'active'").all(req.user.id);
    if (!rows.length) return res.status(404).json({ error: 'not_found', message: 'ما عندك باقة فعالة' });
    rows.forEach(r => orbitCancelMembershipRow(r.id));
    try { logAction({ actorId: req.user.id, action: 'membership_cancelled_by_user', targetType: 'membership', targetId: rows[0].id, meta: {} }); } catch (e) {}
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: 'server_error', message: 'تعذر إلغاء الباقة' }); }
});

module.exports = router;




