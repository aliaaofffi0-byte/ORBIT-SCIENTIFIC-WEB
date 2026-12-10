const express = require('express');
const db = require('../db/connection');
const { requireAuth } = require('../middleware/auth');
const engine = require('../utils/competitions');

const router = express.Router();

// ---- My open/available competitions ----
router.get('/mine', requireAuth, (req, res) => {
  const rows = db.prepare(`
    SELECT id, status, time_limit_seconds, winner_user_id, opened_at, closed_at, prize_course_id
    FROM competitions WHERE user_id = ? ORDER BY opened_at DESC
  `).all(req.user.id);
  res.json({ competitions: rows, banned: engine.isUserBanned(req.user.id) });
});

// ---- Start / resume an attempt, get questions WITHOUT the correct answer ----
router.post('/:id/start', requireAuth, (req, res) => {
  try {
    const attempt = engine.startAttempt(Number(req.params.id), req.user.id);
    const questions = db.prepare(`
      SELECT id, question_text_ar, question_text_en, choices_json, sort_order
      FROM competition_questions WHERE competition_id = ? ORDER BY sort_order ASC
    `).all(req.params.id);
    const comp = db.prepare('SELECT time_limit_seconds, opened_at FROM competitions WHERE id = ?').get(req.params.id);
    res.json({ attempt, questions, timeLimitSeconds: comp.time_limit_seconds });
  } catch (e) {
    if (e.code === 'BANNED') return res.status(403).json({ error: 'banned', message: 'أنت مقصى من المسابقات بسبب مخالفة سابقة' });
    if (e.code === 'NOT_FOUND') return res.status(404).json({ error: 'not_found' });
    if (e.code === 'CLOSED') return res.status(409).json({ error: 'closed', message: 'انتهت هذه المسابقة' });
    console.error(e);
    res.status(500).json({ error: 'server_error' });
  }
});

// ---- Submit one answer ----
router.post('/attempts/:attemptId/answer', requireAuth, (req, res) => {
  const attempt = db.prepare('SELECT * FROM competition_attempts WHERE id = ?').get(req.params.attemptId);
  if (!attempt || attempt.user_id !== req.user.id) return res.status(404).json({ error: 'not_found' });
  const { questionId, selectedIndex } = req.body || {};
  try {
    const result = engine.submitAnswer(Number(req.params.attemptId), Number(questionId), Number(selectedIndex));
    res.json(result);
  } catch (e) {
    if (e.message === 'time_up') return res.status(409).json({ error: 'time_up', message: 'انتهى وقت المسابقة' });
    res.status(400).json({ error: e.code || 'error', message: 'تعذر تسجيل الإجابة' });
  }
});

// ---- Anti-cheat signal from the frontend: tab switch / blur / devtools / copy attempt ----
router.post('/attempts/:attemptId/violation', requireAuth, (req, res) => {
  const attempt = db.prepare('SELECT * FROM competition_attempts WHERE id = ?').get(req.params.attemptId);
  if (!attempt || attempt.user_id !== req.user.id) return res.status(404).json({ error: 'not_found' });
  const { reason } = req.body || {};
  engine.disqualifyAttempt(Number(req.params.attemptId), reason || 'unknown_violation');
  res.json({ disqualified: true });
});

// ---- Finish attempt (all questions answered, or time is up) ----
router.post('/attempts/:attemptId/finish', requireAuth, (req, res) => {
  const attempt = db.prepare('SELECT * FROM competition_attempts WHERE id = ?').get(req.params.attemptId);
  if (!attempt || attempt.user_id !== req.user.id) return res.status(404).json({ error: 'not_found' });
  const result = engine.finishAttempt(Number(req.params.attemptId));
  res.json(result);
});

module.exports = router;
