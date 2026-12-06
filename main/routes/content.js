const express = require('express');
const db = require('../db/connection');
const { requireAuth, attachUser } = require('../middleware/auth');
const { getActiveMembership } = require('../utils/pricing');
const { logAction } = require('../utils/audit');

const router = express.Router();

// ---- Instructors (public) ----
router.get('/instructors', (req, res) => {
  const instructors = db.prepare('SELECT * FROM instructors ORDER BY sort_order ASC').all();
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
const orbitI18nOpenAI = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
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
      `).all();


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


module.exports = router;
