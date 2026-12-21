// fix85: the instructor's share of every paid course (default 25%, ORBIT_INSTRUCTOR_SHARE_PERCENT).
// Called inside approveSubscription's transaction, so the course activation and the share are one
// unit. The share goes to the Orbit balance of the user account linked to the instructor
// (instructor_user_links). With no linked account it is recorded as 'unlinked' and paid the moment
// an account is linked (creditPending), so nothing is lost. One row per subscription (UNIQUE).
const db = require('../db/connection');

function sharePercent() {
  const n = Math.trunc(Number(process.env.ORBIT_INSTRUCTOR_SHARE_PERCENT || 25));
  return Number.isFinite(n) && n >= 1 && n <= 100 ? n : 25;
}

function linkedUser(instructorId) {
  const r = db.prepare("SELECT user_id FROM instructor_user_links WHERE instructor_id = ? AND status = 'active'").get(instructorId);
  return r ? Number(r.user_id) : null;
}

function addBalance(userId, cents, note) {
  db.prepare("INSERT INTO p2p_balances (user_id, balance_cents) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET balance_cents = balance_cents + excluded.balance_cents, updated_at = datetime('now')").run(userId, cents);
  return Number(db.prepare("INSERT INTO p2p_ledger (kind, user_id, amount_cents, note) VALUES ('instructor_share', ?, ?, ?)").run(userId, cents, note).lastInsertRowid);
}

function creditForSubscription(sub) {
  const paid = Math.round(Number(sub && sub.price_paid_cents));
  if (!sub || !(paid > 0)) return null;
  const course = db.prepare('SELECT id, slug, instructor_id FROM courses WHERE id = ?').get(sub.course_id);
  if (!course || !course.instructor_id) return null;
  const userId = linkedUser(course.instructor_id);
  if (userId && userId === Number(sub.user_id)) return null; // an instructor buying their own course earns nothing on it
  const pct = sharePercent();
  const share = Math.floor(paid * pct / 100);
  if (!(share > 0)) return null;
  const ins = db.prepare(`INSERT OR IGNORE INTO instructor_earnings (subscription_id, course_id, instructor_id, buyer_user_id, user_id, amount_paid_cents, share_percent, share_cents, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(sub.id, course.id, course.instructor_id, sub.user_id, userId, paid, pct, share, userId ? 'credited' : 'unlinked');
  if (ins.changes !== 1) return null; // already paid for this subscription
  if (!userId) return { share, status: 'unlinked' };
  const ledger = addBalance(userId, share, 'course:' + course.slug + ':subscription:' + sub.id);
  db.prepare("UPDATE instructor_earnings SET ledger_id = ?, credited_at = datetime('now') WHERE id = ?").run(ledger, ins.lastInsertRowid);
  return { share, status: 'credited', userId };
}

// Pays the 'unlinked' shares of an instructor once an account is linked. Returns the amount paid.
function creditPending(instructorId) {
  return db.transaction(() => {
    const userId = linkedUser(instructorId);
    if (!userId) return 0;
    let total = 0;
    for (const e of db.prepare("SELECT * FROM instructor_earnings WHERE instructor_id = ? AND status = 'unlinked' ORDER BY id").all(instructorId)) {
      if (Number(e.buyer_user_id) === userId) continue;
      const r = db.prepare("UPDATE instructor_earnings SET status = 'credited', user_id = ?, credited_at = datetime('now') WHERE id = ? AND status = 'unlinked'").run(userId, e.id);
      if (r.changes !== 1) continue;
      const ledger = addBalance(userId, e.share_cents, 'pending-share:subscription:' + e.subscription_id);
      db.prepare('UPDATE instructor_earnings SET ledger_id = ? WHERE id = ?').run(ledger, e.id);
      total += e.share_cents;
    }
    return total;
  })();
}

function summary(instructorId) {
  const r = db.prepare(`SELECT COUNT(*) sales,
      COALESCE(SUM(share_cents),0) total_cents,
      COALESCE(SUM(CASE WHEN status = 'credited' THEN share_cents END),0) credited_cents,
      COALESCE(SUM(CASE WHEN status = 'unlinked' THEN share_cents END),0) unlinked_cents
    FROM instructor_earnings WHERE instructor_id = ?`).get(instructorId);
  return { sales: r.sales, total_cents: r.total_cents, credited_cents: r.credited_cents, unlinked_cents: r.unlinked_cents };
}

module.exports = { sharePercent, creditForSubscription, creditPending, summary };
