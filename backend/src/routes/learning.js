const express = require('express');
const db = require('../db/connection');
const { requireAuth } = require('../middleware/auth');
const { courseHasFullAccess } = require('../db/access');
// ORBIT_LEARNING_IDOR_PROTECTION_V1
const { markLectureComplete, isLectureWatchSatisfied } = require('../utils/completion');
const examEngine = require('../utils/exams');

const router = express.Router();

// ---- Mark a lecture as watched/completed (student reports 'video ended') ----
router.post('/lectures/:id/complete', requireAuth, (req, res) => {
  try {
    const lecture = db.prepare(`
      SELECT id,course_id,published
      FROM lectures
      WHERE id=?
    `).get(Number(req.params.id));

    if (!lecture || !lecture.published) {
      return res.status(404).json({ error:'not_found' });
    }

    if (!courseHasFullAccess(req.user.id, lecture.course_id)) {
      return res.status(403).json({
        error:'no_access',
        message:'لا تملك صلاحية لهذا الكورس'
      });
    }

    const result = markLectureComplete(req.user.id, Number(req.params.id));
    res.json(result);
  } catch (e) {
    if (e.code === 'NOT_FOUND') return res.status(404).json({ error: 'not_found' });
    if (e.code === 'FORBIDDEN') return res.status(403).json({ error: 'no_access', message: 'ليس لديك وصول لهذا الكورس' });
    if (e.code === 'WATCH_INCOMPLETE') return res.status(423).json({ error: 'watch_incomplete', message: 'يجب إكمال نسبة المشاهدة المطلوبة أولاً' });
    console.error(e);
    res.status(500).json({ error: 'server_error' });
  }
});

// ---- My progress in a course ----
router.get('/courses/:courseId/progress', requireAuth, (req, res) => {
  try {
    const courseId = Number(req.params.courseId);
    if (!Number.isSafeInteger(courseId) || courseId <= 0) {
      return res.status(400).json({ error: 'invalid_course_id' });
    }

    if (!courseHasFullAccess(req.user.id, courseId)) {
      return res.status(403).json({
        error: 'no_access',
        message: 'لا تملك صلاحية لهذا الكورس'
      });
    }

    const lectures = db.prepare(`
      SELECT id, course_id, duration_seconds, required_watch_percent
      FROM lectures
      WHERE course_id = ? AND published = 1
      ORDER BY sort_order, id
    `).all(courseId);

    const total = lectures.length;

    const completedStmt = db.prepare(`
      SELECT 1 FROM lecture_progress
      WHERE user_id = ? AND lecture_id = ? AND course_id = ?
      LIMIT 1
    `);

    let watched = 0;

    for (const lecture of lectures) {
      const completionRecord = completedStmt.get(
        req.user.id,
        lecture.id,
        courseId
      );

      if (
        completionRecord &&
        isLectureWatchSatisfied(req.user.id, lecture)
      ) {
        watched++;
      }
    }

    return res.json({
      totalLectures: total,
      watchedLectures: watched,
      allWatched: total > 0 && watched === total
    });
  } catch (error) {
    console.error('course_progress_error', error);
    return res.status(500).json({ error: 'server_error' });
  }
});


// ORBIT_NATIVE_MY_COURSES_V65
//
// Native iOS Learning Dashboard.
// Uses courseHasFullAccess() as the single source of truth.
router.get('/courses/mine', requireAuth, (req, res) => {
  try {
    const userId = req.user.id;

    const activeCourses = db.prepare(`
      SELECT
        id,
        slug,
        title_ar,
        title_en
      FROM courses
      WHERE status = 'active'
      ORDER BY id ASC
    `).all();

    const totalStmt = db.prepare(`
      SELECT COUNT(*) AS c
      FROM lectures
      WHERE course_id = ?
        AND published = 1
    `);

    const watchedStmt = db.prepare(`
      SELECT COUNT(DISTINCT lp.lecture_id) AS c
      FROM lecture_progress lp
      JOIN lectures l
        ON l.id = lp.lecture_id
      WHERE lp.user_id = ?
        AND lp.course_id = ?
        AND l.published = 1
    `);

    const courses = [];

    for (const course of activeCourses) {
      if (!courseHasFullAccess(userId, course.id)) {
        continue;
      }

      const totalLectures =
        Number(totalStmt.get(course.id)?.c || 0);

      const watchedLectures =
        Number(
          watchedStmt.get(
            userId,
            course.id
          )?.c || 0
        );

      const percent =
        totalLectures > 0
          ? Math.min(
              100,
              Math.round(
                watchedLectures * 100 /
                totalLectures
              )
            )
          : 0;

      courses.push({
        id: course.id,
        slug: course.slug,
        title_ar: course.title_ar,
        title_en: course.title_en,
        totalLectures,
        watchedLectures,
        percent,
        allWatched:
          totalLectures > 0 &&
          watchedLectures >= totalLectures
      });
    }

    res.set(
      'Cache-Control',
      'private, no-store, max-age=0'
    );

    res.json({ courses });

  } catch (error) {
    console.error(
      'ORBIT_NATIVE_MY_COURSES_V65',
      error
    );

    res.status(500).json({
      error: 'server_error'
    });
  }
});


// ---- Exam: check if unlocked + get questions (no correct answers sent) ----
router.get('/courses/:courseId/exam', requireAuth, (req, res) => {
  const exam = examEngine.getExamForCourseIfUnlocked(req.user.id, req.params.courseId);
  if (!exam) {
    const examExists = db.prepare(`SELECT 1 FROM exams WHERE course_id = ? AND status = 'active'`).get(req.params.courseId);
    return res.json({ exam: null, reason: examExists ? 'locked' : 'no_exam' });
  }
  res.json({ exam: { id: exam.id, title_ar: exam.title_ar, title_en: exam.title_en, time_limit_seconds: exam.time_limit_seconds, passing_score_percent: exam.passing_score_percent } });
});

router.post('/exams/:id/start', requireAuth, (req, res) => {
  try {
    // ORBIT_EXAM_RETRY_LIMIT_V1 (review M-f): after a failed final exam, wait before trying again;
    // questions come in a different order for each attempt.
    const lastFail = db.prepare(`SELECT finished_at FROM exam_attempts WHERE exam_id = ? AND user_id = ? AND status = 'completed' AND passed = 0 ORDER BY id DESC LIMIT 1`).get(Number(req.params.id), req.user.id);
    const waitH = Number(process.env.ORBIT_EXAM_RETRY_HOURS || 24);
    const inProgress = db.prepare(`SELECT 1 FROM exam_attempts WHERE exam_id = ? AND user_id = ? AND status = 'in_progress'`).get(Number(req.params.id), req.user.id);
    if (!inProgress && lastFail && lastFail.finished_at) {
      const left = Math.ceil((new Date(String(lastFail.finished_at).replace(' ', 'T') + 'Z').getTime() + waitH * 3600000 - Date.now()) / 3600000);
      if (left > 0) return res.status(429).json({ error: 'retry_later', retry_after_hours: left, message: 'تكدر تعيد الامتحان بعد ' + left + ' ساعة' });
    }
    const attempt = examEngine.startAttempt(Number(req.params.id), req.user.id);
    const ordered = db.prepare(`
      SELECT id, question_text_ar, question_text_en, choices_json, sort_order FROM exam_questions WHERE exam_id = ? ORDER BY sort_order ASC
    `).all(req.params.id);
    // Same order for the same attempt (stable on reload), different between attempts.
    const seed = require('crypto').createHash('sha256').update(String(attempt.id)).digest();
    const questions = ordered.map((q, i) => ({ q, k: seed[i % seed.length] * 1000 + i })).sort((a, b) => a.k - b.k).map((x) => x.q);
    const exam = db.prepare('SELECT time_limit_seconds FROM exams WHERE id = ?').get(req.params.id);
    res.json({ attempt, questions, timeLimitSeconds: exam.time_limit_seconds });
  } catch (e) {
    if (e.code === 'LOCKED') return res.status(403).json({ error: 'locked', message: 'يجب إكمال مشاهدة كل المحاضرات أولاً' });
    if (e.code === 'NOT_FOUND') return res.status(404).json({ error: 'not_found' });
    console.error(e);
    res.status(500).json({ error: 'server_error' });
  }
});

router.post('/exam-attempts/:attemptId/answer', requireAuth, (req, res) => {
  const attempt = db.prepare('SELECT * FROM exam_attempts WHERE id = ?').get(req.params.attemptId);
  if (!attempt || attempt.user_id !== req.user.id) return res.status(404).json({ error: 'not_found' });
  const { questionId, selectedIndex } = req.body || {};
  try {
    res.json(examEngine.submitAnswer(Number(req.params.attemptId), Number(questionId), Number(selectedIndex)));
  } catch (e) {
    res.status(400).json({ error: e.code || 'error' });
  }
});

router.post('/exam-attempts/:attemptId/finish', requireAuth, (req, res) => {
  const attempt = db.prepare('SELECT * FROM exam_attempts WHERE id = ?').get(req.params.attemptId);
  if (!attempt || attempt.user_id !== req.user.id) return res.status(404).json({ error: 'not_found' });
  res.json(examEngine.finishAttempt(Number(req.params.attemptId)));
});

// ---- My certificates ----
router.get('/certificates/mine', requireAuth, (req, res) => {
  const rows = db.prepare(`
    SELECT cert.*, c.title_ar, c.title_en, c.slug
    FROM certificates cert JOIN courses c ON c.id = cert.course_id
    WHERE cert.user_id = ? ORDER BY cert.issued_at DESC
  `).all(req.user.id);
  res.json({ certificates: rows });
});

// ---- Public certificate verification (no auth - anyone with the code, e.g. an employer, can verify) ----
router.get('/certificates/verify/:code', (req, res) => {
  const cert = db.prepare(`
    SELECT cert.certificate_code, cert.issued_at, c.title_ar, c.title_en, u.first_name, u.last_name
    FROM certificates cert
    JOIN courses c ON c.id = cert.course_id
    JOIN users u ON u.id = cert.user_id
    WHERE cert.certificate_code = ?
  `).get(req.params.code);
  if (!cert) return res.status(404).json({ valid: false, message: 'رمز الشهادة غير صحيح' });
  res.json({ valid: true, certificate: cert });
});

module.exports = router;
