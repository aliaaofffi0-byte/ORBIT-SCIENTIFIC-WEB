const express = require('express');

const db = require('../db/connection');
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

// ORBIT_PAYMENTS_P2P_ONLY_V4 (Dec 2026): Orbit takes payment only by P2P (Binance-style)
// and manual transfer proof. The ZainCash API, card gateway, recurring charging and
// Apple in-app purchase code was removed; this guard answers 409 for those old paths.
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




/*
  No raw card details accepted.

  This endpoint will eventually return
  a hosted checkout URL from Areeba /
  Al-Qaseh / selected gateway.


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


/*
  ADMIN/INTERNAL TEST ROUTE

  Does NOT charge because the real gateway
  and membership pricing are not connected.
*/


// ORBIT_ZAINCASH_V2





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


// ORBIT_APPLE_IAP_VERIFY_COURSE_V1
//
// iOS / App Store course purchases only.
// The signed StoreKit transaction is cryptographically
// verified against Apple certificates before activation.
// =====================================================


module.exports = router;
