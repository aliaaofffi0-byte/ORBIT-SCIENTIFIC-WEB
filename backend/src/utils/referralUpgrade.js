const db = require('../db/connection');
const walletEngine = require('./wallet');

// fix85: flat 10% (BASE = MAX), so no upgrade is possible or sold any more.
const BASE_PERCENT = 10;
const MAX_PERCENT = 10;

/*
 * IMPORTANT:
 * Orbit's IQD payment system stores IQD values directly in the existing
 * amount_cents columns.
 *
 * Therefore:
 * 100,000 IQD = 100000 internally.
 */
const UPGRADE_PRICE_IQD = 100000;

function makeError(code, message) {
  const err = new Error(message || code);
  err.code = code;
  return err;
}

function getActiveDiamondMembership(userId) {
  return db.prepare(`
    SELECT
      um.id,
      um.user_id,
      um.tier_id,
      um.status,
      um.expires_at,
      mt.code AS tier_code
    FROM user_memberships um
    JOIN membership_tiers mt
      ON mt.id = um.tier_id
    WHERE um.user_id = ?
      AND um.status = 'active'
      AND LOWER(mt.code) = 'diamond'
      AND (
        um.expires_at IS NULL
        OR datetime(um.expires_at) > datetime('now')
      )
    ORDER BY um.id DESC
    LIMIT 1
  `).get(userId);
}

function ensureProfile(userId) {
  db.prepare(`
    INSERT INTO referral_profiles (
      user_id,
      commission_percent,
      total_upgrade_steps,
      created_at,
      updated_at
    )
    VALUES (?, ?, 0, datetime('now'), datetime('now'))
    ON CONFLICT(user_id) DO NOTHING
  `).run(userId, BASE_PERCENT);

  return db.prepare(`
    SELECT *
    FROM referral_profiles
    WHERE user_id = ?
  `).get(userId);
}

function getStatus(userId) {
  const membership = getActiveDiamondMembership(userId);

  const existingProfile = db.prepare(`
    SELECT *
    FROM referral_profiles
    WHERE user_id = ?
  `).get(userId);

  const currentPercent = Math.max(
    BASE_PERCENT,
    existingProfile ? Number(existingProfile.commission_percent) : BASE_PERCENT
  );

  const wallet = walletEngine.getWalletSummary(userId);

  return {
    diamondActive: !!membership,
    commissionPercent: currentPercent,
    totalUpgradeSteps: existingProfile
      ? Number(existingProfile.total_upgrade_steps)
      : Math.max(0, currentPercent - BASE_PERCENT),
    maximumPercent: MAX_PERCENT,
    upgradePriceIQD: UPGRADE_PRICE_IQD,
    canUpgrade:
      !!membership &&
      currentPercent < MAX_PERCENT,
    wallet
  };
}

function upgradeWithWallet(userId) {
  if (!Number.isInteger(Number(userId)) || Number(userId) <= 0) {
    throw makeError('INVALID_USER');
  }

  const run = db.transaction(() => {
    const membership = getActiveDiamondMembership(userId);

    if (!membership) {
      throw makeError(
        'DIAMOND_REQUIRED',
        'Active Diamond membership required'
      );
    }

    const pendingExternal = db.prepare(`
      SELECT id
      FROM referral_rate_upgrades
      WHERE user_id = ?
        AND payment_source = 'external_payment'
        AND status = 'pending'
      ORDER BY id DESC
      LIMIT 1
    `).get(userId);

    if (pendingExternal) {
      throw makeError(
        'EXTERNAL_UPGRADE_PENDING',
        'External referral upgrade payment is still pending'
      );
    }

    const profile = ensureProfile(userId);

    const fromPercent =
      Number(profile.commission_percent);

    if (
      fromPercent < BASE_PERCENT ||
      fromPercent > MAX_PERCENT
    ) {
      throw makeError(
        'INVALID_REFERRAL_PROFILE'
      );
    }

    if (fromPercent >= MAX_PERCENT) {
      throw makeError(
        'MAX_COMMISSION_REACHED',
        'Maximum referral commission reached'
      );
    }

    const toPercent = fromPercent + 1;

    const wallet =
      walletEngine.getWalletSummary(userId);

    if (
      Number(wallet.availableCents) <
      UPGRADE_PRICE_IQD
    ) {
      throw makeError(
        'INSUFFICIENT_WALLET_FUNDS',
        'Insufficient available wallet balance'
      );
    }

    const balanceRow = db.prepare(`
      SELECT balance_cents
      FROM wallet_balances
      WHERE user_id = ?
    `).get(userId);

    if (
      !balanceRow ||
      Number(balanceRow.balance_cents) <
        UPGRADE_PRICE_IQD
    ) {
      throw makeError(
        'INSUFFICIENT_WALLET_FUNDS'
      );
    }

    const upgradeResult = db.prepare(`
      INSERT INTO referral_rate_upgrades (
        user_id,
        from_percent,
        to_percent,
        amount_cents,
        payment_source,
        status,
        created_at
      )
      VALUES (
        ?,
        ?,
        ?,
        ?,
        'wallet',
        'completed',
        datetime('now')
      )
    `).run(
      userId,
      fromPercent,
      toPercent,
      UPGRADE_PRICE_IQD
    );

    const upgradeId =
      Number(upgradeResult.lastInsertRowid);

    const debitResult = db.prepare(`
      UPDATE wallet_balances
      SET
        balance_cents =
          balance_cents - ?,
        updated_at =
          datetime('now')
      WHERE user_id = ?
        AND balance_cents >= ?
    `).run(
      UPGRADE_PRICE_IQD,
      userId,
      UPGRADE_PRICE_IQD
    );

    if (debitResult.changes !== 1) {
      throw makeError(
        'INSUFFICIENT_WALLET_FUNDS'
      );
    }

    const walletTx = db.prepare(`
      INSERT INTO wallet_transactions (
        user_id,
        type,
        amount_cents,
        source_type,
        source_id,
        description,
        created_at
      )
      VALUES (
        ?,
        'debit',
        ?,
        'referral_rate_upgrade',
        ?,
        ?,
        datetime('now')
      )
    `).run(
      userId,
      UPGRADE_PRICE_IQD,
      upgradeId,
      `Referral commission upgrade ${fromPercent}% -> ${toPercent}%`
    );

    db.prepare(`
      UPDATE referral_rate_upgrades
      SET wallet_transaction_id = ?
      WHERE id = ?
    `).run(
      Number(walletTx.lastInsertRowid),
      upgradeId
    );

    const profileUpdate = db.prepare(`
      UPDATE referral_profiles
      SET
        commission_percent = ?,
        total_upgrade_steps =
          total_upgrade_steps + 1,
        updated_at =
          datetime('now')
      WHERE user_id = ?
        AND commission_percent = ?
        AND commission_percent < ?
    `).run(
      toPercent,
      userId,
      fromPercent,
      MAX_PERCENT
    );

    if (profileUpdate.changes !== 1) {
      throw makeError(
        'REFERRAL_PROFILE_CONFLICT'
      );
    }

    return {
      upgradeId,
      paymentSource: 'wallet',
      amountIQD: UPGRADE_PRICE_IQD,
      fromPercent,
      toPercent,
      walletTransactionId:
        Number(walletTx.lastInsertRowid)
    };
  });

  return run();
}


function createExternalUpgrade(userId) {
  if (
    !Number.isInteger(Number(userId)) ||
    Number(userId) <= 0
  ) {
    throw makeError('INVALID_USER');
  }

  const run = db.transaction(() => {
    const membership =
      getActiveDiamondMembership(userId);

    if (!membership) {
      throw makeError(
        'DIAMOND_REQUIRED',
        'Active Diamond membership required'
      );
    }

    const profile = ensureProfile(userId);

    const fromPercent =
      Number(profile.commission_percent);

    if (
      fromPercent < BASE_PERCENT ||
      fromPercent > MAX_PERCENT
    ) {
      throw makeError(
        'INVALID_REFERRAL_PROFILE'
      );
    }

    if (fromPercent >= MAX_PERCENT) {
      throw makeError(
        'MAX_COMMISSION_REACHED'
      );
    }

    /*
     * Do not allow multiple open external upgrades
     * for the same user.
     */
    const existingPending = db.prepare(`
      SELECT *
      FROM referral_rate_upgrades
      WHERE user_id = ?
        AND payment_source = 'external_payment'
        AND status = 'pending'
      ORDER BY id DESC
      LIMIT 1
    `).get(userId);

    if (existingPending) {
      return existingPending;
    }

    const result = db.prepare(`
      INSERT INTO referral_rate_upgrades (
        user_id,
        from_percent,
        to_percent,
        amount_cents,
        payment_source,
        status,
        created_at
      )
      VALUES (
        ?,
        ?,
        ?,
        ?,
        'external_payment',
        'pending',
        datetime('now')
      )
    `).run(
      userId,
      fromPercent,
      fromPercent + 1,
      UPGRADE_PRICE_IQD
    );

    return db.prepare(`
      SELECT *
      FROM referral_rate_upgrades
      WHERE id = ?
    `).get(result.lastInsertRowid);
  });

  return run();
}


function completeExternalUpgrade({
  upgradeId,
  userId,
  paymentReference
}) {
  if (
    !Number.isInteger(Number(upgradeId)) ||
    Number(upgradeId) <= 0 ||
    !Number.isInteger(Number(userId)) ||
    Number(userId) <= 0 ||
    !paymentReference
  ) {
    throw makeError(
      'INVALID_EXTERNAL_UPGRADE'
    );
  }

  const normalizedReference =
    String(paymentReference).trim();

  const run = db.transaction(() => {

    const upgrade = db.prepare(`
      SELECT *
      FROM referral_rate_upgrades
      WHERE id = ?
        AND user_id = ?
        AND payment_source =
          'external_payment'
      LIMIT 1
    `).get(
      Number(upgradeId),
      Number(userId)
    );

    if (!upgrade) {
      throw makeError(
        'UPGRADE_NOT_FOUND'
      );
    }

    /*
     * Idempotent callback:
     * if already completed with the SAME payment
     * reference, return the completed row.
     */
    if (upgrade.status === 'completed') {
      if (
        String(
          upgrade.payment_reference || ''
        ) === normalizedReference
      ) {
        return {
          alreadyCompleted: true,
          upgrade
        };
      }

      throw makeError(
        'UPGRADE_ALREADY_COMPLETED'
      );
    }

    if (upgrade.status !== 'pending') {
      throw makeError(
        'UPGRADE_NOT_PENDING'
      );
    }

    const profile = ensureProfile(userId);

    const currentPercent =
      Number(profile.commission_percent);

    if (
      currentPercent !==
      Number(upgrade.from_percent)
    ) {
      throw makeError(
        'REFERRAL_PROFILE_CONFLICT'
      );
    }

    if (
      Number(upgrade.to_percent) !==
      currentPercent + 1 ||
      Number(upgrade.to_percent) >
      MAX_PERCENT
    ) {
      throw makeError(
        'INVALID_UPGRADE_STEP'
      );
    }

    if (
      Number(upgrade.amount_cents) !==
      UPGRADE_PRICE_IQD
    ) {
      throw makeError(
        'INVALID_UPGRADE_AMOUNT'
      );
    }

    /*
     * payment_reference has a UNIQUE partial
     * index in the database, preventing one
     * successful payment from fulfilling
     * multiple upgrades.
     */
    const updateUpgrade = db.prepare(`
      UPDATE referral_rate_upgrades
      SET
        status = 'completed',
        payment_reference = ?,
        reviewed_at = datetime('now')
      WHERE id = ?
        AND user_id = ?
        AND status = 'pending'
        AND payment_reference IS NULL
    `).run(
      normalizedReference,
      Number(upgradeId),
      Number(userId)
    );

    if (updateUpgrade.changes !== 1) {
      throw makeError(
        'UPGRADE_COMPLETION_CONFLICT'
      );
    }

    const updateProfile = db.prepare(`
      UPDATE referral_profiles
      SET
        commission_percent = ?,
        total_upgrade_steps =
          total_upgrade_steps + 1,
        updated_at = datetime('now')
      WHERE user_id = ?
        AND commission_percent = ?
        AND commission_percent < ?
    `).run(
      Number(upgrade.to_percent),
      Number(userId),
      currentPercent,
      MAX_PERCENT
    );

    if (updateProfile.changes !== 1) {
      throw makeError(
        'REFERRAL_PROFILE_CONFLICT'
      );
    }

    return {
      alreadyCompleted: false,
      upgrade: db.prepare(`
        SELECT *
        FROM referral_rate_upgrades
        WHERE id = ?
      `).get(Number(upgradeId))
    };
  });

  try {
    return run();
  } catch (e) {
    /*
     * Convert SQLite unique-reference failure
     * to a controlled application error.
     */
    if (
      String(e && e.message || '')
        .includes(
          'referral_rate_upgrades.payment_reference'
        )
    ) {
      throw makeError(
        'PAYMENT_REFERENCE_ALREADY_USED'
      );
    }

    throw e;
  }
}

module.exports = {
  BASE_PERCENT,
  MAX_PERCENT,
  UPGRADE_PRICE_IQD,
  getActiveDiamondMembership,
  ensureProfile,
  getStatus,
  upgradeWithWallet,
  createExternalUpgrade,
  completeExternalUpgrade
};
