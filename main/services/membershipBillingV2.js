const db = require('../db/connection');

function normalizeCycle(value) {
  return value === 'annual'
    ? 'annual'
    : 'monthly';
}

function getTier(tierId) {
  return db.prepare(`
    SELECT
      id,
      code,
      name_ar,
      name_en,
      monthly_price_cents,
      annual_price_cents
    FROM membership_tiers
    WHERE id = ?
  `).get(Number(tierId));
}

function getTierPrice(
  tierId,
  billingCycle
) {
  const tier =
    getTier(tierId);

  if (!tier) {
    const e =
      new Error(
        'membership_tier_not_found'
      );

    e.code =
      'MEMBERSHIP_TIER_NOT_FOUND';

    throw e;
  }

  const cycle =
    normalizeCycle(
      billingCycle
    );

  const amountCents =
    cycle === 'annual'
      ? Number(
          tier.annual_price_cents
        )
      : Number(
          tier.monthly_price_cents
        );

  if (
    !Number.isInteger(amountCents) ||
    amountCents <= 0
  ) {
    const e =
      new Error(
        'membership_price_invalid'
      );

    e.code =
      'MEMBERSHIP_PRICE_INVALID';

    throw e;
  }

  return {
    tier,
    billingCycle: cycle,
    amountCents,

    /*
      Existing Orbit membership pricing
      is preserved exactly as stored.

      Payment provider conversion/units
      are handled by the provider adapter.
    */
    currency: 'IQD'
  };
}


function addBillingPeriod(
  baseValue,
  billingCycle
) {
  const cycle =
    normalizeCycle(
      billingCycle
    );

  const d =
    baseValue
      ? new Date(baseValue)
      : new Date();

  if (
    Number.isNaN(
      d.getTime()
    )
  ) {
    throw new Error(
      'invalid_billing_date'
    );
  }

  if (cycle === 'annual') {

    d.setUTCFullYear(
      d.getUTCFullYear() + 1
    );

  } else {

    const originalDay =
      d.getUTCDate();

    d.setUTCDate(1);

    d.setUTCMonth(
      d.getUTCMonth() + 1
    );

    const lastDay =
      new Date(
        Date.UTC(
          d.getUTCFullYear(),
          d.getUTCMonth() + 1,
          0
        )
      ).getUTCDate();

    d.setUTCDate(
      Math.min(
        originalDay,
        lastDay
      )
    );
  }

  return d.toISOString();
}


function extendUserMembership({
  userId,
  tierId,
  billingCycle,
  paymentMethod = 'manual_transfer'
}) {
  if (['auto_renew', 'saved_card'].includes(String(paymentMethod).toLowerCase())) {
    const error = new Error('manual_proof_payment_only');
    error.code = 'MANUAL_PROOF_PAYMENT_ONLY';
    throw error;
  }

  const current =
    db.prepare(`
      SELECT *
      FROM user_memberships
      WHERE user_id = ?
        AND status = 'active'
      ORDER BY id DESC
      LIMIT 1
    `).get(userId);

  const now =
    new Date().toISOString();

  if (!current) {

    const expiry =
      addBillingPeriod(
        now,
        billingCycle
      );

    const result =
      db.prepare(`
        INSERT INTO user_memberships (
          user_id,
          tier_id,
          status,
          billing_cycle,
          payment_method,
          started_at,
          expires_at,
          reviewed_at
        )
        VALUES (
          ?,
          ?,
          'active',
          ?,
          ?,
          ?,
          ?,
          datetime('now')
        )
      `).run(
        userId,
        tierId,
        normalizeCycle(
          billingCycle
        ),
        paymentMethod,
        now,
        expiry
      );

    return db.prepare(`
      SELECT *
      FROM user_memberships
      WHERE id = ?
    `).get(
      result.lastInsertRowid
    );
  }

  const base =
    current.expires_at &&
    new Date(
      current.expires_at
    ).getTime() > Date.now()
      ? current.expires_at
      : now;

  const newExpiry =
    addBillingPeriod(
      base,
      billingCycle
    );

  db.prepare(`
    UPDATE user_memberships
    SET
      tier_id = ?,
      status = 'active',
      billing_cycle = ?,
      payment_method =
        COALESCE(
          payment_method,
          ?
        ),
      expires_at = ?,
      rejection_reason = NULL
    WHERE id = ?
      AND user_id = ?
  `).run(
    tierId,
    normalizeCycle(
      billingCycle
    ),
    paymentMethod,
    newExpiry,
    current.id,
    userId
  );

  return db.prepare(`
    SELECT *
    FROM user_memberships
    WHERE id = ?
  `).get(current.id);
}


module.exports = {
  normalizeCycle,
  getTier,
  getTierPrice,
  addBillingPeriod,
  extendUserMembership
};
