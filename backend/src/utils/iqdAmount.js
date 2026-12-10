'use strict';
// ORBIT_EXPECTED_IQD_V1 (review M-j): the dinar amount for a USD price, from the admin's weekly rate.
const db = require('../db/connection');
function currentRate() {
  try { const r = db.prepare('SELECT iqd_per_usd FROM orbit_exchange_rates ORDER BY id DESC LIMIT 1').get(); return r ? Number(r.iqd_per_usd) : null; } catch (e) { return null; }
}
// priceCents is in the given currency (USD unless it says IQD).
function expectedIqd(priceCents, currency) {
  const cents = Number(priceCents || 0);
  if (String(currency || 'USD').toUpperCase() === 'IQD') return { expected_iqd: Math.round(cents / 100), iqd_rate: null };
  const rate = currentRate();
  if (!rate) return { expected_iqd: null, iqd_rate: null };
  // Round up to the nearest 250 IQD, the smallest note commonly used.
  return { expected_iqd: Math.ceil((cents / 100) * rate / 250) * 250, iqd_rate: rate };
}
module.exports = { expectedIqd, currentRate };
