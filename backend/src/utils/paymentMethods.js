const db = require('../db/connection');

function normalizePaymentMethodCode(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 50);
}

function getPaymentMethod(code, activeOnly = false) {
  const normalized = normalizePaymentMethodCode(code);
  if (!normalized) return null;

  return db.prepare(`
    SELECT *
    FROM payment_methods
    WHERE code = ?
      ${activeOnly ? 'AND active=1 AND archived=0' : ''}
    LIMIT 1
  `).get(normalized) || null;
}

function isActivePaymentMethod(code) {
  return !!getPaymentMethod(code, true);
}

module.exports = {
  normalizePaymentMethodCode,
  getPaymentMethod,
  isActivePaymentMethod,
};
