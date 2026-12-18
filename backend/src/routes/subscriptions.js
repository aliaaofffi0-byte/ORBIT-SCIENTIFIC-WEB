const express = require('express');
const db = require('../db/connection');
const { requireAuth } = require('../middleware/auth');
const { uploadProof, proofSignatureGuard } = require('../middleware/upload');
const { clamavUploadGuard } = require('../middleware/clamavUploadGuard');
// ORBIT_CLAMAV_ROUTE_GUARD_V1
const { calculateCoursePrice } = require('../utils/pricing');
const { logAction } = require('../utils/audit');

const { isActivePaymentMethod, normalizePaymentMethodCode } = require('../utils/paymentMethods');

const router = express.Router();

// ---- Request to subscribe to a course (manual payment: upload proof, becomes 'pending') ----
router.post('/', requireAuth, require('../utils/manualPayments').manualPaymentsGuard, uploadProof.single('proof'), proofSignatureGuard, clamavUploadGuard, (req, res) => {
  const { courseId } = req.body || {};
  const paymentMethod =
    normalizePaymentMethodCode(req.body?.paymentMethod);
  if (!courseId || !isActivePaymentMethod(paymentMethod)) {
    return res.status(400).json({ error: 'invalid_input', message: 'الكورس أو طريقة الدفع غير صالحة' });
  }
  const course = db.prepare(`SELECT * FROM courses WHERE id = ? AND status = 'active'`).get(courseId);
  if (!course) return res.status(404).json({ error: 'not_found', message: 'الكورس غير موجود' });

  const existing = db.prepare('SELECT * FROM subscriptions WHERE user_id = ? AND course_id = ?').get(req.user.id, courseId);
  if (existing && existing.status === 'active') {
    return res.status(409).json({ error: 'already_active', message: 'أنت مشترك بالفعل بهذا الكورس' });
  }
  if (!req.file) return res.status(400).json({ error: 'missing_proof', message: 'يجب رفع صورة إثبات التحويل' });

  const pricing = calculateCoursePrice(req.user.id, course);
  const proofUrl = `/uploads/proofs/${req.file.filename}`;

  let subId;
  if (existing) {
    db.prepare(`
      UPDATE subscriptions SET status = 'pending', payment_method = ?, proof_image_url = ?, price_paid_cents = ?,
        discount_percent_applied = ?, reviewed_by = NULL, reviewed_at = NULL, rejection_reason = NULL, updated_at = datetime('now')
      WHERE id = ?
    `).run(paymentMethod, proofUrl, pricing.finalPriceCents, pricing.discountPercent, existing.id);
    subId = existing.id;
  } else {
    const info = db.prepare(`
      INSERT INTO subscriptions (user_id, course_id, status, payment_method, proof_image_url, price_paid_cents, discount_percent_applied)
      VALUES (?, ?, 'pending', ?, ?, ?, ?)
    `).run(req.user.id, courseId, paymentMethod, proofUrl, pricing.finalPriceCents, pricing.discountPercent);
    subId = info.lastInsertRowid;
  }

  const iqd = require('../utils/iqdAmount').expectedIqd(pricing.finalPriceCents, course.currency);
  db.prepare('UPDATE subscriptions SET expected_iqd = ?, iqd_rate = ? WHERE id = ?').run(iqd.expected_iqd, iqd.iqd_rate, subId);
  logAction({ actorId: req.user.id, action: 'subscription_requested', targetType: 'subscription', targetId: subId, meta: { courseId, paymentMethod, ...iqd } });
  res.status(201).json({ subscriptionId: subId, status: 'pending', pricing, expectedIqd: iqd.expected_iqd });
});

// ---- My subscriptions ----
router.get('/mine', requireAuth, (req, res) => {
  const rows = db.prepare(`
    SELECT s.*, c.title_ar, c.title_en, c.slug, c.cover_image_url
    FROM subscriptions s JOIN courses c ON c.id = s.course_id
    WHERE s.user_id = ? ORDER BY s.created_at DESC
  `).all(req.user.id);
  res.json({ subscriptions: rows });
});

module.exports = router;
