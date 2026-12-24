const {
 isLectureUnlocked
} = require('../utils/lectureAccess');
const express = require('express');
const { signEmbed } = require('../utils/bunnySecurity');
const { previewPolicy } = require('../utils/previewPolicy');
// ORBIT_BUNNY_SECURITY_INTEGRATION_V1
const fs = require('fs');
const path = require('path');
const db = require('../db/connection');
const { attachUser } = require('../middleware/auth');
const { calculateCoursePrice } = require('../utils/pricing');
const { courseHasFullAccess } = require('../db/access');

const router = express.Router();
const mediaRoot = path.resolve(__dirname, '../../../media');
const bunnyLibraryId = String(process.env.BUNNY_STREAM_LIBRARY_ID || '707458');

function parseBunnyVideoId(value) {
  if (!value || typeof value !== 'string' || !value.startsWith('bunny:')) return null;
  const videoId = value.slice('bunny:'.length).trim();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(videoId)
    ? videoId
    : null;
}

function bunnyEmbedUrl(videoId) {
  const params = new URLSearchParams({
    autoplay: 'false',
    loop: 'false',
    muted: 'false',
    preload: 'true',
    responsive: 'true',
  });
  return `https://iframe.mediadelivery.net/embed/${encodeURIComponent(bunnyLibraryId)}/${encodeURIComponent(videoId)}?${params}`;
}

function resolveMediaPath(relativePath) {
  if (!relativePath || typeof relativePath !== 'string') return null;
  const normalized = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  const fullPath = path.resolve(mediaRoot, normalized);
  if (fullPath !== mediaRoot && !fullPath.startsWith(mediaRoot + path.sep)) return null;
  try {
    const realRoot = fs.realpathSync(mediaRoot);
    const realFile = fs.realpathSync(fullPath);
    if (!realFile.startsWith(realRoot + path.sep)) return null;
    return realFile;
  } catch {
    return null;
  }
}

function streamVideo(req, res, relativePath) {
  const filePath = resolveMediaPath(relativePath);
  if (!filePath || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    return res.status(404).json({
      error: 'media_not_found',
      message: 'ملف الفيديو غير موجود في مجلد media. راجع ملف MEDIA_SETUP.md.',
    });
  }

  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const range = req.headers.range;
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Content-Type', 'video/mp4');
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (!range) {
    res.setHeader('Content-Length', fileSize);
    return fs.createReadStream(filePath).pipe(res);
  }

  const match = /bytes=(\d*)-(\d*)/.exec(range);
  if (!match) return res.status(416).end();
  const start = match[1] ? Number(match[1]) : 0;
  const requestedEnd = match[2] ? Number(match[2]) : fileSize - 1;
  const end = Math.min(requestedEnd, fileSize - 1);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start > end || start >= fileSize) {
    res.setHeader('Content-Range', `bytes */${fileSize}`);
    return res.status(416).end();
  }

  const chunkSize = end - start + 1;
  res.status(206);
  res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
  res.setHeader('Content-Length', chunkSize);
  return fs.createReadStream(filePath, { start, end }).pipe(res);
}

// ---- List active courses (public) ----
router.get('/', attachUser, (req, res) => {
  const courses = db.prepare(`
    SELECT c.*, i.name AS instructor_name, i.photo_url AS instructor_photo
    FROM courses c
    LEFT JOIN instructors i ON i.id = c.instructor_id
    WHERE c.status = 'active'
    ORDER BY c.sort_order ASC, c.id ASC
  `).all();

  const withPricing = courses.map(c => {
    const pricing = req.user
      ? calculateCoursePrice(req.user.id, c)
      : { originalPriceCents: c.price_cents, discountPercent: 0, finalPriceCents: c.price_cents };
    return { ...c, pricing };
  });
  res.json({ courses: withPricing });
});

// ---- Secure media endpoints ----
// The preview endpoint only streams the dedicated two-minute preview file.
router.get('/lectures/:lectureId/preview', attachUser, (req, res) => {
  const lecture = db.prepare(`
    SELECT l.*, c.id AS course_id
    FROM lectures l JOIN courses c ON c.id = l.course_id
    WHERE l.id = ? AND c.status = 'active'
  `).get(Number(req.params.lectureId));
  const lessons = lecture ? db.prepare(
    'SELECT * FROM lectures WHERE course_id=? ORDER BY sort_order,id'
  ).all(lecture.course_id) : [];
  if (previewPolicy(lecture, lessons, false).mode !== 'preview') {
    return res.status(404).json({ error: 'preview_not_found', message: 'لا توجد معاينة مجانية لهذه المحاضرة' });
  }
  const bunnyPreviewId = parseBunnyVideoId(lecture.preview_video_url);
  if (bunnyPreviewId) {
    return res.status(409).json({
      error: 'external_stream',
      message: 'هذه المعاينة تعمل عبر مشغل Bunny Stream المضمّن داخل صفحة الكورس.',
    });
  }
  return streamVideo(req, res, lecture.preview_video_url);
});

// Full lecture video is streamed only after confirmed course access.
router.get('/lectures/:lectureId/video', attachUser, (req, res) => {
  const lecture = db.prepare(`
    SELECT l.*, c.id AS course_id
    FROM lectures l JOIN courses c ON c.id = l.course_id
    WHERE l.id = ? AND c.status = 'active'
  `).get(Number(req.params.lectureId));
  if (!lecture || Number(lecture.published) !== 1) return res.status(404).json({error:'not_found'});
  if (!req.user || !courseHasFullAccess(req.user.id, lecture.course_id)) {
    return res.status(403).json({ error: 'no_access', message: 'يتطلب تشغيل المحاضرة اشتراكًا مدفوعًا ومفعّلًا' });
  }
  if (!isLectureUnlocked(req.user.id, lecture, {
    hasFullAccess:true,isPreviewLecture:false
  })) {
    return res.status(423).json({error:'lesson_locked'});
  }

  const bunnyVideoId = parseBunnyVideoId(lecture.video_url);
  if (bunnyVideoId) {
    return res.status(409).json({
      error: 'external_stream',
      message: 'هذه المحاضرة تعمل عبر مشغل Bunny Stream المضمّن داخل صفحة الكورس.',
    });
  }
  return streamVideo(req, res, lecture.video_url);
});

// fix88: a fresh signed Bunny player link at the moment a lecture is played. The links in the
// course page are signed for 5 minutes; a student who stayed longer on the page and then opened the
// next lecture got an expired link and a player error. Same access rules as the page itself.
router.get('/lectures/:lectureId/embed', attachUser, (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  const lecture = db.prepare(`
    SELECT l.*, c.id AS course_id
    FROM lectures l JOIN courses c ON c.id = l.course_id
    WHERE l.id = ? AND c.status = 'active'
  `).get(Number(req.params.lectureId));
  if (!lecture || Number(lecture.published) !== 1) return res.status(404).json({ error: 'not_found' });
  const hasAccess = !!req.user && courseHasFullAccess(req.user.id, lecture.course_id);
  let videoRef = null;
  if (hasAccess) {
    if (!isLectureUnlocked(req.user.id, lecture, { hasFullAccess: true, isPreviewLecture: false })) return res.status(423).json({ error: 'lesson_locked' });
    videoRef = lecture.video_url;
  } else {
    const lessons = db.prepare('SELECT * FROM lectures WHERE course_id=? ORDER BY sort_order,id').all(lecture.course_id);
    if (previewPolicy(lecture, lessons, false).mode !== 'preview') return res.status(403).json({ error: 'no_access', message: 'يتطلب تشغيل المحاضرة اشتراكًا مدفوعًا ومفعّلًا' });
    videoRef = lecture.preview_video_url;
  }
  const id = parseBunnyVideoId(videoRef);
  if (!id) return res.status(409).json({ error: 'not_bunny' }); // parseBunnyVideoId gives the bare id, or null for a local file
  let signed = null;
  try { signed = signEmbed(id); } catch (e) { console.error('[embed]', e.message); }
  if (!signed || !signed.url) return res.status(503).json({ error: 'player_unavailable', message: 'تعذر تجهيز مشغل الفيديو، حاول بعد قليل.' });
  res.json({ embed_url: signed.url });
});

// ---- Course detail with securely gated lecture endpoints ----
router.get('/:slug', attachUser, (req, res) => {
  // ORBIT_COURSE_AUTH_NO_CACHE_V1
  // Course payload depends on the authenticated user's entitlement.
  // Never reuse a guest/previous access state from browser or WKWebView cache.
  res.set(
    'Cache-Control',
    'private, no-store, no-cache, must-revalidate, max-age=0'
  );
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  res.vary('Cookie');

  const course = db.prepare(`
    SELECT c.*, i.name AS instructor_name, i.bio AS instructor_bio, i.photo_url AS instructor_photo
    FROM courses c LEFT JOIN instructors i ON i.id = c.instructor_id
    WHERE c.slug = ? AND c.status = 'active'
  `).get(req.params.slug);
  if (!course) return res.status(404).json({ error: 'not_found', message: 'الكورس غير موجود' });

  const lectures = db.prepare('SELECT * FROM lectures WHERE course_id = ? ORDER BY sort_order ASC, id ASC').all(course.id);
  const ownerPreviewEnabled = String(process.env.OWNER_PREVIEW_MODE || '').toLowerCase() === 'true';
  const localRequest = ['127.0.0.1', 'localhost', '::1', '::ffff:127.0.0.1'].includes(req.hostname) ||
    String(req.ip || '').includes('127.0.0.1') || String(req.ip || '') === '::1';
  // Owner preview opens every lecture only on this computer. It never unlocks a deployed domain.
  const ownerPreview = ownerPreviewEnabled && localRequest;
  const hasAccess = courseHasFullAccess(req.user ? req.user.id : null, course.id);

  const modTitles = {};
  try { db.prepare('SELECT id, title_ar, title_en FROM course_modules WHERE course_id = ?').all(course.id).forEach((m) => { modTitles[m.id] = m; }); } catch (e) {}
  const quizLectures = new Set();
  try { db.prepare('SELECT q.lecture_id FROM lesson_quizzes q JOIN lectures l ON l.id = q.lecture_id WHERE l.course_id = ? AND q.active = 1').all(course.id).forEach((r) => quizLectures.add(r.lecture_id)); } catch (e) {}
  const gatedLectures = lectures.filter(l => Number(l.published) === 1).map(lecture => {
    const policy = previewPolicy(lecture, lectures, hasAccess);
    const common = {
      id: lecture.id,
      title_ar: lecture.title_ar,
      title_en: lecture.title_en,
      duration_seconds: lecture.duration_seconds,
      sort_order: lecture.sort_order,
      // fix104: chapters and quizzes for the course contents list
      module_id: lecture.module_id || null,
      module_title_ar: (lecture.module_id && modTitles[lecture.module_id] ? modTitles[lecture.module_id].title_ar : lecture.module_title_ar) || null,
      module_title_en: (lecture.module_id && modTitles[lecture.module_id] ? modTitles[lecture.module_id].title_en : lecture.module_title_en) || null,
      has_quiz: quizLectures.has(lecture.id),
    };

    if (hasAccess && isLectureUnlocked(
      req.user.id, lecture,
      {hasFullAccess:true,isPreviewLecture:false}
    )) {
      const bunnyVideoId = parseBunnyVideoId(lecture.video_url);
      return {
        ...common,
        video_url: bunnyVideoId ? null : `/api/courses/lectures/${lecture.id}/video`,
        embed_url: bunnyVideoId ? (signEmbed(bunnyVideoId)?.url || null) : null,
        playbackProvider: bunnyVideoId ? 'bunny' : 'local',
        locked: false,
        accessType: 'full',
        freePreviewSeconds: null,
      };
    }

    if (!hasAccess && policy.mode === 'preview') {
      const bunnyPreviewId = parseBunnyVideoId(lecture.preview_video_url);
      return {
        ...common,
        video_url: bunnyPreviewId ? null : `/api/courses/lectures/${lecture.id}/preview`,
        embed_url: bunnyPreviewId ? (signEmbed(bunnyPreviewId)?.url || null) : null,
        playbackProvider: bunnyPreviewId ? 'bunny' : 'local',
        locked: false,
        accessType: 'preview',
        freePreviewSeconds: policy.seconds,
      };
    }

    return {
      ...common,
      video_url: null,
      locked: true,
      accessType: 'locked',
      freePreviewSeconds: null,
    };
  });

  const pricing = req.user
    ? calculateCoursePrice(req.user.id, course)
    : { originalPriceCents: course.price_cents, discountPercent: 0, finalPriceCents: course.price_cents };

  let subscriptionStatus = null;
  if (req.user) {
    const sub = db.prepare('SELECT status FROM subscriptions WHERE user_id = ? AND course_id = ?').get(req.user.id, course.id);
    subscriptionStatus = sub ? sub.status : null;
  }

  // fix104: other courses of the same specialty (shown when the student finishes this one)
  let related = [];
  try {
    related = db.prepare(`SELECT c.slug, c.title_ar, c.title_en, c.category, c.price_cents, c.cover_image_url, i.name instructor_name,
        (SELECT COUNT(*) FROM lectures l WHERE l.course_id = c.id AND l.published = 1) lectures_count
      FROM courses c LEFT JOIN instructors i ON i.id = c.instructor_id
      WHERE c.status = 'active' AND c.id != ? AND c.category IS NOT NULL AND c.category = ? ORDER BY c.sort_order ASC, c.id DESC LIMIT 6`).all(course.id, course.category || '');
    if (related.length < 3) {
      const more = db.prepare(`SELECT c.slug, c.title_ar, c.title_en, c.category, c.price_cents, c.cover_image_url, i.name instructor_name,
          (SELECT COUNT(*) FROM lectures l WHERE l.course_id = c.id AND l.published = 1) lectures_count
        FROM courses c LEFT JOIN instructors i ON i.id = c.instructor_id
        WHERE c.status = 'active' AND c.id != ? AND (c.category IS NULL OR c.category != ?) ORDER BY c.sort_order ASC, c.id DESC LIMIT ?`).all(course.id, course.category || '', 3 - related.length);
      related = related.concat(more.map((m) => ({ ...m, other_specialty: true })));
    }
    if (req.user) {
      const own = new Set(db.prepare("SELECT c.slug FROM subscriptions s JOIN courses c ON c.id = s.course_id WHERE s.user_id = ? AND s.status = 'active'").all(req.user.id).map((r) => r.slug));
      related = related.map((r) => ({ ...r, owned: own.has(r.slug) }));
    }
  } catch (e) { related = []; }
  res.json({ course, lectures: gatedLectures, hasAccess, ownerPreview, pricing, subscriptionStatus, related });
});

module.exports = router;
