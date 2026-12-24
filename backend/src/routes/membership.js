const express = require('express');
const db = require('../db/connection');
const { requireAuth, attachUser } = require('../middleware/auth');
const { uploadProof, proofSignatureGuard } = require('../middleware/upload');
const { clamavUploadGuard } = require('../middleware/clamavUploadGuard');
// ORBIT_CLAMAV_ROUTE_GUARD_V1
const { getActiveMembership } = require('../utils/pricing');
const { logAction } = require('../utils/audit');

const { isActivePaymentMethod, normalizePaymentMethodCode } = require('../utils/paymentMethods');

const router = express.Router();

// ---- List available tiers (public) ----
router.get('/tiers', (req, res) => {
  const tiers = db.prepare('SELECT * FROM membership_tiers ORDER BY sort_order ASC').all();
  res.json({ tiers });
});

// ---- My current membership ----
router.get('/mine', requireAuth, (req, res) => {
  const active = getActiveMembership(req.user.id);
  const history = db.prepare(`
    SELECT um.*, mt.code AS tier_code, mt.name_ar, mt.name_en
    FROM user_memberships um JOIN membership_tiers mt ON mt.id = um.tier_id
    WHERE um.user_id = ? ORDER BY um.created_at DESC
  `).all(req.user.id);
  res.json({ active, history });
});

// ---- fix100: the plan as the student panel shows it (benefits, usage, renewal, next-tier offer) ----
router.get('/insights', requireAuth, (req, res) => {
  try { res.set('Cache-Control', 'no-store'); res.json(require('../utils/membershipInsights').insights(req.user.id)); }
  catch (e) { console.error('[membership insights]', e.message); res.status(500).json({ error: 'insights_failed' }); }
});

// ---- fix114: the plan cards on the site: the member's own plan, and the difference to pay for each higher one ----
router.get('/plan-state', requireAuth, (req, res) => {
  try { res.set('Cache-Control', 'no-store'); res.json(require('../utils/membershipInsights').planState(req.user.id)); }
  catch (e) { console.error('[membership plan-state]', e.message); res.status(500).json({ error: 'plan_state_failed' }); }
});

// ---- Request a membership tier (manual payment, becomes 'pending') ----
router.post('/subscribe', requireAuth, require('../utils/manualPayments').manualPaymentsGuard, uploadProof.single('proof'), proofSignatureGuard, clamavUploadGuard, (req, res) => {
  const { tierCode, billingCycle } = req.body || {};
  const paymentMethod =
    normalizePaymentMethodCode(req.body?.paymentMethod);
  const tier = db.prepare('SELECT * FROM membership_tiers WHERE code = ?').get(tierCode);
  if (!tier) return res.status(400).json({ error: 'invalid_tier', message: 'الباقة غير موجودة' });
  if (!isActivePaymentMethod(paymentMethod)) {
    return res.status(400).json({ error: 'invalid_payment_method', message: 'طريقة الدفع غير صالحة' });
  }
  const cycle = billingCycle === 'annual' ? 'annual' : 'monthly';
  if (!req.file) return res.status(400).json({ error: 'missing_proof', message: 'يجب رفع صورة إثبات التحويل' });

  const proofUrl = `/uploads/proofs/${req.file.filename}`;
  const info = db.prepare(`
    INSERT INTO user_memberships (user_id, tier_id, status, payment_method, billing_cycle, proof_image_url)
    VALUES (?, ?, 'pending', ?, ?, ?)
  `).run(req.user.id, tier.id, paymentMethod, cycle, proofUrl);

  const price = cycle === 'annual' && tier.annual_price_cents ? tier.annual_price_cents : tier.monthly_price_cents;
  const iqd = require('../utils/iqdAmount').expectedIqd(price, 'USD');
  db.prepare('UPDATE user_memberships SET expected_iqd = ?, iqd_rate = ? WHERE id = ?').run(iqd.expected_iqd, iqd.iqd_rate, info.lastInsertRowid);
  logAction({ actorId: req.user.id, action: 'membership_requested', targetType: 'user_membership', targetId: info.lastInsertRowid, meta: { tierCode, cycle, ...iqd } });
  res.status(201).json({ membershipId: info.lastInsertRowid, status: 'pending', expectedIqd: iqd.expected_iqd });
});

module.exports = router;
