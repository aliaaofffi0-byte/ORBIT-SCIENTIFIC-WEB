const express = require('express');
const crypto = require('crypto');

const db = require('../db/connection');
const { creditReferralCommissionIfEligible } = require('../utils/referral');
const {
  ensureMembershipReferralCode
} = require('../utils/membershipService');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();


// ORBIT_MANUAL_PROOF_ONLY_FINAL_V2
//
// FINAL PAYMENT RULE:
// Every payment is a manual transfer.
// Every payment requires proof.
// Activation occurs only after admin approval.
// No automatic charging.
// No recurring charging.
// No raw card storage.
// No CVV storage.

// ORBIT_MANUAL_PROOF_ONLY_FINAL_V3
// Automatic payment routes (ZainCash, card, recurring charging, Apple in-app
// purchase) are closed for every method, whatever the letter case, encoding or
// trailing slash. Express routing is case-insensitive, so the check works on a
// normalised path. They can only be reopened on purpose through env flags.
function orbitNormalisedPaymentPath(raw) {
  let p = String(raw || '');
  for (let i = 0; i < 3; i++) { try { const d = decodeURIComponent(p); if (d === p) break; p = d; } catch (e) { break; } }
  p = p.toLowerCase().replace(/\\/g, '/').replace(/\/{2,}/g, '/').replace(/\/+$/, '');
  return p || '/';
}
router.use((req, res, next) => {
  const path = orbitNormalisedPaymentPath(req.path);
  const method = String(req.method || '').toUpperCase();
  const automatic =
    /^\/(zaincash|card)(\/|$)/.test(path) ||
    /^\/membership\/card(\/|$)/.test(path) ||
    /^\/recurring\/process-due$/.test(path) ||
    /^\/recurring\/[^/]+\/resume$/.test(path) ||
    (method === 'POST' && path === '/transactions');
  const apple = /^\/apple(\/|$)/.test(path);
  if ((automatic && process.env.ORBIT_AUTOMATIC_PAYMENTS_ENABLED !== '1') ||
      (apple && process.env.ORBIT_APPLE_IAP_ENABLED !== '1')) {
    return res.status(409).json({
      error: 'manual_proof_payment_only',
      message: 'يتم الدفع عن طريق التحويل ثم رفع إثبات الدفع للمراجعة.'
    });
  }
  next();
});


router.get(
  '/manual-policy',
  (req, res) => {
    res.json({

      policy:
        'manual_proof_only',

      proofRequired:
        true,

      adminApprovalRequired:
        true,

      automaticCharging:
        false,

      autoRenew:
        false,

      rawCardStorage:
        false,

      cvvStorage:
        false,

      course: {
        payment:
          'one_time_manual_transfer',

        proofRequired:
          true
      },

      membership: {
        payment:
          'manual_transfer',

        renewal:
          'manual',

        proofRequired:
          true
      },

      flow: [
        'select_payment_method',
        'show_transfer_details',
        'customer_transfers_payment',
        'upload_proof',
        'pending',
        'admin_review',
        'activation'
      ]
    });
  }
);



// ORBIT_MEMBERSHIP_AUTORENEW_SAFE_V1

const {
  getTierPrice: getMembershipTierPrice
} = require('../services/membershipBillingV2');


router.post(
  '/membership/quote',
  requireAuth,
  (req, res) => {
    try {
      const tierId =
        Number(req.body?.tierId);

      const billingCycle =
        req.body?.billingCycle === 'annual'
          ? 'annual'
          : 'monthly';

      const pricing =
        getMembershipTierPrice(
          tierId,
          billingCycle
        );

      res.json({
        tier: {
          id: pricing.tier.id,
          code: pricing.tier.code,
          name_ar: pricing.tier.name_ar,
          name_en: pricing.tier.name_en
        },

        billingCycle:
          pricing.billingCycle,

        amountCents:
          pricing.amountCents,

        currency:
          pricing.currency,

        autoRenew: false
      });

    } catch (error) {
      res.status(400).json({
        error:
          error.code ||
          'membership_quote_failed'
      });
    }
  }
);


router.get(
  '/membership/recurring/mine',
  requireAuth,
  (req, res) => {

    const rows =
      db.prepare(`
        SELECT
          rm.id,
          rm.membership_plan_id,

          mt.code AS tier_code,
          mt.name_ar,
          mt.name_en,

          rm.provider,
          rm.status,
          rm.billing_cycle,
          rm.auto_renew,

          rm.current_period_start,
          rm.current_period_end,
          rm.next_charge_at,
          rm.cancel_at_period_end,

          pt.brand,
          pt.last4,
          pt.expiry_month,
          pt.expiry_year

        FROM recurring_memberships rm

        JOIN membership_tiers mt
          ON mt.id =
             rm.membership_plan_id

        LEFT JOIN payment_tokens pt
          ON pt.id =
             rm.payment_token_id

        WHERE rm.user_id = ?

        ORDER BY rm.id DESC
      `).all(req.user.id);

    res.json({
      subscriptions: rows
    });
  }
);

// ORBIT_CARD_RECURRING_V2

const {
  provider: cardProvider,
  configured: cardConfigured,
  createHostedCheckout
} = require('../services/cardGatewayV2');

const {
  processDueMemberships
} = require('../services/recurringBillingV2');


router.get(
  '/card/status',
  (req, res) => {
    res.json({
      configured:
        cardConfigured(),

      provider:
        cardProvider() || null,

      checkout_mode:
        'hosted',

      tokenization:
        false,

      recurring_supported:
        false,

      raw_card_storage:
        false,

      cvv_storage:
        false
    });
  }
);


/*
  No raw card details accepted.

  This endpoint will eventually return
  a hosted checkout URL from Areeba /
  Al-Qaseh / selected gateway.
*/
router.post(
  '/card/checkout',
  requireAuth,
  async (req, res) => {
    try {
      if (!cardConfigured()) {
        return res.status(503).json({
          error:
            'card_gateway_not_configured'
        });
      }

      const {
        purposeType,
        purposeId
      } = req.body || {};

      if (
        !['course', 'membership']
          .includes(purposeType)
      ) {
        return res.status(400).json({
          error: 'invalid_purpose'
        });
      }

      /*
        Server pricing is mandatory.
        We intentionally stop here until
        exact course/membership pricing
        resolver is attached.
      */

      return res.status(409).json({
        error:
          'server_pricing_resolver_required'
      });

    } catch (err) {
      res.status(502).json({
        error:
          err.code ||
          'card_checkout_failed'
      });
    }
  }
);


/*
  Auto renew management.
*/

router.post(
  '/recurring/:id/cancel',
  requireAuth,
  (req, res) => {
    const row =
      db.prepare(`
        SELECT *
        FROM recurring_memberships
        WHERE id = ?
          AND user_id = ?
      `).get(
        Number(req.params.id),
        req.user.id
      );

    if (!row) {
      return res.status(404).json({
        error:
          'subscription_not_found'
      });
    }

    db.prepare(`
      UPDATE recurring_memberships
      SET
        cancel_at_period_end = 1,
        updated_at = datetime('now')
      WHERE id = ?
    `).run(row.id);

    res.json({
      ok: true,
      cancelAtPeriodEnd: true
    });
  }
);


router.post(
  '/recurring/:id/resume',
  requireAuth,
  (_req, res) => {
    // Orbit currently permits manual proof-based payments only.
    // Do not reactivate auto-renew or schedule any future charge.
    return res.status(409).json({
      error: 'manual_proof_payment_only',
      message: 'التجديد التلقائي غير متاح. يرجى إتمام الدفع اليدوي عند التجديد.'
    });
  }
);


/*
  ADMIN/INTERNAL TEST ROUTE

  Does NOT charge because the real gateway
  and membership pricing are not connected.
*/

router.post(
  '/recurring/process-due',
  requireAuth,
  async (req, res) => {

    if (
      !req.user ||
      req.user.role !== 'admin'
    ) {
      return res.status(403).json({
        error: 'forbidden'
      });
    }

    const results =
      await processDueMemberships();

    res.json({
      processed:
        results.length,
      results
    });
  }
);


// ORBIT_ZAINCASH_V2
const {
  configured: zaincashConfigured,
  verifyJWT: verifyZaincashJWT,
  initPayment: zaincashInitPayment,
  inquiry: zaincashInquiry
} = require('../services/zaincashV2');

const {
  createTransaction,
  markPaid,
  markFailed
} = require('../services/paymentV2');

const referralUpgradeEngine =
  require('../utils/referralUpgrade');

function resolveCoursePrice(courseId) {
  const course = db.prepare(`
    SELECT
      id,
      title_ar,
      title_en,
      price_cents,
      currency,
      status
    FROM courses
    WHERE id = ?
  `).get(courseId);

  if (!course || course.status !== 'active') {
    return null;
  }

  const cents =
    Number(course.price_cents || 0);

  if (!Number.isFinite(cents) || cents <= 0) {
    return null;
  }

  return {
    course,
    amountCents: Math.round(cents),
    currency: course.currency || 'IQD'
  };
}


// ORBIT_REFERRAL_UPGRADE_ZAINCASH_V1
router.post(
  '/zaincash/referral-upgrade/start',
  requireAuth,
  async (req, res) => {
    let tx = null;

    try {
      if (!zaincashConfigured()) {
        return res.status(503).json({
          error: 'zaincash_not_configured'
        });
      }

      const upgrade =
        referralUpgradeEngine
          .createExternalUpgrade(req.user.id);

      if (!upgrade || upgrade.status !== 'pending') {
        return res.status(409).json({
          error: 'referral_upgrade_not_pending'
        });
      }

      if (
        Number(upgrade.amount_cents) !==
        referralUpgradeEngine.UPGRADE_PRICE_IQD
      ) {
        throw new Error('INVALID_UPGRADE_AMOUNT');
      }

      const existing = db.prepare(`
        SELECT *
        FROM payment_transactions
        WHERE user_id = ?
          AND purpose_type = 'other'
          AND purpose_id = ?
          AND provider = 'zaincash'
        ORDER BY id DESC
        LIMIT 1
      `).get(req.user.id, upgrade.id);

      if (
        existing &&
        ['pending','requires_action','processing','paid']
          .includes(existing.status)
      ) {
        return res.status(409).json({
          error: 'referral_upgrade_payment_exists',
          transactionId: existing.id,
          status: existing.status
        });
      }

      tx = createTransaction({
        userId: req.user.id,
        purposeType: 'other',
        purposeId: upgrade.id,
        provider: 'zaincash',
        paymentMethod: 'zaincash',
        amountCents:
          referralUpgradeEngine.UPGRADE_PRICE_IQD,
        currency: 'IQD',
        metadata: {
          kind: 'referral_rate_upgrade',
          upgradeId: upgrade.id,
          fromPercent: upgrade.from_percent,
          toPercent: upgrade.to_percent
        }
      });

      const publicBase =
        String(
          process.env.PUBLIC_BASE_URL ||
          'https://orbitiraq.com'
        ).replace(/\/+$/, '');

      const result =
        await zaincashInitPayment({
          externalReferenceId:
            tx.external_reference.replace(/^other-/, ''),
          orderId:
            `orbit-referral-upgrade-${tx.id}`,
          amountIQD:
            referralUpgradeEngine.UPGRADE_PRICE_IQD,
          locale: req.locale || 'ar',
          customerPhone:
            req.body?.phone
              ? String(req.body.phone)
              : null,
          successUrl:
            `${publicBase}/api/payments-v2/zaincash/return/success`,
          failureUrl:
            `${publicBase}/api/payments-v2/zaincash/return/failure`
        });

      const gatewayId =
        result.transactionId ||
        result.transaction_id ||
        result.id ||
        null;

      const redirectUrl =
        result.redirectUrl ||
        result.redirect_url ||
        null;

      if (!gatewayId || !redirectUrl) {
        markFailed(tx.id);

        return res.status(502).json({
          error: 'zaincash_initialization_incomplete'
        });
      }

      db.prepare(`
        UPDATE payment_transactions
        SET
          gateway_transaction_id = ?,
          status = 'requires_action',
          updated_at = datetime('now')
        WHERE id = ?
      `).run(gatewayId, tx.id);

      return res.json({
        transactionId: tx.id,
        upgradeId: upgrade.id,
        amountIQD:
          referralUpgradeEngine.UPGRADE_PRICE_IQD,
        fromPercent: upgrade.from_percent,
        toPercent: upgrade.to_percent,
        redirectUrl
      });

    } catch (err) {
      if (tx?.id) {
        try {
          markFailed(tx.id);
        } catch (_) {}
      }

      const code = String(err?.code || err?.message || '');

      const isActivePaymentConflict =
        code.includes('SQLITE_CONSTRAINT') ||
        code.includes(
          'idx_payment_referral_upgrade_zaincash_active_unique'
        ) ||
        (
          code.includes('UNIQUE constraint failed') &&
          code.includes('payment_transactions')
        );

      if (isActivePaymentConflict) {
        const existingConflict = db.prepare(`
          SELECT
            id,
            status
          FROM payment_transactions
          WHERE user_id = ?
            AND purpose_type = 'other'
            AND purpose_id = ?
            AND provider = 'zaincash'
            AND status IN (
              'pending',
              'requires_action',
              'processing',
              'paid'
            )
          ORDER BY id DESC
          LIMIT 1
        `).get(
          req.user.id,
          upgrade.id
        );

        return res.status(409).json({
          error: 'referral_upgrade_payment_exists',
          transactionId:
            existingConflict?.id || null,
          status:
            existingConflict?.status || 'pending'
        });
      }

      if (code === 'DIAMOND_REQUIRED') {
        return res.status(403).json({
          error: 'diamond_required'
        });
      }

      if (code === 'MAX_COMMISSION_REACHED') {
        return res.status(409).json({
          error: 'maximum_commission_reached'
        });
      }

      console.error(
        'ZAINCASH_REFERRAL_UPGRADE_START_ERROR',
        code
      );

      return res.status(502).json({
        error: code ||
          'zaincash_referral_upgrade_start_failed'
      });
    }
  }
);

router.post(
  '/zaincash/course/:courseId/start',
  requireAuth,
  async (req, res) => {
    try {
      if (!zaincashConfigured()) {
        return res.status(503).json({
          error: 'zaincash_not_configured'
        });
      }

      const resolved =
        resolveCoursePrice(
          Number(req.params.courseId)
        );

      if (!resolved) {
        return res.status(404).json({
          error: 'course_or_price_not_found'
        });
      }

      if (
        String(resolved.currency).toUpperCase() !== 'IQD'
      ) {
        return res.status(409).json({
          error: 'zaincash_requires_iqd'
        });
      }

      const existing =
        db.prepare(`
          SELECT id,status
          FROM subscriptions
          WHERE user_id = ?
            AND course_id = ?
          ORDER BY id DESC
          LIMIT 1
        `).get(
          req.user.id,
          resolved.course.id
        );

      if (
        existing &&
        existing.status === 'active'
      ) {
        return res.status(409).json({
          error: 'already_owned'
        });
      }

      const tx = createTransaction({
        userId: req.user.id,
        purposeType: 'course',
        purposeId: resolved.course.id,
        provider: 'zaincash',
        paymentMethod: 'zaincash',
        amountCents: resolved.amountCents,
        currency: 'IQD'
      });

      const publicBase =
        String(
          process.env.PUBLIC_BASE_URL ||
          'https://orbitiraq.com'
        ).replace(/\/+$/, '');

      const result =
        await zaincashInitPayment({
          externalReferenceId:
            tx.external_reference
              .replace(/^course-/, ''),

          orderId:
            `orbit-course-${tx.id}`,

          amountIQD:
            resolved.amountCents,

          locale:
            req.locale || 'ar',

          customerPhone:
            req.body &&
            req.body.phone
              ? String(req.body.phone)
              : null,

          successUrl:
            `${publicBase}/api/payments-v2/zaincash/return/success`,

          failureUrl:
            `${publicBase}/api/payments-v2/zaincash/return/failure`
        });

      const gatewayId =
        result.transactionId ||
        result.transaction_id ||
        result.id ||
        null;

      if (gatewayId) {
        db.prepare(`
          UPDATE payment_transactions
          SET
            gateway_transaction_id = ?,
            status = 'requires_action',
            updated_at = datetime('now')
          WHERE id = ?
        `).run(
          gatewayId,
          tx.id
        );
      }

      const redirectUrl =
        result.redirectUrl ||
        result.redirect_url ||
        null;

      if (!redirectUrl) {
        return res.status(502).json({
          error: 'zaincash_redirect_missing'
        });
      }

      res.json({
        transactionId: tx.id,
        redirectUrl
      });

    } catch (err) {
      console.error(
        'ZAINCASH_START_ERROR',
        err.code || err.message
      );

      res.status(502).json({
        error:
          err.code ||
          'zaincash_start_failed'
      });
    }
  }
);

router.get(
  '/zaincash/transaction/:id/status',
  requireAuth,
  async (req, res) => {
    try {
      const tx =
        db.prepare(`
          SELECT *
          FROM payment_transactions
          WHERE id = ?
            AND user_id = ?
            AND provider = 'zaincash'
        `).get(
          Number(req.params.id),
          req.user.id
        );

      if (!tx) {
        return res.status(404).json({
          error: 'transaction_not_found'
        });
      }

      if (!tx.gateway_transaction_id) {
        return res.json({
          status: tx.status
        });
      }

      const result =
        await zaincashInquiry(
          tx.gateway_transaction_id
        );

      const status =
        String(
          result.status ||
          result.transactionStatus ||
          ''
        ).toUpperCase();

      if (
        status === 'SUCCESS' ||
        status === 'FAILED' ||
        status === 'EXPIRED'
      ) {
        finalizeZaincashTransaction(
          tx.gateway_transaction_id,
          status
        );
      }

      const fresh =
        db.prepare(`
          SELECT
            id,
            status,
            gateway_transaction_id,
            paid_at,
            failed_at
          FROM payment_transactions
          WHERE id = ?
        `).get(tx.id);

      res.json({
        transaction: fresh,
        gatewayStatus:
          status || null
      });

    } catch (err) {
      res.status(502).json({
        error:
          err.code ||
          'zaincash_inquiry_failed'
      });
    }
  }
);

// ORBIT_ZAINCASH_FINALIZE_V1

function zaincashStatusFromObject(value) {
  if (!value || typeof value !== 'object') {
    return '';
  }

  const candidates = [
    value.status,
    value.currentStatus,
    value.transactionStatus,
    value.data?.status,
    value.data?.currentStatus,
    value.transactionDetails?.status
  ];

  for (const item of candidates) {
    if (item) {
      return String(item)
        .trim()
        .toUpperCase();
    }
  }

  return '';
}



function readZaincashAmountCurrency(payload) {
  const amount =
    payload?.transactionDetails?.amount ||
    payload?.data?.amount ||
    payload?.amount ||
    null;

  const value = Number(amount?.value);
  const currency = String(amount?.currency || '')
    .trim()
    .toUpperCase();

  if (!Number.isSafeInteger(value) || value <= 0 || currency !== 'IQD') {
    const error = new Error('ZAINCASH_AMOUNT_CURRENCY_MISSING_OR_INVALID');
    error.code = 'ZAINCASH_AMOUNT_CURRENCY_MISMATCH';
    throw error;
  }

  return { value, currency };
}

// ORBIT_ZAINCASH_ADMIN_APPROVAL_V1
function fulfillZaincashCourse(tx) {
  if (!tx || tx.purpose_type !== 'course') return null;

  let sub = db.prepare(`
    SELECT * FROM subscriptions
    WHERE user_id = ? AND course_id = ?
    ORDER BY id DESC LIMIT 1
  `).get(tx.user_id, tx.purpose_id);

  // Preserve every existing subscription and its review decision.
  // Replayed ZainCash success notifications must never reset subscription state.
  if (sub) return sub;

  const inserted = db.prepare(`
    INSERT INTO subscriptions (
      user_id, course_id, status, payment_method,
      proof_image_url, price_paid_cents,
      discount_percent_applied, reviewed_at,
      created_at, updated_at
    )
    VALUES (?, ?, 'pending', 'zaincash', NULL, ?, 0,
            NULL, datetime('now'), datetime('now'))
  `).run(tx.user_id, tx.purpose_id, tx.amount_cents);

  sub = { id: inserted.lastInsertRowid };

  sub = db.prepare(
    'SELECT * FROM subscriptions WHERE id = ?'
  ).get(sub.id);

  if (!sub) throw new Error('ZAINCASH_PENDING_SUBSCRIPTION_NOT_FOUND');
  return sub;
}
function fulfillPaidZaincashTransaction(tx) {
  if (!tx) return;

  if (tx.purpose_type === 'course') {
    return fulfillZaincashCourse(tx);
  }

  if (tx.purpose_type !== 'other') {
    throw new Error(
      'UNSUPPORTED_ZAINCASH_PAYMENT_PURPOSE'
    );
  }

  let metadata = {};

  try {
    metadata = tx.metadata_json
      ? JSON.parse(tx.metadata_json)
      : {};
  } catch (_) {
    metadata = {};
  }

  if (
    metadata.kind !==
    'referral_rate_upgrade'
  ) {
    throw new Error(
      'UNSUPPORTED_ZAINCASH_OTHER_PURPOSE'
    );
  }

  const upgradeId = Number(
    metadata.upgradeId ||
    tx.purpose_id
  );

  if (
    !Number.isInteger(upgradeId) ||
    upgradeId <= 0
  ) {
    throw new Error(
      'INVALID_REFERRAL_UPGRADE_PAYMENT'
    );
  }

  if (
    Number(tx.amount_cents) !==
      Number(
        referralUpgradeEngine
          .UPGRADE_PRICE_IQD
      ) ||
    String(tx.currency)
      .toUpperCase() !== 'IQD'
  ) {
    throw new Error(
      'REFERRAL_UPGRADE_PAYMENT_AMOUNT_MISMATCH'
    );
  }

  return referralUpgradeEngine
    .completeExternalUpgrade({
      upgradeId,
      userId: tx.user_id,
      paymentReference:
        tx.gateway_transaction_id ||
        tx.external_reference
    });
}


function finalizeZaincashTransaction(
  gatewayTransactionId,
  status,
  providerPayload = null
) {
  const normalizedStatus =
    String(status || '').trim().toUpperCase();

  // IMMEDIATE serializes fulfillment across separate Node/PM2 workers.
  const finalize = db.transaction(() => {
    const tx = db.prepare(`
      SELECT *
      FROM payment_transactions
      WHERE provider = 'zaincash'
        AND gateway_transaction_id = ?
      ORDER BY id DESC
      LIMIT 1
    `).get(gatewayTransactionId);

    if (!tx) {
      return { found: false };
    }

    if (normalizedStatus === 'SUCCESS') {
      if (!providerPayload) {
        const error = new Error('ZAINCASH_PROVIDER_DETAILS_REQUIRED');
        error.code = 'ZAINCASH_AMOUNT_CURRENCY_MISMATCH';
        throw error;
      }

      const providerMoney =
        readZaincashAmountCurrency(providerPayload);

      if (
        providerMoney.value !== Number(tx.amount_cents) ||
        providerMoney.currency !== String(tx.currency || '').trim().toUpperCase()
      ) {
        const error = new Error('ZAINCASH_AMOUNT_CURRENCY_MISMATCH');
        error.code = 'ZAINCASH_AMOUNT_CURRENCY_MISMATCH';
        throw error;
      }
      // Do not return early for an already-paid transaction.
      // Older code may have committed payment before fulfillment failed.
      markPaid({
        transactionId: tx.id,
        gatewayTransactionId
      });

      const paidTx = db.prepare(`
        SELECT *
        FROM payment_transactions
        WHERE id = ?
          AND status = 'paid'
        LIMIT 1
      `).get(tx.id);

      if (!paidTx) {
        throw new Error('PAID_TRANSACTION_NOT_FOUND');
      }

      const fulfillment =
        fulfillPaidZaincashTransaction(paidTx);

      if (!fulfillment) {
        throw new Error('ZAINCASH_FULFILLMENT_NOT_CONFIRMED');
      }

      const subscriptionStatus =
        tx.purpose_type === 'course' ? fulfillment.status : null;
      const approvalRequired = subscriptionStatus === 'pending';

      return {
        found: true,
        transactionId: tx.id,
        status: 'paid',
        fulfilled: !approvalRequired,
        approvalRequired,
        subscriptionStatus,
        duplicate: tx.status === 'paid'
      };
    }

    if (
      normalizedStatus === 'FAILED' ||
      normalizedStatus === 'EXPIRED'
    ) {
      // A late failure notification cannot downgrade a paid transaction.
      if (tx.status === 'paid') {
        return {
          found: true,
          transactionId: tx.id,
          status: 'paid',
          ignored: true
        };
      }

      if (
        ['pending', 'requires_action', 'processing']
          .includes(tx.status)
      ) {
        markFailed(tx.id);
      }

      const fresh = db.prepare(`
        SELECT status
        FROM payment_transactions
        WHERE id = ?
      `).get(tx.id);

      return {
        found: true,
        transactionId: tx.id,
        status: fresh?.status || tx.status
      };
    }

    return {
      found: true,
      transactionId: tx.id,
      status: tx.status,
      ignored: true
    };
  });

  // Nested better-sqlite3 transactions use savepoints for referral helpers.
  return finalize.immediate();
}


router.get(
  '/zaincash/return/success',
  async (req, res) => {
    try {
      const token =
        String(
          req.query.token || ''
        );

      if (!token) {
        return res.redirect(
          '/student.html?payment=zaincash-verification-required'
        );
      }

      const payload =
        verifyZaincashJWT(
          token
        );

      const gatewayTransactionId =
        payload.transactionId ||
        payload.data?.transactionId ||
        payload.transactionDetails?.transactionId ||
        null;

      if (!gatewayTransactionId) {
        return res.redirect(
          '/student.html?payment=zaincash-verification-required'
        );
      }

      const inquiry =
        await zaincashInquiry(
          gatewayTransactionId
        );

      const status =
        zaincashStatusFromObject(
          inquiry
        );

      const finalized = finalizeZaincashTransaction(
        gatewayTransactionId,
        status,
        inquiry
      );

      if (status === 'SUCCESS') {
        if (
          finalized &&
          finalized.found === true &&
          finalized.status === 'paid'
        ) {
          if (finalized.approvalRequired === true) {
            return res.redirect(
              '/student.html?payment=zaincash-pending-review'
            );
          }

          if (finalized.fulfilled === true) {
            return res.redirect(
              '/student.html?payment=zaincash-success'
            );
          }
        }

        return res.redirect(
          '/student.html?payment=zaincash-verification-required'
        );
      }

      return res.redirect(
        '/student.html?payment=zaincash-pending'
      );

    } catch (error) {
      console.error(
        'ZAINCASH_SUCCESS_CALLBACK_ERROR',
        error.code ||
        error.message
      );

      return res.redirect(
        '/student.html?payment=zaincash-verification-failed'
      );
    }
  }
);


router.get(
  '/zaincash/return/failure',
  async (req, res) => {
    const verificationRequired =
      '/student.html?payment=zaincash-verification-required';

    const pending =
      '/student.html?payment=zaincash-pending';

    const verificationFailed =
      '/student.html?payment=zaincash-verification-failed';

    try {
      const token = String(req.query.token || '');

      if (!token) {
        return res.redirect(verificationRequired);
      }

      const payload = verifyZaincashJWT(token);

      const gatewayTransactionId =
        payload.transactionId ||
        payload.data?.transactionId ||
        payload.transactionDetails?.transactionId ||
        null;

      if (!gatewayTransactionId) {
        return res.redirect(verificationRequired);
      }

      // A browser redirect is not proof of payment failure.
      // Always verify the provider's current transaction state.
      const inquiry = await zaincashInquiry(gatewayTransactionId);
      const status = zaincashStatusFromObject(inquiry);

      if (status === 'SUCCESS') {
        const finalized = finalizeZaincashTransaction(
          gatewayTransactionId,
          status,
          inquiry
        );

        if (
          finalized?.found === true &&
          finalized.status === 'paid'
        ) {
          if (finalized.approvalRequired === true) {
            return res.redirect(
              '/student.html?payment=zaincash-pending-review'
            );
          }

          if (finalized.fulfilled === true) {
            return res.redirect(
              '/student.html?payment=zaincash-success'
            );
          }
        }

        return res.redirect(verificationRequired);
      }

      if (status === 'FAILED' || status === 'EXPIRED') {
        const finalized = finalizeZaincashTransaction(
          gatewayTransactionId,
          status,
          inquiry
        );

        if (!finalized?.found) {
          return res.redirect(verificationRequired);
        }

        if (finalized.status === 'paid') {
          return res.redirect(verificationRequired);
        }

        if (finalized.status === 'failed') {
          return res.redirect(
            '/student.html?payment=zaincash-failed'
          );
        }

        return res.redirect(pending);
      }

      return res.redirect(pending);

    } catch (error) {
      console.error(
        'ZAINCASH_FAILURE_CALLBACK_VERIFICATION_ERROR',
        error.code || error.message
      );

      return res.redirect(verificationFailed);
    }
  }
);


router.post(
  '/zaincash/webhook',
  (req, res) => {
    const token = String(req.body?.webhook_token || '');

    if (!token) {
      return res.status(400).json({ error: 'webhook_token_missing' });
    }

    let payload;
    try {
      payload = verifyZaincashJWT(token);
    } catch (error) {
      console.error(
        'ZAINCASH_WEBHOOK_AUTH_ERROR',
        error.code || error.message
      );
      return res.status(401).json({ error: 'invalid_webhook_signature' });
    }

    const eventId = String(payload.eventId || '').trim();
    const gatewayTransactionId =
      payload.data?.transactionId ||
      payload.transactionDetails?.transactionId ||
      payload.transactionId ||
      null;
    const status = zaincashStatusFromObject(payload);

    if (!eventId) {
      return res.status(400).json({ error: 'event_id_missing' });
    }

    if (!gatewayTransactionId) {
      return res.status(400).json({
        error: 'webhook_transaction_id_missing',
        retryable: false
      });
    }

    if (!status) {
      return res.status(400).json({
        error: 'webhook_status_missing',
        retryable: false
      });
    }

    try {
      const existingEvent = db.prepare(`
        SELECT id, processed
        FROM payment_webhook_events
        WHERE provider = 'zaincash' AND event_id = ?
      `).get(eventId);

      if (existingEvent && Number(existingEvent.processed) === 1) {
        return res.json({ ok: true, duplicate: true });
      }

      if (!existingEvent) {
        db.prepare(`
          INSERT INTO payment_webhook_events (
            provider, event_id, event_type, payload_json,
            processed, created_at
          )
          VALUES ('zaincash', ?, ?, ?, 0, datetime('now'))
        `).run(
          eventId,
          payload.eventType || null,
          JSON.stringify(payload)
        );
      }

      const finalized = finalizeZaincashTransaction(
        gatewayTransactionId,
        status,
        payload
      );

      if (!finalized || finalized.found !== true) {
        return res.status(202).json({
          ok: false,
          retryable: true,
          error: 'payment_transaction_not_found'
        });
      }

      db.prepare(`
        UPDATE payment_webhook_events
        SET processed = 1, processed_at = datetime('now')
        WHERE provider = 'zaincash' AND event_id = ?
      `).run(eventId);

      return res.json({
        ok: true,
        transactionId: finalized.transactionId || null,
        paymentStatus: finalized.status,
        subscriptionStatus: finalized.subscriptionStatus || null,
        approvalRequired: finalized.approvalRequired === true,
        fulfilled: finalized.fulfilled === true
      });
    } catch (error) {
      console.error(
        'ZAINCASH_WEBHOOK_PROCESSING_ERROR',
        error.code || error.message
      );

      if (error.code === 'ZAINCASH_AMOUNT_CURRENCY_MISMATCH') {
        return res.status(422).json({
          error: 'payment_amount_or_currency_mismatch',
          retryable: false
        });
      }

      return res.status(503).json({
        error: 'webhook_processing_failed',
        retryable: true
      });
    }
  }
);


function boolEnv(name) {
  return !!String(process.env[name] || '').trim();
}

function providerStatus() {
  return {
    zaincash: {
      configured:
        boolEnv('ZAINCASH_CLIENT_ID') &&
        boolEnv('ZAINCASH_CLIENT_SECRET') &&
        boolEnv('ZAINCASH_API_KEY'),

      environment:
        process.env.ZAINCASH_ENV === 'production'
          ? 'production'
          : 'test'
    },

    card: {
      configured:
        boolEnv('CARD_GATEWAY_PROVIDER') &&
        boolEnv('CARD_GATEWAY_MERCHANT_ID'),

      provider:
        process.env.CARD_GATEWAY_PROVIDER || null
    }
  };
}

/*
  IMPORTANT:

  WEB:
    ZainCash / Mastercard / Visa.

  IOS DIGITAL GOODS:
    Apple IAP by default.

  IOS EXTERNAL:
    Can be enabled only where Apple rules / storefront
    permit the external payment method.

  No card number or CVV is ever accepted here.
*/

router.get('/methods', (req, res) => {
  const channel =
    String(req.query.channel || 'web').toLowerCase();

  const purpose =
    String(req.query.purpose || 'course').toLowerCase();

  const storefront =
    String(req.query.storefront || '').toUpperCase();

  const providers = providerStatus();

  const isDigital =
    purpose === 'course' ||
    purpose === 'membership';

  if (channel === 'ios' && isDigital) {

    const methods = [
      {
        id: 'apple_iap',
        label_ar: 'الدفع عبر App Store',
        label_en: 'App Store',
        enabled: true,
        mode: 'storekit'
      }
    ];

    /*
      US storefront currently permits external purchase
      calls-to-action under Apple's current rules.
      We expose capability only; frontend/native code still
      decides how it is presented.
    */
    if (storefront === 'USA' || storefront === 'US') {
      methods.push(
        {
          id: 'zaincash',
          label_ar: 'زين كاش',
          label_en: 'ZainCash',
          enabled: true,
          mode: providers.zaincash.configured
            ? 'gateway'
            : 'manual'
        },
        {
          id: 'mastercard',
          label_ar: 'ماستركارد',
          label_en: 'Mastercard',
          enabled: providers.card.configured,
          mode: 'gateway'
        },
        {
          id: 'visa',
          label_ar: 'فيزا',
          label_en: 'Visa',
          enabled: providers.card.configured,
          mode: 'gateway'
        }
      );
    }

    return res.json({
      channel,
      purpose,
      storefront: storefront || null,
      methods
    });
  }

  /*
    Website, Android, or permitted non-digital services.
  */
  return res.json({
    channel,
    purpose,
    storefront: storefront || null,

    methods: [
      {
        id: 'zaincash',
        label_ar: 'زين كاش',
        label_en: 'ZainCash',
        enabled: true,
        mode: providers.zaincash.configured
          ? 'gateway'
          : 'manual'
      },

      {
        id: 'mastercard',
        label_ar: 'ماستركارد',
        label_en: 'Mastercard',
        enabled: true,
        mode: providers.card.configured
          ? 'gateway'
          : 'manual'
      },

      {
        id: 'visa',
        label_ar: 'فيزا',
        label_en: 'Visa',
        enabled: providers.card.configured,
        mode: 'gateway'
      },

      {
        id: 'paypal',
        label_ar: 'PayPal',
        label_en: 'PayPal',
        enabled: false,
        mode: 'gateway'
      },

      {
        id: 'apple_pay',
        label_ar: 'Apple Pay',
        label_en: 'Apple Pay',
        enabled: false,
        mode: 'gateway'
      },

      {
        id: 'google_pay',
        label_ar: 'Google Pay',
        label_en: 'Google Pay',
        enabled: false,
        mode: 'gateway'
      }
    ]
  });
});


router.get('/provider-status', (req, res) => {
  const status = providerStatus();

  res.json({
    zaincash: {
      configured: status.zaincash.configured,
      environment: status.zaincash.environment
    },

    card: {
      configured: status.card.configured,
      provider: status.card.provider
    },

    sensitive_data_storage: false,

    accepts_raw_card_number: false,
    accepts_cvv: false
  });
});


/*
  SECURITY HARDENING

  Phase 1 accepted amountCents from the client.
  We intentionally block production transaction creation
  until the server-side pricing resolver is attached.

  Client-controlled payment amounts must NEVER become
  chargeable transactions.
*/
router.post(
  '/transactions',
  requireAuth,
  (req, res) => {

    return res.status(409).json({
      error: 'server_pricing_required',
      message:
        'Payment amount must be resolved by Orbit server pricing.'
    });
  }
);


router.get(
  '/transactions/mine',
  requireAuth,
  (req, res) => {

    const transactions =
      db.prepare(`
        SELECT
          id,
          purpose_type,
          purpose_id,
          provider,
          payment_method,
          external_reference,
          amount_cents,
          currency,
          status,
          paid_at,
          created_at
        FROM payment_transactions
        WHERE user_id = ?
        ORDER BY id DESC
        LIMIT 100
      `).all(req.user.id);

    res.json({
      transactions
    });
  }
);


router.get(
  '/recurring/mine',
  requireAuth,
  (req, res) => {

    const subscriptions =
      db.prepare(`
        SELECT
          id,
          membership_plan_id,
          provider,
          status,
          auto_renew,
          current_period_start,
          current_period_end,
          next_charge_at,
          cancel_at_period_end,
          created_at
        FROM recurring_memberships
        WHERE user_id = ?
        ORDER BY id DESC
      `).all(req.user.id);

    res.json({
      subscriptions
    });
  }
);


// =====================================================

// =====================================================
// ORBIT_APP_ACCOUNT_TOKEN_V1
//
// One permanent UUID for each Orbit account.
// This token will be sent to Apple StoreKit.
// =====================================================

function ensureAppleAppAccountToken(userId) {

  const row =
    db.prepare(`
      SELECT apple_app_account_token
      FROM users
      WHERE id = ?
      LIMIT 1
    `).get(userId);

  const existing =
    String(
      row?.apple_app_account_token || ''
    ).trim();

  if (existing) {
    return existing;
  }

  const generated =
    crypto.randomUUID().toLowerCase();

  db.prepare(`
    UPDATE users
    SET apple_app_account_token = ?,
        updated_at = datetime('now')
    WHERE id = ?
      AND (
        apple_app_account_token IS NULL
        OR trim(apple_app_account_token) = ''
      )
  `).run(
    generated,
    userId
  );

  const saved =
    db.prepare(`
      SELECT apple_app_account_token
      FROM users
      WHERE id = ?
      LIMIT 1
    `).get(userId);

  const token =
    String(
      saved?.apple_app_account_token || ''
    ).trim();

  if (!token) {
    throw new Error(
      'APPLE_APP_ACCOUNT_TOKEN_CREATE_FAILED'
    );
  }

  return token;
}



// =====================================================
// ORBIT_APP_ACCOUNT_TOKEN_ENFORCEMENT_V82
//
// Every NEW Apple purchase must carry the permanent
// Orbit account UUID inside Apple's signed transaction.
// =====================================================

function normalizeAppleAppAccountToken(value) {
  return String(
    value || ''
  )
    .trim()
    .toLowerCase();
}


function verifyAppleAppAccountBindingV82(
  userId,
  transaction
) {

  const expected =
    normalizeAppleAppAccountToken(
      ensureAppleAppAccountToken(
        userId
      )
    );

  const actual =
    normalizeAppleAppAccountToken(
      transaction?.appAccountToken
    );

  if (!actual) {

    const error =
      new Error(
        'Apple transaction is missing the Orbit account token.'
      );

    error.code =
      'apple_app_account_token_missing';

    throw error;
  }


  if (actual !== expected) {

    const error =
      new Error(
        'Apple transaction belongs to a different Orbit account.'
      );

    error.code =
      'apple_app_account_token_mismatch';

    throw error;
  }


  return actual;
}


router.get(
  '/apple/app-account-token',
  requireAuth,
  (req, res) => {

    try {

      const appAccountToken =
        ensureAppleAppAccountToken(
          req.user.id
        );

      return res.json({
        ok: true,
        appAccountToken
      });

    } catch (error) {

      console.error(
        '[apple-iap] app account token error:',
        error
      );

      return res.status(500).json({
        error:
          'apple_app_account_token_failed'
      });
    }
  }
);


// ORBIT_APPLE_IAP_VERIFY_COURSE_V1
//
// iOS / App Store course purchases only.
// The signed StoreKit transaction is cryptographically
// verified against Apple certificates before activation.
// =====================================================

router.post(
  '/apple/verify-course-purchase',

  express.json({
    limit: '64kb'
  }),

  requireAuth,

  async (req, res) => {

    try {

      const signedTransactionInfo =
        String(
          req.body?.signedTransactionInfo ||
          ''
        ).trim();

      if (!signedTransactionInfo) {

        return res.status(400).json({
          error:
            'signed_transaction_required',
          message:
            'Apple signed transaction is required.'
        });
      }


      const {
        verifyAppleTransaction
      } =
        require(
          '../services/appleIapVerification'
        );


      const {
        transaction,
        environment
      } =
        await verifyAppleTransaction(
          signedTransactionInfo
        );


      const transactionId =
        String(
          transaction.transactionId ||
          ''
        );

      const originalTransactionId =
        transaction.originalTransactionId
          ? String(
              transaction.originalTransactionId
            )
          : null;

      const productId =
        String(
          transaction.productId ||
          ''
        );


      if (
        !transactionId ||
        !productId
      ) {

        return res.status(422).json({
          error:
            'invalid_apple_transaction',
          message:
            'Apple transaction is missing required fields.'
        });
      }


      if (transaction.revocationDate) {

        return res.status(409).json({
          error:
            'apple_purchase_revoked',
          message:
            'This App Store purchase has been revoked.'
        });
      }


      // ORBIT_DYNAMIC_APPLE_COURSE_PRODUCT_V46
      //
      // Primary source of truth:
      // courses.apple_product_id
      //
      // Legacy map is retained only for historical transactions.

      const legacyProductMap = {

        'com.orbitiraq.orbitscientific.course.bioinformatics':
          'bioinformatics-beginner',

        'com.orbitiraq.orbitscientific.course.bioinformatics.v2':
          'bioinformatics-beginner',

        'com.orbitiraq.orbitscientific.course.histologicalsectioning':
          'histopathology-theoretical',

        'com.orbitiraq.orbitscientific.course.medicalmarketing':
          'ai-digital-marketing-startups'
      };


      let course =
        db.prepare(`
          SELECT
            id,
            slug,
            title_ar,
            title_en,
            price_cents,
            status,
            apple_product_id
          FROM courses
          WHERE apple_product_id = ?
          LIMIT 1
        `).get(productId);


      // Historical transaction fallback.
      if (!course) {

        const legacyCourseSlug =
          legacyProductMap[productId];

        if (legacyCourseSlug) {

          course =
            db.prepare(`
              SELECT
                id,
                slug,
                title_ar,
                title_en,
                price_cents,
                status,
                apple_product_id
              FROM courses
              WHERE slug = ?
              LIMIT 1
            `).get(
              legacyCourseSlug
            );
        }
      }


      if (!course) {

        return res.status(422).json({
          error:
            'unknown_apple_product',
          productId
        });
      }


      if (
        !course ||
        course.status !== 'active'
      ) {

        return res.status(404).json({
          error:
            'course_not_available'
        });
      }


      const existingTransaction =
        db.prepare(`
          SELECT
            id,
            user_id,
            course_id,
            product_id,
            status
          FROM apple_iap_transactions
          WHERE transaction_id = ?
          LIMIT 1
        `).get(transactionId);


      if (existingTransaction) {

      // ORBIT_APPLE_ACCOUNT_OWNERSHIP_LOCK
      // Apple purchases remain bound to the original Orbit account.
      // Cross-account transfer is not allowed.

              if (
          Number(existingTransaction.user_id)
            !== Number(req.user.id) ||
          Number(existingTransaction.course_id)
            !== Number(course.id) ||
          String(existingTransaction.product_id)
            !== productId
        ) {

          return res.status(409).json({
            error:
              'apple_transaction_already_used'
          });
        }


        // ORBIT_APPLE_COURSE_RESTORE_REPAIR_V79

      // ORBIT_APPLE_NO_CROSS_ACCOUNT_SUBSCRIPTION_TRANSFER
      // Never move an Apple course entitlement between Orbit accounts.

              // A transaction already owned by this same Orbit user/course
        // is a legitimate restore. Re-activate the entitlement
        // without creating or transferring a new Apple transaction.
        db.prepare(`
          INSERT INTO subscriptions (
            user_id,
            course_id,
            status,
            price_paid_cents,
            discount_percent_applied,
            purchase_source,
            apple_transaction_id,
            apple_product_id,
            reviewed_at,
            updated_at
          )
          VALUES (
            ?,
            ?,
            'active',
            ?,
            0,
            'apple_iap',
            ?,
            ?,
            datetime('now'),
            datetime('now')
          )

          ON CONFLICT(user_id, course_id)
          DO UPDATE SET

            status =
              'active',

            price_paid_cents =
              excluded.price_paid_cents,

            purchase_source =
              'apple_iap',

            apple_transaction_id =
              excluded.apple_transaction_id,

            apple_product_id =
              excluded.apple_product_id,

            rejection_reason =
              NULL,

            reviewed_at =
              datetime('now'),

            updated_at =
              datetime('now')
        `).run(
          req.user.id,
          course.id,
          course.price_cents,
          transactionId,
          productId
        );


        const subscription =
          db.prepare(`
            SELECT
              id,
              status
            FROM subscriptions
            WHERE user_id = ?
              AND course_id = ?
            LIMIT 1
          `).get(
            req.user.id,
            course.id
          );


        creditReferralCommissionIfEligible({
        buyerUserId: req.user.id,
        amountPaidCents: course.price_cents,
        sourceType: 'apple_course_purchase',
        sourceId: transactionId
      });


      return res.json({
          ok: true,
          idempotent: true,
          transactionId,
          productId,
          course: {
            id: course.id,
            slug: course.slug
          },
          access:
            subscription?.status === 'active'
        });
      }


      // ORBIT_APP_ACCOUNT_TOKEN_NEW_COURSE_ONLY_V82
      verifyAppleAppAccountBindingV82(
        req.user.id,
        transaction
      );


      let purchasedAt = null;

      if (transaction.purchaseDate) {

        const value =
          Number(
            transaction.purchaseDate
          );

        if (Number.isFinite(value)) {
          purchasedAt =
            new Date(value)
              .toISOString();
        }
      }


      const activate =
        db.transaction(() => {

          db.prepare(`
            INSERT INTO apple_iap_transactions (
              transaction_id,
              original_transaction_id,
              user_id,
              course_id,
              product_id,
              environment,
              purchased_at,
              raw_jws,
              status
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'verified')
          `).run(
            transactionId,
            originalTransactionId,
            req.user.id,
            course.id,
            productId,
            environment,
            purchasedAt,
            signedTransactionInfo
          );


          db.prepare(`
            INSERT INTO subscriptions (
              user_id,
              course_id,
              status,
              price_paid_cents,
              discount_percent_applied,
              purchase_source,
              apple_transaction_id,
              apple_product_id,
              reviewed_at,
              updated_at
            )
            VALUES (
              ?,
              ?,
              'active',
              ?,
              0,
              'apple_iap',
              ?,
              ?,
              datetime('now'),
              datetime('now')
            )

            ON CONFLICT(user_id, course_id)
            DO UPDATE SET

              status =
                'active',

              price_paid_cents =
                excluded.price_paid_cents,

              purchase_source =
                'apple_iap',

              apple_transaction_id =
                excluded.apple_transaction_id,

              apple_product_id =
                excluded.apple_product_id,

              rejection_reason =
                NULL,

              reviewed_at =
                datetime('now'),

              updated_at =
                datetime('now')
          `).run(
            req.user.id,
            course.id,
            course.price_cents,
            transactionId,
            productId
          );
        });


      activate();


      creditReferralCommissionIfEligible({
        buyerUserId: req.user.id,
        amountPaidCents: course.price_cents,
        sourceType: 'apple_course_purchase',
        sourceId: transactionId
      });


      return res.json({
        ok: true,
        verified: true,
        transactionId,
        productId,
        environment,
        course: {
          id: course.id,
          slug: course.slug
        },
        access: true
      });


    } catch (error) {

      console.error(
        '[apple-iap] verification failed:',
        error?.code ||
        error?.message ||
        error
      );

      return res.status(422).json({
        error:
          error?.code ||
          'apple_iap_verification_failed',

        message:
          'Unable to verify the App Store purchase.'
      });
    }
  }
);



// =====================================================

// ORBIT_APPLE_DIAMOND_REFERRAL_V2
function ensureAppleMembershipReferralIfEligible(
  userId,
  tier
) {
  if (
    String(tier?.trip_tier || '').toLowerCase() === 'diamond' &&
    Number(tier?.referral_enabled || 0) === 1
  ) {
    return ensureMembershipReferralCode(userId);
  }

  return null;
}


// ORBIT_APPLE_IAP_VERIFY_MEMBERSHIP_V1
//
// iOS / App Store membership subscriptions only.
// Website/manual membership payment remains unchanged.
// =====================================================

router.post(
  '/apple/verify-membership-purchase',

  express.json({
    limit: '64kb'
  }),

  requireAuth,

  async (req, res) => {

    try {

      const signedTransactionInfo =
        String(
          req.body?.signedTransactionInfo ||
          ''
        ).trim();

      if (!signedTransactionInfo) {

        return res.status(400).json({
          error:
            'signed_transaction_required',
          message:
            'Apple signed transaction is required.'
        });
      }


      const {
        verifyAppleTransaction
      } =
        require(
          '../services/appleIapVerification'
        );


      const {
        transaction,
        environment
      } =
        await verifyAppleTransaction(
          signedTransactionInfo
        );


      const transactionId =
        String(
          transaction.transactionId ||
          ''
        );

      const originalTransactionId =
        transaction.originalTransactionId
          ? String(
              transaction.originalTransactionId
            )
          : null;

      const productId =
        String(
          transaction.productId ||
          ''
        );


      if (
        !transactionId ||
        !productId
      ) {

        return res.status(422).json({
          error:
            'invalid_apple_transaction'
        });
      }


      if (transaction.revocationDate) {

        return res.status(409).json({
          error:
            'apple_purchase_revoked'
        });
      }


      const productMap = {

        'com.orbitiraq.orbitscientific.membership.bronze.monthly': {
          tierCode: 'bronze',
          billingCycle: 'monthly'
        },

        'com.orbitiraq.orbitscientific.membership.bronze.annual': {
          tierCode: 'bronze',
          billingCycle: 'annual'
        },

        'com.orbitiraq.orbitscientific.membership.gold.monthly': {
          tierCode: 'gold',
          billingCycle: 'monthly'
        },

        'com.orbitiraq.orbitscientific.membership.gold.annual': {
          tierCode: 'gold',
          billingCycle: 'annual'
        },

        'com.orbitiraq.orbitscientific.membership.diamond.monthly': {
          tierCode: 'diamond',
          billingCycle: 'monthly'
        },

        'com.orbitiraq.orbitscientific.membership.diamond.annual': {
          tierCode: 'diamond',
          billingCycle: 'annual'
        }
      };


      const mapped =
        productMap[productId];

      if (!mapped) {

        return res.status(422).json({
          error:
            'unknown_apple_membership_product',
          productId
        });
      }


      const tier =
        db.prepare(`
          SELECT *
          FROM membership_tiers
          WHERE code = ?
          LIMIT 1
        `).get(
          mapped.tierCode
        );

      if (!tier) {

        return res.status(404).json({
          error:
            'membership_tier_not_found'
        });
      }


      const membershipAmountPaidCents =
        mapped.billingCycle === 'annual'
          ? Number(
              tier.annual_price_cents ||
              (
                Number(
                  tier.monthly_price_cents
                ) * 12
              )
            )
          : Number(
              tier.monthly_price_cents
            );


      if (
        !Number.isFinite(
          membershipAmountPaidCents
        ) ||
        membershipAmountPaidCents <= 0
      ) {
        throw new Error(
          'INVALID_MEMBERSHIP_PRICE'
        );
      }


      const existing =
        db.prepare(`
          SELECT *
          FROM apple_membership_transactions
          WHERE transaction_id = ?
          LIMIT 1
        `).get(
          transactionId
        );


      if (existing) {

        if (
          Number(existing.user_id)
            !== Number(req.user.id) ||
          String(existing.product_id)
            !== productId
        ) {

          return res.status(409).json({
            error:
              'apple_transaction_already_used'
          });
        }


        const membership =
          db.prepare(`
            SELECT *
            FROM user_memberships
            WHERE user_id = ?
              AND apple_transaction_id = ?
            ORDER BY id DESC
            LIMIT 1
          `).get(
            req.user.id,
            transactionId
          );

        // ORBIT_APPLE_EXISTING_MEMBERSHIP_EXPIRY_V82
        //
        // A previously recorded Apple transaction may be restored
        // only while Apple's SIGNED subscription transaction
        // is still active.
        const existingExpiresDate =
          transaction.expiresDate
            ? new Date(
                Number(
                  transaction.expiresDate
                )
              ).toISOString()
            : null;


        if (
          !existingExpiresDate ||
          new Date(
            existingExpiresDate
          ).getTime() <= Date.now()
        ) {

          db.prepare(`
            UPDATE user_memberships
            SET status = 'expired'
            WHERE user_id = ?
              AND apple_transaction_id = ?
          `).run(
            req.user.id,
            transactionId
          );

          return res.status(409).json({
            error:
              'apple_subscription_expired',
            access:
              false
          });
        }


        if (!membership) {

          return res.status(409).json({
            error:
              'apple_membership_record_missing',
            access:
              false
          });
        }


        // Apple's verified signed transaction is authoritative.
        // Repair a stale local membership row during a valid restore.
        db.prepare(`
          UPDATE user_memberships
          SET status = 'active',
              expires_at = ?
          WHERE id = ?
            AND user_id = ?
        `).run(
          existingExpiresDate,
          membership.id,
          req.user.id
        );


        const restoredMembership =
          db.prepare(`
            SELECT *
            FROM user_memberships
            WHERE id = ?
              AND user_id = ?
            LIMIT 1
          `).get(
            membership.id,
            req.user.id
          );


        creditReferralCommissionIfEligible({
        buyerUserId: req.user.id,
        amountPaidCents:
          membershipAmountPaidCents,
        sourceType:
          'apple_membership_purchase',
        sourceId: transactionId
      });

      ensureAppleMembershipReferralIfEligible(
        req.user.id,
        tier
      );


      return res.json({
          ok: true,
          duplicate: true,
          verified: true,
          access: true,
          environment,
          membership:
            restoredMembership
        });
      }


      // ORBIT_APP_ACCOUNT_TOKEN_NEW_MEMBERSHIP_ONLY_V82
      verifyAppleAppAccountBindingV82(
        req.user.id,
        transaction
      );


      const purchaseDate =
        transaction.purchaseDate
          ? new Date(
              Number(
                transaction.purchaseDate
              )
            ).toISOString()
          : new Date().toISOString();


      const expiresDate =
        transaction.expiresDate
          ? new Date(
              Number(
                transaction.expiresDate
              )
            ).toISOString()
          : null;


      if (
        expiresDate &&
        new Date(expiresDate).getTime()
          <= Date.now()
      ) {

        return res.status(409).json({
          error:
            'apple_subscription_expired'
        });
      }


      const run =
        db.transaction(() => {

          db.prepare(`
            UPDATE user_memberships
            SET status = 'expired'
            WHERE user_id = ?
              AND status = 'active'
          `).run(
            req.user.id
          );


          const membershipResult =
            db.prepare(`
              INSERT INTO user_memberships (
                user_id,
                tier_id,
                status,
                billing_cycle,
                payment_method,
                started_at,
                expires_at,
                reviewed_at,
                purchase_source,
                apple_transaction_id,
                apple_original_transaction_id,
                apple_product_id
              )
              VALUES (
                ?,
                ?,
                'active',
                ?,
                'apple_iap',
                ?,
                ?,
                datetime('now'),
                'apple_iap',
                ?,
                ?,
                ?
              )
            `).run(
              req.user.id,
              tier.id,
              mapped.billingCycle,
              purchaseDate,
              expiresDate,
              transactionId,
              originalTransactionId,
              productId
            );


          db.prepare(`
            INSERT INTO apple_membership_transactions (
              transaction_id,
              original_transaction_id,
              user_id,
              tier_id,
              tier_code,
              billing_cycle,
              product_id,
              environment,
              purchased_at,
              expires_at,
              raw_jws,
              status
            )
            VALUES (
              ?,
              ?,
              ?,
              ?,
              ?,
              ?,
              ?,
              ?,
              ?,
              ?,
              ?,
              'verified'
            )
          `).run(
            transactionId,
            originalTransactionId,
            req.user.id,
            tier.id,
            mapped.tierCode,
            mapped.billingCycle,
            productId,
            String(environment || ''),
            purchaseDate,
            expiresDate,
            signedTransactionInfo
          );


          return membershipResult.lastInsertRowid;
        });


      const membershipId =
        run();


      const membership =
        db.prepare(`
          SELECT
            um.*,
            mt.code AS tier_code,
            mt.name_ar,
            mt.name_en
          FROM user_memberships um
          JOIN membership_tiers mt
            ON mt.id = um.tier_id
          WHERE um.id = ?
          LIMIT 1
        `).get(
          membershipId
        );


      creditReferralCommissionIfEligible({
        buyerUserId: req.user.id,
        amountPaidCents:
          membershipAmountPaidCents,
        sourceType:
          'apple_membership_purchase',
        sourceId: transactionId
      });

      ensureAppleMembershipReferralIfEligible(
        req.user.id,
        tier
      );


      return res.json({
        ok: true,
        verified: true,
        duplicate: false,
        access: true,
        environment,
        productId,
        transactionId,
        membership
      });


    } catch (error) {

      console.error(
        'APPLE_MEMBERSHIP_VERIFY_ERROR',
        error
      );

      return res.status(422).json({
        error:
          error?.code ||
          'apple_membership_verification_failed',
        message:
          error?.message ||
          'Apple membership verification failed.'
      });
    }
  }
);


module.exports = router;
