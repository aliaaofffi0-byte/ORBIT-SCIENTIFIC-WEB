const db = require('../db/connection');
const { getActiveMembership } = require('./pricing');
const { logAction } = require('./audit');

function getPartner(userId) {
  return db.prepare('SELECT * FROM partners WHERE user_id = ?').get(userId);
}

/** Diamond membership is required just to APPLY - approval is a separate admin step. */
function applyToPartnerProgram(userId) {
  const membership = getActiveMembership(userId);
  if (!membership || membership.tier_code !== 'diamond') {
    const e = new Error('diamond_required'); e.code = 'DIAMOND_REQUIRED'; throw e;
  }
  const existing = getPartner(userId);
  if (existing) { const e = new Error('already_applied'); e.code = 'ALREADY_APPLIED'; throw e; }

  const info = db.prepare(`INSERT INTO partners (user_id, status) VALUES (?, 'pending')`).run(userId);
  logAction({ actorId: userId, action: 'partner_application_submitted', targetType: 'partner', targetId: info.lastInsertRowid });
  return db.prepare('SELECT * FROM partners WHERE id = ?').get(info.lastInsertRowid);
}

function approvePartner(partnerId, adminId, commissionPercent) {
  const partner = db.prepare('SELECT * FROM partners WHERE id = ?').get(partnerId);
  if (!partner) { const e = new Error('not_found'); e.code = 'NOT_FOUND'; throw e; }
  db.prepare(`
    UPDATE partners SET status = 'approved', commission_percent = ?, reviewed_by = ?, reviewed_at = datetime('now')
    WHERE id = ?
  `).run(commissionPercent || partner.commission_percent, adminId, partnerId);
  logAction({ actorId: adminId, action: 'partner_approved', targetType: 'partner', targetId: partnerId, meta: { userId: partner.user_id } });
  return db.prepare('SELECT * FROM partners WHERE id = ?').get(partnerId);
}

function rejectPartner(partnerId, adminId, reason) {
  const partner = db.prepare('SELECT * FROM partners WHERE id = ?').get(partnerId);
  if (!partner) { const e = new Error('not_found'); e.code = 'NOT_FOUND'; throw e; }
  db.prepare(`
    UPDATE partners SET status = 'rejected', reviewed_by = ?, reviewed_at = datetime('now'), rejection_reason = ?
    WHERE id = ?
  `).run(adminId, reason || null, partnerId);
  logAction({ actorId: adminId, action: 'partner_rejected', targetType: 'partner', targetId: partnerId, meta: { reason } });
  return db.prepare('SELECT * FROM partners WHERE id = ?').get(partnerId);
}

function setPartnerStatus(partnerId, adminId, status) {
  if (!['approved', 'suspended'].includes(status)) { const e = new Error('invalid_status'); e.code = 'INVALID'; throw e; }
  db.prepare('UPDATE partners SET status = ? WHERE id = ?').run(status, partnerId);
  logAction({ actorId: adminId, action: 'partner_status_changed', targetType: 'partner', targetId: partnerId, meta: { status } });
  return db.prepare('SELECT * FROM partners WHERE id = ?').get(partnerId);
}

/** Full stats for the partner dashboard - always computed fresh from real data. */
function getPartnerStats(userId) {
  const totalReferrals = db.prepare('SELECT COUNT(*) c FROM referrals WHERE referrer_id = ?').get(userId).c;

  const totalSubscriptionValue = db.prepare(`
    SELECT COALESCE(SUM(s.price_paid_cents), 0) c
    FROM referrals r JOIN subscriptions s ON s.user_id = r.referred_id
    WHERE r.referrer_id = ? AND s.status = 'active'
  `).get(userId).c;

  const totalCommissionsEarned = db.prepare(`
    SELECT COALESCE(SUM(amount_cents), 0) c FROM wallet_transactions
    WHERE user_id = ? AND type = 'credit' AND source_type = 'referral_commission'
  `).get(userId).c;

  const referredStudents = db.prepare(`
    SELECT u.id, u.first_name, u.last_name, u.email, r.created_at AS referred_at,
      (SELECT COUNT(*) FROM subscriptions s WHERE s.user_id = u.id AND s.status = 'active') AS active_courses
    FROM referrals r JOIN users u ON u.id = r.referred_id
    WHERE r.referrer_id = ? ORDER BY r.created_at DESC
  `).all(userId);

  return { totalReferrals, totalSubscriptionValue, totalCommissionsEarned, referredStudents };
}

module.exports = { getPartner, applyToPartnerProgram, approvePartner, rejectPartner, setPartnerStatus, getPartnerStats };
