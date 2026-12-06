const crypto = require('crypto');
const db = require('../db/connection');
const { courseHasFullAccess } = require('../db/access');
const { logAction } = require('./audit');

/**
 * Completion requires a real progress row and the database lecture duration.
 * Client-supplied duration, position, ended and completed flags are not proof.
 * Zero/unknown duration fails closed.
 */
function isLectureWatchSatisfied(userId, lecture) {
  if (!userId || !lecture) return false;

  const duration = Number(lecture.duration_seconds);
  if (!Number.isFinite(duration) || duration <= 0) return false;

  const progress = db.prepare(
    'SELECT watched_seconds FROM video_progress WHERE user_id = ? AND lecture_id = ?'
  ).get(userId, lecture.id);

  if (!progress) return false;

  const watched = Number(progress.watched_seconds);
  if (!Number.isFinite(watched) || watched < 0) return false;

  const configured = Number(lecture.required_watch_percent);
  const required = Number.isFinite(configured) && configured > 0
    ? Math.min(100, Math.max(1, configured))
    : 85;

  return Math.min(watched, duration) * 100 >= duration * required;
}

/** True when every published lecture has a completion record and verified watch percentage. */
function hasWatchedAllLectures(userId, courseId) {
  const totalLectures = Number(db.prepare(
    'SELECT COUNT(*) AS c FROM lectures WHERE course_id = ? AND published = 1'
  ).get(courseId).c);

  if (totalLectures === 0) return false;

  const watched = Number(db.prepare(`
    SELECT COUNT(DISTINCT l.id) AS c
    FROM lectures l
    JOIN lecture_progress lp
      ON lp.lecture_id = l.id
     AND lp.user_id = ?
     AND lp.course_id = l.course_id
    JOIN video_progress vp
      ON vp.lecture_id = l.id
     AND vp.user_id = lp.user_id
     AND vp.course_id = l.course_id
    WHERE l.course_id = ?
      AND l.published = 1
      AND l.duration_seconds > 0
      AND MAX(0, MIN(vp.watched_seconds, l.duration_seconds)) * 100
          >= l.duration_seconds * CASE
               WHEN l.required_watch_percent IS NOT NULL
                    AND l.required_watch_percent > 0
                 THEN MIN(100, MAX(1, l.required_watch_percent))
               ELSE 85
             END
  `).get(userId, courseId).c);

  return watched >= totalLectures;
}

/** True if the user has a passing attempt on the course's exam, or the course has no exam at all. */
function hasPassedExamIfRequired(userId, courseId) {
  const exam = db.prepare(`SELECT * FROM exams WHERE course_id = ? AND status = 'active'`).get(courseId);
  if (!exam) return true; // no exam configured for this course - not a blocker
  const passed = db.prepare(`
    SELECT 1 FROM exam_attempts WHERE exam_id = ? AND user_id = ? AND status = 'completed' AND passed = 1 LIMIT 1
  `).get(exam.id, userId);
  return !!passed;
}


/* ORBIT_CERT_REQUIRE_LESSON_QUIZZES_V1 */

/**
 * True only when every ACTIVE lesson quiz belonging to this course
 * has at least one passing completed attempt by this user.
 *
 * Lectures without an active quiz do not block certification.
 */
function hasPassedAllRequiredLessonQuizzes(userId, courseId) {

  const required = db.prepare(`
    SELECT DISTINCT
      l.id AS lecture_id,
      q.id AS quiz_id
    FROM lectures l
    JOIN lesson_quizzes q
      ON q.lecture_id = l.id
    WHERE l.course_id = ?
      AND l.published = 1
      AND l.quiz_required = 1
      AND q.active = 1
  `).all(courseId);

  if (required.length === 0) {
    return true;
  }

  const passedStmt = db.prepare(`
    SELECT 1
    FROM lesson_quiz_attempts
    WHERE user_id = ?
      AND lecture_id = ?
      AND quiz_id = ?
      AND status = 'completed'
      AND passed = 1
    LIMIT 1
  `);

  return required.every(row => {
    return !!passedStmt.get(
      userId,
      row.lecture_id,
      row.quiz_id
    );
  });
}

function generateCertificateCode() {
  return 'ORB-' + crypto.randomBytes(6).toString('hex').toUpperCase();
}

/**
 * Call this after: marking a lecture complete, OR finishing a passing exam attempt.
 * Issues a certificate if and only if ALL of these are true (never inferred, always checked fresh):
 *   1. The user currently has real access to the course (active purchase or all-courses-open membership)
 *   2. The user has watched every lecture in the course
 *   3. The user has passed the course's exam, if one is configured and active
 * Idempotent - does nothing if a certificate already exists for this user+course.
 */
function issueCertificateIfEligible(userId, courseId) {
  const existing = db.prepare('SELECT * FROM certificates WHERE user_id = ? AND course_id = ?').get(userId, courseId);
  if (existing) return existing;

  if (!courseHasFullAccess(userId, courseId)) return null;
  if (!hasWatchedAllLectures(userId, courseId)) return null;
  if (!hasPassedAllRequiredLessonQuizzes(userId, courseId)) return null;
  if (!hasPassedExamIfRequired(userId, courseId)) return null;

  const passingAttempt = db.prepare(`
    SELECT ea.id FROM exam_attempts ea JOIN exams e ON e.id = ea.exam_id
    WHERE e.course_id = ? AND ea.user_id = ? AND ea.status = 'completed' AND ea.passed = 1
    ORDER BY ea.finished_at DESC LIMIT 1
  `).get(courseId, userId);

  let code = generateCertificateCode();
  while (db.prepare('SELECT 1 FROM certificates WHERE certificate_code = ?').get(code)) {
    code = generateCertificateCode();
  }

  const info = db.prepare(`
    INSERT INTO certificates (user_id, course_id, exam_attempt_id, certificate_code)
    VALUES (?, ?, ?, ?)
  `).run(userId, courseId, passingAttempt ? passingAttempt.id : null, code);

  logAction({ actorId: userId, action: 'certificate_issued', targetType: 'certificate', targetId: info.lastInsertRowid, meta: { courseId, code } });
  return db.prepare('SELECT * FROM certificates WHERE id = ?').get(info.lastInsertRowid);
}

/** Marks one lecture as watched/completed for a user, then checks for certificate eligibility. */
function markLectureComplete(userId, lectureId) {
  const lecture = db.prepare('SELECT * FROM lectures WHERE id = ?').get(lectureId);
  if (!lecture) { const e = new Error('lecture_not_found'); e.code = 'NOT_FOUND'; throw e; }
  if (!courseHasFullAccess(userId, lecture.course_id)) { const e = new Error('no_access'); e.code = 'FORBIDDEN'; throw e; }
  if (!isLectureWatchSatisfied(userId, lecture)) {
    const e = new Error('watch_incomplete');
    e.code = 'WATCH_INCOMPLETE';
    throw e;
  }

  db.prepare(`
    INSERT INTO lecture_progress (user_id, lecture_id, course_id) VALUES (?, ?, ?)
    ON CONFLICT(user_id, lecture_id) DO NOTHING
  `).run(userId, lectureId, lecture.course_id);

  const certificate = issueCertificateIfEligible(userId, lecture.course_id);
  return { certificate };
}

module.exports = {
  hasWatchedAllLectures,
  isLectureWatchSatisfied,
  hasPassedExamIfRequired,
  hasPassedAllRequiredLessonQuizzes,
  issueCertificateIfEligible,
  markLectureComplete
};
