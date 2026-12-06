const db = require('../db/connection');
const { getActiveMembership } = require('./pricing');
const { logAction } = require('./audit');

const BASE_COMMISSION_PERCENT = 1;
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
    VALUES (?, 1, 0, datetime('now'), datetime('now'))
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

      db.prepare(`
        INSERT INTO wallet_balances (
          user_id,
          balance_cents,
          updated_at
        )
        VALUES (?, ?, datetime('now'))

        ON CONFLICT(user_id)
        DO UPDATE SET
          balance_cents =
            wallet_balances.balance_cents +
            excluded.balance_cents,
          updated_at = datetime('now')
      `).run(
        referrerId,
        commissionCents
      );

      const walletTx =
        db.prepare(`
          INSERT INTO wallet_transactions (
            user_id,
            type,
            amount_cents,
            source_type,
            source_id,
            description
          )
          VALUES (
            ?,
            'credit',
            ?,
            'referral_commission',
            ?,
            ?
          )
        `).run(
          referrerId,
          commissionCents,
          normalizedSourceId,
          marker
        );

      db.prepare(`
        UPDATE referral_commissions
        SET wallet_transaction_id = ?
        WHERE id = ?
      `).run(
        walletTx.lastInsertRowid,
        ledgerInsert.lastInsertRowid
      );

      return {
        commissionCents,
        commissionPercent,
        referrerId,
        ledgerId:
          Number(ledgerInsert.lastInsertRowid),
        walletTransactionId:
          Number(walletTx.lastInsertRowid)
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
      walletTransactionId:
        result.walletTransactionId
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
  creditReferralCommissionIfEligible
};
