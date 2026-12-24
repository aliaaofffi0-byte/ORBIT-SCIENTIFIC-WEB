const db = require('../db/connection');
const { logAction } = require('./audit');
const { creditReferralCommissionIfEligible } = require('./referral');
const { maybeOpenCompetitionForUser } = require('./competitions');

function approveSubscription(subscriptionId, adminId) {
  return db.transaction(() => {
  const sub = db.prepare('SELECT * FROM subscriptions WHERE id = ?').get(subscriptionId);
  if (!sub) { const e = new Error('not_found'); e.code = 'NOT_FOUND'; throw e; }
  if (sub.status === 'active') return sub; // idempotent
  // review P3: nobody approves their own payment (system approvals pass adminId = null).
  if (adminId != null && Number(adminId) === Number(sub.user_id)) { const e = new Error('self_approval_forbidden'); e.code = 'CONFLICT'; throw e; }
  // ORBIT_MANUAL_PROOF_GUARD_V2
  // A competition prize has nothing to pay, so it has no transfer proof (review H6).
  const isPrize = sub.payment_method === 'competition_prize' && Number(sub.price_paid_cents || 0) === 0;
  if (!isPrize && !String(sub.proof_image_url || '').trim()) {
    const e = new Error('payment_proof_required');
    e.code = 'CONFLICT';
    throw e;
  }

  if (sub.status !== 'pending') {
    const e = new Error('invalid_status');
    e.code = 'CONFLICT';
    throw e;
  }

  const result = db.prepare(`
    UPDATE subscriptions SET status = 'active', reviewed_by = ?, reviewed_at = datetime('now'), updated_at = datetime('now')
    WHERE id = ? AND status = 'pending'
  `).run(adminId, subscriptionId);

  if (result.changes !== 1) {
    const e = new Error('status_changed');
    e.code = 'CONFLICT';
    throw e;
  }

  logAction({ actorId: adminId, action: 'subscription_approved', targetType: 'subscription', targetId: subscriptionId, meta: { userId: sub.user_id, courseId: sub.course_id } });

  if (sub.price_paid_cents && sub.price_paid_cents > 0 && adminId == null && sub.purchase_source === 'orbit_balance') {
    // Second review, P2P instant activation: the course opens at once, but the referral
    // commission on it waits for an admin (p2p_held_commissions).
    // fix116: a commission is held only for the buyer's first payment, and only if someone referred them.
    const rf = require('./referral');
    if (rf.isFirstPayment(sub.user_id, 'subscription', subscriptionId) && rf.hasReferrer(sub.user_id)) {
      db.prepare("INSERT OR IGNORE INTO p2p_held_commissions (source_type, source_id, subscription_id, buyer_user_id, amount_paid_cents) VALUES ('subscription', ?, ?, ?, ?)").run(subscriptionId, subscriptionId, sub.user_id, sub.price_paid_cents);
    }
  } else if (sub.price_paid_cents && sub.price_paid_cents > 0) {
    creditReferralCommissionIfEligible({
      buyerUserId: sub.user_id,
      amountPaidCents: sub.price_paid_cents,
      sourceType: 'subscription',
      sourceId: subscriptionId,
    });
  }

  // fix85: the instructor's share (25% by default) goes to their Orbit balance in this same transaction.
  if (!isPrize) require('./instructorEarnings').creditForSubscription(sub);

  // Pick another active course (not this one) as the potential prize, if any exists.
  const otherCourse = db.prepare(`
    SELECT id FROM courses WHERE status = 'active' AND id != ? ORDER BY RANDOM() LIMIT 1
  `).get(sub.course_id);
  if (!isPrize) maybeOpenCompetitionForUser(sub.user_id, otherCourse ? otherCourse.id : null); // a prize does not start another competition

  return db.prepare('SELECT * FROM subscriptions WHERE id = ?').get(subscriptionId);

  })();
}

function rejectSubscription(subscriptionId, adminId, reason) {
  const sub = db.prepare('SELECT * FROM subscriptions WHERE id = ?').get(subscriptionId);
  if (!sub) { const e = new Error('not_found'); e.code = 'NOT_FOUND'; throw e; }
  if (sub.status !== 'pending') {
    const e = new Error('invalid_status');
    e.code = 'CONFLICT';
    throw e;
  }

  const result = db.prepare(`
    UPDATE subscriptions SET status = 'rejected', reviewed_by = ?, reviewed_at = datetime('now'), rejection_reason = ?, updated_at = datetime('now')
    WHERE id = ? AND status = 'pending'
  `).run(adminId, reason || null, subscriptionId);

  if (result.changes !== 1) {
    const e = new Error('status_changed');
    e.code = 'CONFLICT';
    throw e;
  }

  logAction({ actorId: adminId, action: 'subscription_rejected', targetType: 'subscription', targetId: subscriptionId, meta: { reason } });
  return db.prepare('SELECT * FROM subscriptions WHERE id = ?').get(subscriptionId);
}

module.exports = { approveSubscription, rejectSubscription };
