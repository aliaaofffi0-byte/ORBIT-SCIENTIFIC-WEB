'use strict';
const db = require('../db/connection');
const { isLectureWatchSatisfied } = require('./completion');

function passedQuiz(userId, lectureId) {
  if (!userId) return false;

  const lecture = db.prepare(
    'SELECT quiz_required FROM lectures WHERE id = ? AND published = 1'
  ).get(lectureId);

  if (!lecture) return false;

  const quiz = db.prepare(
    'SELECT id, active FROM lesson_quizzes WHERE lecture_id = ?'
  ).get(lectureId);

  // Optional quizzes and lectures without an active quiz never block progression.
  if (Number(lecture.quiz_required) !== 1 || !quiz || Number(quiz.active) !== 1) {
    return true;
  }

  return !!db.prepare(`
    SELECT 1
    FROM lesson_quiz_attempts
    WHERE user_id = ?
      AND lecture_id = ?
      AND quiz_id = ?
      AND status = 'completed'
      AND passed = 1
    LIMIT 1
  `).get(userId, lectureId, quiz.id);
}

function watchSatisfied(userId, lecture) {
  return isLectureWatchSatisfied(userId, lecture);
}

function isLectureUnlocked(userId, lecture, context = {}) {
  if (!lecture.published) return false;
  if (context.isPreviewLecture && !context.hasFullAccess) return true;
  if (!context.hasFullAccess) return false;
  const previous = db.prepare(`SELECT * FROM lectures WHERE course_id=? AND published=1 AND (sort_order < ? OR (sort_order=? AND id<?)) ORDER BY sort_order DESC,id DESC LIMIT 1`).get(lecture.course_id, lecture.sort_order, lecture.sort_order, lecture.id);
  if (!previous) return true;
  return watchSatisfied(userId, previous) && passedQuiz(userId, previous.id);
}


module.exports = {
 passedQuiz,
 watchSatisfied,
 isLectureUnlocked
};
