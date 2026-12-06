const express = require('express');
const db = require('../db/connection');
const { requireAuth } = require('../middleware/auth');
const walletEngine = require('../utils/wallet');
const referralUpgradeEngine = require('../utils/referralUpgrade');
const { ensureMembershipReferralCode } = require('../utils/membershipService');
const { getActiveMembership } = require('../utils/pricing');

const router = express.Router();

// ---- My wallet: current / pending / available + transaction history ----
router.get('/mine', requireAuth, (req, res) => {
  const summary =
    walletEngine.getWalletSummary(req.user.id);

  const transactions = db.prepare(`
    SELECT *
    FROM wallet_transactions
    WHERE user_id = ?
    ORDER BY created_at DESC
    LIMIT 100
  `).all(req.user.id);

  /* ORBIT_WALLET_PUBLIC_DESCRIPTION_V2 */
  const publicTransactions =
    transactions.map((row) => {

      const raw =
        String(row.description || '').trim();

      let description = raw;

      if (
        /^REFERRAL:apple_membership_purchase:/i.test(raw)
      ) {
        description =
          'عمولة إحالة من اشتراك عضوية عبر Apple';

      } else if (
        /^REFERRAL:/i.test(raw)
      ) {
        description =
          'عمولة إحالة';
      }

      return {
        ...row,
        description
      };
    });

  res.json({
    ...summary,
    transactions: publicTransactions
  });
});


// ---- Diamond automatic referral program ----
router.get('/referral-program', requireAuth, (req, res) => {
  try {
    const status =
      referralUpgradeEngine.getStatus(req.user.id);

    /* ORBIT_REFERRAL_PROGRAM_DIAMOND_SOURCE_V3 */
    const activeMembership =
      getActiveMembership(req.user.id);

    const membershipDiamond =
      !!(
        activeMembership &&
        String(
          activeMembership.trip_tier || ''
        ).toLowerCase() === 'diamond' &&
        Number(
          activeMembership.referral_enabled || 0
        ) === 1
      );

    const diamondActive =
      Boolean(
        status.diamondActive ||
        membershipDiamond
      );

    let referralCode = null;

    if (diamondActive) {
      referralCode =
        ensureMembershipReferralCode(
          req.user.id
        );
    }

    res.json({
      program: {
        diamondActive,
        commissionPercent:
          status.commissionPercent,
        totalUpgradeSteps:
          status.totalUpgradeSteps,
        maximumPercent:
          status.maximumPercent,
        upgradePriceIQD:
          status.upgradePriceIQD,
        canUpgrade:
          status.canUpgrade,
        referralCode
      },
      wallet: status.wallet
    });

  } catch (e) {
    console.error(
      'REFERRAL_PROGRAM_STATUS_ERROR',
      e
    );

    res.status(500).json({
      error: 'server_error'
    });
  }
});


router.post(
  '/referral-program/upgrade/wallet',
  requireAuth,
  (req, res) => {
    try {
      const upgrade =
        referralUpgradeEngine
          .upgradeWithWallet(req.user.id);

      const status =
        referralUpgradeEngine
          .getStatus(req.user.id);

      res.status(201).json({
        ok: true,
        upgrade,
        program: {
          diamondActive:
            status.diamondActive,
          commissionPercent:
            status.commissionPercent,
          totalUpgradeSteps:
            status.totalUpgradeSteps,
          maximumPercent:
            status.maximumPercent,
          upgradePriceIQD:
            status.upgradePriceIQD,
          canUpgrade:
            status.canUpgrade
        },
        wallet: status.wallet
      });

    } catch (e) {
      const code =
        e && e.code
          ? String(e.code)
          : '';

      if (code === 'DIAMOND_REQUIRED') {
        return res.status(403).json({
          error: 'diamond_required',
          message:
            'الترقية متاحة فقط لمشتركي الباقة الماسية الفعالة'
        });
      }

      if (
        code ===
        'INSUFFICIENT_WALLET_FUNDS'
      ) {
        return res.status(409).json({
          error: 'insufficient_wallet_funds',
          message:
            'رصيد المحفظة المتاح غير كافٍ لإتمام الترقية'
        });
      }

      if (
        code ===
        'MAX_COMMISSION_REACHED'
      ) {
        return res.status(409).json({
          error: 'maximum_commission_reached',
          message:
            'وصلت نسبة عمولة الإحالة إلى الحد الأعلى 10%'
        });
      }

      if (
        code ===
        'EXTERNAL_UPGRADE_PENDING'
      ) {
        return res.status(409).json({
          error: 'external_upgrade_pending',
          message:
            'توجد عملية دفع معلقة لترقية عمولة الإحالة. أكمل أو انتظر انتهاء عملية الدفع الحالية قبل استخدام المحفظة.'
        });
      }

      if (
        code ===
        'REFERRAL_PROFILE_CONFLICT'
      ) {
        return res.status(409).json({
          error: 'referral_profile_conflict',
          message:
            'تعذر تنفيذ الترقية بسبب تغير حالة العمولة، حاول مرة أخرى'
        });
      }

      if (
        code === 'INVALID_USER' ||
        code === 'INVALID_REFERRAL_PROFILE'
      ) {
        return res.status(400).json({
          error: 'invalid_referral_state'
        });
      }

      console.error(
        'REFERRAL_WALLET_UPGRADE_ERROR',
        e
      );

      res.status(500).json({
        error: 'server_error'
      });
    }
  }
);

// ---- My withdrawal requests ----
router.get('/withdrawals/mine', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT * FROM withdrawal_requests WHERE user_id = ? ORDER BY requested_at DESC').all(req.user.id);
  res.json({ withdrawals: rows });
});

router.post('/withdrawals', requireAuth, (req, res) => {
  const { amountCents, payoutMethod, payoutDetails } = req.body || {};
  if (!['bank_transfer', 'zaincash', 'mastercard'].includes(payoutMethod) || !payoutDetails) {
    return res.status(400).json({ error: 'invalid_input', message: 'حدد طريقة استلام صحيحة وبيانات الحساب' });
  }
  try {
    const w = walletEngine.requestWithdrawal(req.user.id, Number(amountCents), payoutMethod, payoutDetails);
    res.status(201).json({ withdrawal: w });
  } catch (e) {
    if (e.code === 'INSUFFICIENT') return res.status(400).json({ error: 'insufficient_funds', message: 'المبلغ المطلوب أكبر من رصيدك المتاح للسحب' });
    if (e.code === 'INVALID') return res.status(400).json({ error: 'invalid_amount' });
    console.error(e);
    res.status(500).json({ error: 'server_error' });
  }
});

// ---- Referral stats (kept for backward-compat with existing UI) ----
router.get('/referrals', requireAuth, (req, res) => {

  const referrals = db.prepare(`
    SELECT
      r.*,
      u.first_name,
      u.last_name,
      u.email
    FROM referrals r
    JOIN users u
      ON u.id = r.referred_id
    WHERE r.referrer_id = ?
    ORDER BY r.created_at DESC
  `).all(req.user.id);

  /* ORBIT_WALLET_DIAMOND_SOURCE_V3 */
  const activeMembership =
    getActiveMembership(req.user.id);

  const diamondActive =
    !!(
      activeMembership &&
      String(
        activeMembership.trip_tier || ''
      ).toLowerCase() === 'diamond' &&
      Number(
        activeMembership.referral_enabled || 0
      ) === 1
    );

  const referralCode =
    diamondActive
      ? ensureMembershipReferralCode(
          req.user.id
        )
      : null;

  res.json({
    referralCode,
    referrals
  });
});


// ---- My notifications ----
router.get('/notifications/mine', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50').all(req.user.id);
  res.json({ notifications: rows });
});
router.post('/notifications/:id/read', requireAuth, (req, res) => {
  db.prepare(`UPDATE notifications SET read_at = datetime('now') WHERE id = ? AND user_id = ?`).run(req.params.id, req.user.id);
  res.json({ ok: true });
});

module.exports = router;
