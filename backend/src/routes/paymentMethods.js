const express = require('express');
const db = require('../db/connection');
const { requireAdmin } = require('../middleware/auth');
const { normalizePaymentMethodCode } = require('../utils/paymentMethods');
const { logAction } = require('../utils/audit');
// review P3: every change to the bank/transfer details students pay to is recorded in the audit log.
function orbitAuditPaymentMethod(action) {
  return (req, res, next) => {
    res.on('finish', () => {
      if (res.statusCode >= 400) return;
      try { logAction({ actorId: req.user && req.user.id, action, targetType: 'payment_method', targetId: Number(req.params.id) || null, meta: { body: req.body ? Object.keys(req.body) : [], ip: req.ip } }); } catch (e) {}
    });
    next();
  };
}

const router = express.Router();

function clean(v, max=1000) {
  return String(v ?? '').trim().slice(0, max);
}

function usageCount(code) {
  let total = 0;

  const checks = [
    ['subscriptions', 'payment_method'],
    ['user_memberships', 'payment_method'],
    ['research_orders', 'payment_method'],
    ['research_expert_applications', 'activation_payment_method'],
  ];

  for (const [table, column] of checks) {
    try {
      total += Number(
        db.prepare(
          `SELECT COUNT(*) c FROM ${table} WHERE ${column}=?`
        ).get(code)?.c || 0
      );
    } catch (_) {}
  }

  return total;
}

// Public list — only currently available methods.
router.get('/', (_req, res) => {
  const methods = db.prepare(`
    SELECT
      id,code,name_ar,name_en,
      instructions_ar,instructions_en,
      account_name,account_number,
      currency,sort_order
    FROM payment_methods
    WHERE active=1 AND archived=0
    ORDER BY sort_order,id
  `).all();
  // fix73: P2P only — the public list offers just the Orbit balance unless manual payments are reopened
  if (!require('../utils/manualPayments').manualPaymentsOpen()) {
    return res.json({ manual: false, methods: [{ id: 0, code: 'orbit_balance', name_ar: 'رصيد أوربت (P2P)', name_en: 'Orbit balance (P2P)', instructions_ar: 'اشحن رصيدك من وكلاء أوربت بصفحة P2P، وبعدها ادفع منه ويتفعّل فوراً.', instructions_en: 'Top up from Orbit agents on the P2P page, then pay from your balance.', account_name: null, account_number: null, currency: 'USD', sort_order: 0 }] });
  }
  res.json({ manual: true, methods });
});

router.get('/admin', requireAdmin, (_req, res) => {
  const rows = db.prepare(`
    SELECT *
    FROM payment_methods
    ORDER BY archived,sort_order,id
  `).all();

  res.json({
    methods: rows.map(row => ({
      ...row,
      usage_count: usageCount(row.code)
    }))
  });
});

router.post('/admin', requireAdmin, orbitAuditPaymentMethod('payment_method_created'), (req,res) => {
  const code = normalizePaymentMethodCode(req.body?.code);
  const nameAr = clean(req.body?.name_ar,150);
  const nameEn = clean(req.body?.name_en,150);

  if (!code || !/^[a-z0-9][a-z0-9_-]{1,49}$/.test(code)) {
    return res.status(400).json({
      error:'invalid_code',
      message:'رمز وسيلة الدفع يجب أن يكون إنكليزي بدون مسافات'
    });
  }

  if (!nameAr) {
    return res.status(400).json({
      error:'missing_name',
      message:'اسم وسيلة الدفع مطلوب'
    });
  }

  if (db.prepare('SELECT id FROM payment_methods WHERE code=?').get(code)) {
    return res.status(409).json({
      error:'code_exists',
      message:'رمز وسيلة الدفع مستخدم بالفعل'
    });
  }

  const info = db.prepare(`
    INSERT INTO payment_methods(
      code,name_ar,name_en,
      instructions_ar,instructions_en,
      account_name,account_number,
      currency,sort_order,active,archived
    )
    VALUES(?,?,?,?,?,?,?,?,?,?,0)
  `).run(
    code,
    nameAr,
    nameEn || null,
    clean(req.body?.instructions_ar,3000) || null,
    clean(req.body?.instructions_en,3000) || null,
    clean(req.body?.account_name,300) || null,
    clean(req.body?.account_number,300) || null,
    clean(req.body?.currency || 'IQD',20).toUpperCase(),
    Number(req.body?.sort_order || 0),
    req.body?.active === false || Number(req.body?.active) === 0 ? 0 : 1
  );

  res.status(201).json({
    ok:true,
    id:Number(info.lastInsertRowid)
  });
});

router.patch('/admin/:id', requireAdmin, orbitAuditPaymentMethod('payment_method_changed'), (req,res) => {
  const current = db.prepare(
    'SELECT * FROM payment_methods WHERE id=?'
  ).get(Number(req.params.id));

  if (!current) {
    return res.status(404).json({error:'not_found'});
  }

  // Technical code stays immutable so old payment records remain valid.
  const fields = {
    name_ar: clean(req.body?.name_ar ?? current.name_ar,150),
    name_en: clean(req.body?.name_en ?? current.name_en,150) || null,
    instructions_ar:
      clean(req.body?.instructions_ar ?? current.instructions_ar,3000) || null,
    instructions_en:
      clean(req.body?.instructions_en ?? current.instructions_en,3000) || null,
    account_name:
      clean(req.body?.account_name ?? current.account_name,300) || null,
    account_number:
      clean(req.body?.account_number ?? current.account_number,300) || null,
    currency:
      clean(req.body?.currency ?? current.currency ?? 'IQD',20).toUpperCase(),
    sort_order:
      req.body?.sort_order === undefined
        ? Number(current.sort_order || 0)
        : Number(req.body.sort_order || 0),
    active:
      req.body?.active === undefined
        ? Number(current.active)
        : (req.body.active === true || Number(req.body.active) === 1 ? 1 : 0)
  };

  if (!fields.name_ar) {
    return res.status(400).json({error:'missing_name'});
  }

  db.prepare(`
    UPDATE payment_methods SET
      name_ar=?,
      name_en=?,
      instructions_ar=?,
      instructions_en=?,
      account_name=?,
      account_number=?,
      currency=?,
      sort_order=?,
      active=?,
      updated_at=datetime('now')
    WHERE id=?
  `).run(
    fields.name_ar,
    fields.name_en,
    fields.instructions_ar,
    fields.instructions_en,
    fields.account_name,
    fields.account_number,
    fields.currency,
    fields.sort_order,
    fields.active,
    current.id
  );

  res.json({ok:true});
});

router.delete('/admin/:id', requireAdmin, orbitAuditPaymentMethod('payment_method_deleted'), (req,res) => {
  const row = db.prepare(
    'SELECT * FROM payment_methods WHERE id=?'
  ).get(Number(req.params.id));

  if (!row) {
    return res.status(404).json({error:'not_found'});
  }

  const used = usageCount(row.code);

  if (used > 0) {
    db.prepare(`
      UPDATE payment_methods
      SET active=0,
          archived=1,
          updated_at=datetime('now')
      WHERE id=?
    `).run(row.id);

    return res.json({
      ok:true,
      archived:true,
      usage_count:used
    });
  }

  db.prepare('DELETE FROM payment_methods WHERE id=?').run(row.id);

  res.json({
    ok:true,
    deleted:true
  });
});

module.exports = router;
