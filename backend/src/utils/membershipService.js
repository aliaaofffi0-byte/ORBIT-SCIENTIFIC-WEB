const db = require('../db/connection');
const { logAction } = require('./audit');
const { creditReferralCommissionIfEligible } = require('./referral');
const { generateReferralCode } = require('./crypto');

// ORBIT_MEMBERSHIP_CODE_GENERATOR_V3
function ensureMembershipReferralCode(userId) {
  const user = db.prepare(
    'SELECT id, referral_code FROM users WHERE id = ?'
  ).get(userId);

  if (!user) {
    throw new Error('membership_user_not_found');
  }

  if (user.referral_code) {
    return user.referral_code;
  }

  let code = generateReferralCode();

  while (
    db.prepare(
      'SELECT 1 FROM users WHERE referral_code = ?'
    ).get(code)
  ) {
    code = generateReferralCode();
  }

  db.prepare(`
    UPDATE users
    SET referral_code = ?,
        updated_at = datetime('now')
    WHERE id = ?
  `).run(code, userId);

  return code;
}


function approveMembership(membershipId, adminId) {
  return db.transaction(() => {
  const um = db.prepare('SELECT * FROM user_memberships WHERE id = ?').get(membershipId);
  if (!um) { const e = new Error('not_found'); e.code = 'NOT_FOUND'; throw e; }

  // Idempotency: an already-active membership must not be approved twice.
  if (um.status === 'active') {
    return um;
  }
  // review P3: nobody approves their own payment.
  if (adminId != null && Number(adminId) === Number(um.user_id)) { const e = new Error('self_approval_forbidden'); e.code = 'CONFLICT'; throw e; }

  // ORBIT_MANUAL_PROOF_GUARD_V2
  if (!String(um.proof_image_url || '').trim()) {
    const e = new Error('payment_proof_required');
    e.code = 'CONFLICT';
    throw e;
  }

  if (um.status !== 'pending') {
    const e = new Error('invalid_status');
    e.code = 'CONFLICT';
    throw e;
  }

  const tier = db.prepare('SELECT * FROM membership_tiers WHERE id = ?').get(um.tier_id);

  const isAnnual = um.billing_cycle === 'annual';
  const durationDays = isAnnual ? 365 : 30;
  const amountPaidCents = isAnnual ? (tier.annual_price_cents || tier.monthly_price_cents * 12) : tier.monthly_price_cents;

  const startedAt = new Date().toISOString();
  const expiresAt = new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000).toISOString();

  {
    // H8: expire the other active membership first (same transaction), so the
    // "one active membership per user" unique index is never violated.
    // If activation below fails, the whole transaction rolls back.
    db.prepare(`UPDATE user_memberships SET status = 'expired' WHERE user_id = ? AND status = 'active' AND id != ?`).run(um.user_id, membershipId);

    const result = db.prepare(`
      UPDATE user_memberships SET status = 'active', started_at = ?, expires_at = ?, reviewed_by = ?, reviewed_at = datetime('now')
      WHERE id = ? AND status = 'pending'
    `).run(startedAt, expiresAt, adminId, membershipId);

    if (result.changes !== 1) {
      const e = new Error('status_changed');
      e.code = 'CONFLICT';
      throw e;
    }
  }

  // ORBIT_DIAMOND_REFERRAL_ONLY_V1
  // Only an active Diamond membership grants a referral code.
  if (
    String(tier.trip_tier || '').toLowerCase() === 'diamond' &&
    Number(tier.referral_enabled || 0) === 1
  ) {
    ensureMembershipReferralCode(um.user_id);
  }

  logAction({ actorId: adminId, action: 'membership_approved', targetType: 'user_membership', targetId: membershipId, meta: { userId: um.user_id, tierCode: tier.code, billingCycle: um.billing_cycle } });

  if (adminId == null && um.payment_method === 'orbit_balance' && amountPaidCents > 0) {
    // fix74 (third review, part 1 point 4): like a course paid from balance, the plan opens at
    // once but the referral commission on it waits for an admin (p2p_held_commissions).
    // fix116: a commission is held only for the buyer's first payment, and only if someone referred them.
    const rf = require('./referral');
    if (rf.isFirstPayment(um.user_id, 'membership', membershipId) && rf.hasReferrer(um.user_id)) {
      db.prepare("INSERT OR IGNORE INTO p2p_held_commissions (source_type, source_id, buyer_user_id, amount_paid_cents) VALUES ('membership', ?, ?, ?)").run(membershipId, um.user_id, amountPaidCents);
    }
  } else {
    creditReferralCommissionIfEligible({
      buyerUserId: um.user_id,
      amountPaidCents,
      sourceType: 'membership',
      sourceId: membershipId,
    });
  }

  return db.prepare('SELECT * FROM user_memberships WHERE id = ?').get(membershipId);
  })();
}

function rejectMembership(membershipId, adminId, reason) {
  const um = db.prepare('SELECT * FROM user_memberships WHERE id = ?').get(membershipId);
  if (!um) { const e = new Error('not_found'); e.code = 'NOT_FOUND'; throw e; }
  if (um.status !== 'pending') {
    const e = new Error('invalid_status');
    e.code = 'CONFLICT';
    throw e;
  }
  const result = db.prepare(`
    UPDATE user_memberships SET status = 'rejected', reviewed_by = ?, reviewed_at = datetime('now'), rejection_reason = ?
    WHERE id = ? AND status = 'pending'
  `).run(adminId, reason || null, membershipId);

  if (result.changes !== 1) {
    const e = new Error('status_changed');
    e.code = 'CONFLICT';
    throw e;
  }
  logAction({ actorId: adminId, action: 'membership_rejected', targetType: 'user_membership', targetId: membershipId, meta: { reason } });
  return db.prepare('SELECT * FROM user_memberships WHERE id = ?').get(membershipId);
}

module.exports = { approveMembership, rejectMembership, ensureMembershipReferralCode };
