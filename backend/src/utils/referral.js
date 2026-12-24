const db = require('../db/connection');
const { getActiveMembership } = require('./pricing');
const { logAction } = require('./audit');

// fix85: a flat 10% for every Diamond referrer (the paid 1% -> 10% upgrade is retired).
const BASE_COMMISSION_PERCENT = 10;
const MAX_COMMISSION_PERCENT = 10;

function normalizePercent(value) {
  const n = Number(value);

  if (!Number.isFinite(n)) {
    return BASE_COMMISSION_PERCENT;
  }

  return Math.min(
    MAX_COMMISSION_PERCENT,
    Math.max(BASE_COMMISSION_PERCENT, Math.trunc(n))
  );
}

function ensureReferralProfile(userId) {
  db.prepare(`
    INSERT INTO referral_profiles (
      user_id,
      commission_percent,
      total_upgrade_steps,
      created_at,
      updated_at
    )
    VALUES (?, 10, 0, datetime('now'), datetime('now'))
    ON CONFLICT(user_id) DO NOTHING
  `).run(userId);

  return db.prepare(`
    SELECT *
    FROM referral_profiles
    WHERE user_id = ?
  `).get(userId);
}

function getReferralProfile(userId) {
  const row = db.prepare(`
    SELECT *
    FROM referral_profiles
    WHERE user_id = ?
  `).get(userId);

  return row || ensureReferralProfile(userId);
}

function isActiveDiamond(userId) {
  const membership = getActiveMembership(userId);

  return Boolean(
    membership &&
    membership.tier_code === 'diamond'
  );
}

function getReferralProgramStatus(userId) {
  if (!isActiveDiamond(userId)) {
    return {
      eligible: false,
      activeDiamond: false,
      commissionPercent: 0,
      baseCommissionPercent: BASE_COMMISSION_PERCENT,
      maxCommissionPercent: MAX_COMMISSION_PERCENT,
      totalUpgradeSteps: 0
    };
  }

  const profile = getReferralProfile(userId);

  return {
    eligible: true,
    activeDiamond: true,
    commissionPercent: normalizePercent(profile.commission_percent),
    baseCommissionPercent: BASE_COMMISSION_PERCENT,
    maxCommissionPercent: MAX_COMMISSION_PERCENT,
    totalUpgradeSteps: Number(profile.total_upgrade_steps || 0)
  };
}

// fix116: the referrer earns only on the first payment (a course or a plan) of the person they
// brought. The first payment a buyer makes is recorded once; any later one returns false.
function isFirstPayment(buyerUserId, sourceType, sourceId) {
  const u = Number(buyerUserId), t = String(sourceType || ''), i = String(sourceId ?? '');
  if (!u || !t || !i) return false;
  db.prepare('INSERT OR IGNORE INTO referral_first_payment (buyer_user_id, source_type, source_id) VALUES (?, ?, ?)').run(u, t, i);
  const r = db.prepare('SELECT source_type, source_id FROM referral_first_payment WHERE buyer_user_id = ?').get(u);
  return !!r && r.source_type === t && String(r.source_id) === i;
}
function hasReferrer(buyerUserId) {
  return !!db.prepare('SELECT 1 FROM referrals WHERE referred_id = ? AND referrer_id IS NOT NULL AND referrer_id != referred_id').get(Number(buyerUserId));
}

function creditReferralCommissionIfEligible({
  buyerUserId,
  amountPaidCents,
  sourceType,
  sourceId
}) {
  const buyerId = Number(buyerUserId);
  const paid = Number(amountPaidCents);
  const normalizedSourceType =
    String(sourceType || '').trim();
  const normalizedSourceId =
    String(sourceId ?? '').trim();

  if (
    !Number.isInteger(buyerId) ||
    buyerId <= 0 ||
    !Number.isFinite(paid) ||
    paid <= 0 ||
    !normalizedSourceType ||
    !normalizedSourceId
  ) {
    return null;
  }

  if (!isFirstPayment(buyerId, normalizedSourceType, normalizedSourceId)) {
    return null;
  }

  const referral = db.prepare(`
    SELECT
      referrer_id,
      referred_id,
      expires_at
    FROM referrals
    WHERE referred_id = ?
    LIMIT 1
  `).get(buyerId);

  if (!referral) {
    return null;
  }

  const referrerId =
    Number(referral.referrer_id);

  if (
    !Number.isInteger(referrerId) ||
    referrerId <= 0 ||
    referrerId === buyerId
  ) {
    return null;
  }

  if (
    referral.expires_at &&
    new Date(referral.expires_at).getTime() <
      Date.now()
  ) {
    return null;
  }

  if (!isActiveDiamond(referrerId)) {
    return null;
  }

  const profile =
    getReferralProfile(referrerId);

  const commissionPercent =
    normalizePercent(
      profile.commission_percent
    );

  const commissionCents =
    Math.round(
      paid * commissionPercent / 100
    );

  if (
    !Number.isInteger(commissionCents) ||
    commissionCents <= 0
  ) {
    return null;
  }

  const marker =
    `REFERRAL:${normalizedSourceType}:${normalizedSourceId}`;

  const applyCommission =
    db.transaction(() => {

      const ledgerInsert =
        db.prepare(`
          INSERT OR IGNORE INTO
          referral_commissions (
            referrer_id,
            referred_user_id,
            source_type,
            source_id,
            amount_paid_cents,
            commission_percent,
            commission_cents
          )
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(
          referrerId,
          buyerId,
          normalizedSourceType,
          normalizedSourceId,
          Math.round(paid),
          commissionPercent,
          commissionCents
        );

      if (ledgerInsert.changes !== 1) {
        return null;
      }

      // fix85: the commission is real money in the Orbit (P2P) balance: spend it on the site
      // or cash it out through an agent.
      db.prepare(`
        INSERT INTO p2p_balances (user_id, balance_cents)
        VALUES (?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
          balance_cents = p2p_balances.balance_cents + excluded.balance_cents,
          updated_at = datetime('now')
      `).run(referrerId, commissionCents);

      const ledger = db.prepare(`
        INSERT INTO p2p_ledger (kind, user_id, amount_cents, note)
        VALUES ('referral', ?, ?, ?)
      `).run(referrerId, commissionCents, marker);

      db.prepare(`
        UPDATE referral_commissions
        SET p2p_ledger_id = ?
        WHERE id = ?
      `).run(
        ledger.lastInsertRowid,
        ledgerInsert.lastInsertRowid
      );

      return {
        commissionCents,
        commissionPercent,
        referrerId,
        ledgerId:
          Number(ledgerInsert.lastInsertRowid),
        ledgerEntryId:
          Number(ledger.lastInsertRowid)
      };
    });

  const result = applyCommission();

  if (!result) {
    return null;
  }

  logAction({
    actorId: result.referrerId,
    action: 'referral_commission_credited',
    targetType: 'user',
    targetId: buyerId,
    meta: {
      sourceType:
        normalizedSourceType,
      sourceId:
        normalizedSourceId,
      amountPaidCents:
        Math.round(paid),
      commissionPercent:
        result.commissionPercent,
      commissionCents:
        result.commissionCents,
      ledgerId:
        result.ledgerId,
      ledgerEntryId:
        result.ledgerEntryId
    }
  });

  return result.commissionCents;
}

module.exports = {
  BASE_COMMISSION_PERCENT,
  MAX_COMMISSION_PERCENT,
  ensureReferralProfile,
  getReferralProfile,
  getReferralProgramStatus,
  isActiveDiamond,
  isFirstPayment,
  hasReferrer,
  creditReferralCommissionIfEligible
};
