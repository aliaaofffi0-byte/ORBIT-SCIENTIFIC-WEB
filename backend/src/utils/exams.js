const db = require('../db/connection');
const { courseHasFullAccess } = require('../db/access');
const {
  hasWatchedAllLectures,
  hasPassedAllRequiredLessonQuizzes,
  issueCertificateIfEligible
} = require('./completion');
const { logAction } = require('./audit');

/** The exam only unlocks once the student has watched every lecture in the course. */
function getExamForCourseIfUnlocked(userId, courseId) {
  const exam = db.prepare(`SELECT * FROM exams WHERE course_id = ? AND status = 'active'`).get(courseId);
  if (!exam) return null;
  if (!courseHasFullAccess(userId, courseId)) return null;
  if (!hasWatchedAllLectures(userId, courseId)) return null;
  if (!hasPassedAllRequiredLessonQuizzes(userId, courseId)) return null;
  return exam;
}

function startAttempt(examId, userId) {
  const exam = db.prepare('SELECT * FROM exams WHERE id = ?').get(examId);
  if (!exam || exam.status !== 'active') { const e = new Error('not_found'); e.code = 'NOT_FOUND'; throw e; }
  if (
    !courseHasFullAccess(userId, exam.course_id) ||
    !hasWatchedAllLectures(userId, exam.course_id) ||
    !hasPassedAllRequiredLessonQuizzes(userId, exam.course_id)
  ) {
    const e = new Error('locked'); e.code = 'LOCKED'; throw e;
  }

  const existing = db.prepare(`SELECT * FROM exam_attempts WHERE exam_id = ? AND user_id = ? AND status = 'in_progress'`).get(examId, userId);
  if (existing) return existing;

  const info = db.prepare(`INSERT INTO exam_attempts (exam_id, user_id, status) VALUES (?, ?, 'in_progress')`).run(examId, userId);
  return db.prepare('SELECT * FROM exam_attempts WHERE id = ?').get(info.lastInsertRowid);
}


function isAttemptExpired(attempt, exam) {
  const limit = Number(exam && exam.time_limit_seconds);
  if (!Number.isFinite(limit) || limit <= 0 || !attempt.started_at) {
    return true;
  }

  return !!db.prepare(`
    SELECT CASE
      WHEN datetime(?, '+' || ? || ' seconds') <= datetime('now')
      THEN 1 ELSE 0
    END AS expired
  `).get(attempt.started_at, limit).expired;
}

function expireAttempt(attempt, exam) {
  const totalQuestions = db.prepare(
    'SELECT COUNT(*) c FROM exam_questions WHERE exam_id = ?'
  ).get(attempt.exam_id).c;

  db.prepare(`
    UPDATE exam_attempts
    SET status='completed',
        total_questions=?,
        passed=0,
        finished_at=datetime('now')
    WHERE id=? AND status='in_progress'
  `).run(totalQuestions, attempt.id);

  logAction({
    actorId: attempt.user_id,
    action: 'exam_expired',
    targetType: 'exam_attempt',
    targetId: attempt.id,
    meta: { timeLimitSeconds: Number(exam.time_limit_seconds) || 0 }
  });

  return db.prepare(
    'SELECT * FROM exam_attempts WHERE id=?'
  ).get(attempt.id);
}

function submitAnswer(attemptId, questionId, selectedIndex) {
  const attempt = db.prepare(
    'SELECT * FROM exam_attempts WHERE id = ?'
  ).get(attemptId);

  if (!attempt || attempt.status !== 'in_progress') {
    const e = new Error('invalid_attempt');
    e.code = 'INVALID';
    throw e;
  }

  const exam = db.prepare(
    'SELECT * FROM exams WHERE id = ?'
  ).get(attempt.exam_id);

  if (!exam) {
    const e = new Error('exam_not_found');
    e.code = 'INVALID';
    throw e;
  }

  if (isAttemptExpired(attempt, exam)) {
    expireAttempt(attempt, exam);
    const e = new Error('exam_time_expired');
    e.code = 'TIME_EXPIRED';
    throw e;
  }

  const question = db.prepare(
    'SELECT * FROM exam_questions WHERE id = ? AND exam_id = ?'
  ).get(questionId, attempt.exam_id);

  if (!question) {
    const e = new Error('invalid_question');
    e.code = 'INVALID';
    throw e;
  }

  const choices = JSON.parse(question.choices_json || '[]');
  if (
    !Number.isInteger(selectedIndex) ||
    selectedIndex < 0 ||
    selectedIndex >= choices.length
  ) {
    const e = new Error('invalid_answer');
    e.code = 'INVALID';
    throw e;
  }

  const already = db.prepare(
    'SELECT 1 FROM exam_answers WHERE attempt_id = ? AND question_id = ?'
  ).get(attemptId, questionId);

  if (already) {
    const e = new Error('already_answered');
    e.code = 'DUPLICATE';
    throw e;
  }

  const isCorrect = selectedIndex === question.correct_index ? 1 : 0;

  db.prepare(`
    INSERT INTO exam_answers
      (attempt_id, question_id, selected_index, is_correct)
    VALUES (?, ?, ?, ?)
  `).run(attemptId, questionId, selectedIndex, isCorrect);

  if (isCorrect) {
    db.prepare(
      'UPDATE exam_attempts SET score = score + 1 WHERE id = ? AND status = ?'
    ).run(attemptId, 'in_progress');
  }

  return { accepted: true };
}

function finishAttempt(attemptId) {
  const attempt = db.prepare(
    'SELECT * FROM exam_attempts WHERE id = ?'
  ).get(attemptId);

  if (!attempt || attempt.status !== 'in_progress') return attempt;

  const exam = db.prepare(
    'SELECT * FROM exams WHERE id = ?'
  ).get(attempt.exam_id);

  if (!exam) {
    const e = new Error('exam_not_found');
    e.code = 'INVALID';
    throw e;
  }

  if (isAttemptExpired(attempt, exam)) {
    const expired = expireAttempt(attempt, exam);
    return {
      ...expired,
      scorePercent: 0,
      passed: false,
      expired: true,
      certificate: null
    };
  }

  const totalQuestions = db.prepare(
    'SELECT COUNT(*) c FROM exam_questions WHERE exam_id = ?'
  ).get(attempt.exam_id).c;

  const scorePercent = totalQuestions > 0
    ? Math.round((attempt.score / totalQuestions) * 100)
    : 0;

  const passed = totalQuestions > 0 &&
    scorePercent >= Number(exam.passing_score_percent) ? 1 : 0;

  db.prepare(`
    UPDATE exam_attempts
    SET status='completed', total_questions=?, passed=?,
        finished_at=datetime('now')
    WHERE id=? AND status='in_progress'
  `).run(totalQuestions, passed, attemptId);

  logAction({
    actorId: attempt.user_id,
    action: passed ? 'exam_passed' : 'exam_failed',
    targetType: 'exam_attempt',
    targetId: attemptId,
    meta: {
      scorePercent,
      passingRequired: exam.passing_score_percent
    }
  });

  let certificate = null;
  if (passed) {
    certificate = issueCertificateIfEligible(
      attempt.user_id,
      exam.course_id
    );
  }

  return {
    ...attempt,
    status: 'completed',
    scorePercent,
    passed: !!passed,
    expired: false,
    certificate
  };
}

module.exports = { getExamForCourseIfUnlocked, startAttempt, submitAnswer, finishAttempt };
