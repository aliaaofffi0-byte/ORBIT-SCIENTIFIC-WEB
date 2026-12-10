const db = require('../db/connection');
const { getSettingInt } = require('./settings');
const { logAction } = require('./audit');

const QUESTIONS_PER_COMPETITION = 10;

/**
 * Each competition instance belongs to ONE user (personal challenge unlocked by
 * reaching a subscription milestone), not a shared multi-player race.
 * WIN RULE: the user wins (gets the free course) if and only if they answer every
 * question correctly (100%) before the time limit expires and are not disqualified.
 * If time runs out without 100%, the competition simply closes with no prize -
 * there is no "other player" to compare against within a personal instance.
 */
function isUserBanned(userId) {
  return !!db.prepare('SELECT 1 FROM user_competition_bans WHERE user_id = ?').get(userId);
}

function countActiveSubscriptions(userId) {
  const row = db.prepare(`SELECT COUNT(*) AS c FROM subscriptions WHERE user_id = ? AND status = 'active'`).get(userId);
  return row.c;
}

/** Call this right after a subscription is approved (status -> active). */
function maybeOpenCompetitionForUser(userId, prizeCourseId = null) {
  if (isUserBanned(userId)) return null;

  const step = getSettingInt('competition_trigger_step') || 2;
  const count = countActiveSubscriptions(userId);
  if (count === 0 || count % step !== 0) return null;

  const already = db.prepare(`
    SELECT 1 FROM competitions WHERE user_id = ? AND trigger_subscription_count = ?
  `).get(userId, count);
  if (already) return null;

  const bank = db.prepare(`
    SELECT * FROM question_bank WHERE active = 1 ORDER BY RANDOM() LIMIT ?
  `).all(QUESTIONS_PER_COMPETITION);
  if (bank.length === 0) return null; // no questions configured yet - admin must add some

  const timeLimit = getSettingInt('competition_time_limit_seconds') || 600;

  let competitionId;
  const tx = db.transaction(() => {
    const info = db.prepare(`
      INSERT INTO competitions (user_id, trigger_subscription_count, status, time_limit_seconds, prize_course_id)
      VALUES (?, ?, 'open', ?, ?)
    `).run(userId, count, timeLimit, prizeCourseId);
    competitionId = info.lastInsertRowid;
    const insertQ = db.prepare(`
      INSERT INTO competition_questions (competition_id, question_text_ar, question_text_en, choices_json, correct_index, sort_order)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    bank.forEach((q, idx) => {
      insertQ.run(competitionId, q.question_text_ar, q.question_text_en, q.choices_json, q.correct_index, idx);
    });
  });
  tx();

  logAction({ actorId: userId, action: 'competition_opened', targetType: 'competition', targetId: competitionId, meta: { trigger_count: count } });
  return competitionId;
}

function startAttempt(competitionId, userId) {
  if (isUserBanned(userId)) {
    const err = new Error('banned'); err.code = 'BANNED'; throw err;
  }
  const comp = db.prepare('SELECT * FROM competitions WHERE id = ?').get(competitionId);
  if (!comp || comp.user_id !== userId) { const e = new Error('not_found'); e.code = 'NOT_FOUND'; throw e; }
  if (comp.status !== 'open') { const e = new Error('closed'); e.code = 'CLOSED'; throw e; }

  const existing = db.prepare('SELECT * FROM competition_attempts WHERE competition_id = ? AND user_id = ?').get(competitionId, userId);
  if (existing) return existing;

  const info = db.prepare(`
    INSERT INTO competition_attempts (competition_id, user_id, status) VALUES (?, ?, 'in_progress')
  `).run(competitionId, userId);
  return db.prepare('SELECT * FROM competition_attempts WHERE id = ?').get(info.lastInsertRowid);
}

/** Anti-cheat signal received from the frontend (tab switch, blur, devtools, copy). */
function disqualifyAttempt(attemptId, reason) {
  const attempt = db.prepare('SELECT * FROM competition_attempts WHERE id = ?').get(attemptId);
  if (!attempt || attempt.status !== 'in_progress') return;

  const tx = db.transaction(() => {
    db.prepare(`UPDATE competition_attempts SET status = 'disqualified', disqualify_reason = ?, finished_at = datetime('now') WHERE id = ?`)
      .run(reason, attemptId);
    // Permanent ban from ALL future competitions, per platform policy.
    db.prepare(`INSERT OR IGNORE INTO user_competition_bans (user_id, reason) VALUES (?, ?)`)
      .run(attempt.user_id, `إقصاء بسبب: ${reason}`);
  });
  tx();
  logAction({ actorId: attempt.user_id, action: 'competition_disqualified', targetType: 'competition_attempt', targetId: attemptId, meta: { reason } });
}

// ORBIT_COMPETITION_SERVER_TIMER_V1 (review H6): the time limit is checked on the server,
// from the attempt's start time, not trusted from the browser.
const COMPETITION_GRACE_SECONDS = 5;
function attemptTimeUp(attempt) {
  const comp = db.prepare('SELECT time_limit_seconds FROM competitions WHERE id = ?').get(attempt.competition_id);
  const limit = Number(comp && comp.time_limit_seconds) || 600;
  const started = new Date(String(attempt.started_at).replace(' ', 'T') + 'Z').getTime();
  return Number.isFinite(started) && Date.now() - started > (limit + COMPETITION_GRACE_SECONDS) * 1000;
}

function submitAnswer(attemptId, questionId, selectedIndex) {
  const attempt = db.prepare('SELECT * FROM competition_attempts WHERE id = ?').get(attemptId);
  if (!attempt || attempt.status !== 'in_progress') { const e = new Error('invalid_attempt'); e.code = 'INVALID'; throw e; }
  if (attemptTimeUp(attempt)) {
    finishAttempt(attemptId);
    const e = new Error('time_up'); e.code = 'INVALID'; throw e;
  }

  const question = db.prepare('SELECT * FROM competition_questions WHERE id = ? AND competition_id = ?').get(questionId, attempt.competition_id);
  if (!question) { const e = new Error('invalid_question'); e.code = 'INVALID'; throw e; }

  const already = db.prepare('SELECT 1 FROM competition_answers WHERE attempt_id = ? AND question_id = ?').get(attemptId, questionId);
  if (already) { const e = new Error('already_answered'); e.code = 'DUPLICATE'; throw e; }

  const isCorrect = selectedIndex === question.correct_index ? 1 : 0;
  db.prepare(`
    INSERT INTO competition_answers (attempt_id, question_id, selected_index, is_correct) VALUES (?, ?, ?, ?)
  `).run(attemptId, questionId, selectedIndex, isCorrect);

  if (isCorrect) {
    db.prepare('UPDATE competition_attempts SET score = score + 1 WHERE id = ?').run(attemptId);
  }
  return { isCorrect: !!isCorrect };
}

/** Call after the last question is answered (or client reports time-up). Determines win/lose. */
function finishAttempt(attemptId) {
  const attempt = db.prepare('SELECT * FROM competition_attempts WHERE id = ?').get(attemptId);
  if (!attempt || attempt.status !== 'in_progress') return attempt;

  const totalQuestions = db.prepare('SELECT COUNT(*) c FROM competition_questions WHERE competition_id = ?').get(attempt.competition_id).c;
  const won = attempt.score === totalQuestions && totalQuestions > 0 && !attemptTimeUp(attempt);

  const tx = db.transaction(() => {
    db.prepare(`UPDATE competition_attempts SET status = 'completed', finished_at = datetime('now') WHERE id = ?`).run(attemptId);

    if (won) {
      const comp = db.prepare('SELECT * FROM competitions WHERE id = ?').get(attempt.competition_id);
      if (comp.status === 'open') {
        db.prepare(`UPDATE competitions SET status = 'closed', winner_user_id = ?, closed_at = datetime('now') WHERE id = ?`)
          .run(attempt.user_id, comp.id);
        if (comp.prize_course_id) {
          // ORBIT_PRIZE_NEEDS_APPROVAL_V1 (review H6): the prize waits in the pending
          // subscriptions list until an admin approves it; an active course is never touched.
          db.prepare(`
            INSERT INTO subscriptions (user_id, course_id, status, payment_method, price_paid_cents, discount_percent_applied, purchase_source)
            VALUES (?, ?, 'pending', 'competition_prize', 0, 100, 'competition')
            ON CONFLICT(user_id, course_id) DO UPDATE SET status = 'pending', payment_method = 'competition_prize', price_paid_cents = 0,
              purchase_source = 'competition', updated_at = datetime('now')
            WHERE subscriptions.status <> 'active'
          `).run(attempt.user_id, comp.prize_course_id);
        }
      }
    }
  });
  tx();

  logAction({ actorId: attempt.user_id, action: won ? 'competition_won' : 'competition_completed_no_win', targetType: 'competition_attempt', targetId: attemptId, meta: { score: attempt.score, totalQuestions } });
  return { ...attempt, status: 'completed', won };
}

module.exports = {
  isUserBanned,
  maybeOpenCompetitionForUser,
  startAttempt,
  disqualifyAttempt,
  submitAnswer,
  finishAttempt,
};
