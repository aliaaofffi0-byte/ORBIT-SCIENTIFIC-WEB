// fix118: the new-year offer. Everyone who signs up between the start and the end gets 10% off
// every purchase on the site (courses, plans, publishing services) until the end.
// It never stacks with a plan discount: the higher of the two counts (pricing.js).
const db = require('../db/connection');

const OFFER = {
  key: 'newyear-2027',
  percent: 10,
  // Baghdad time (UTC+3): from 24 December 2026 00:00 to the end of 15 January 2027
  startsAt: process.env.ORBIT_PROMO_STARTS_AT || '2026-12-23T21:00:00Z',
  endsAt: process.env.ORBIT_PROMO_ENDS_AT || '2027-01-15T20:59:59Z',
};

const utcMs = (v) => { const t = String(v || ''); return new Date(/^\d{4}-\d\d-\d\d \d/.test(t) ? t.replace(' ', 'T') + 'Z' : t).getTime(); };

// Tests run with NODE_ENV=test: the offer stays off there unless a test turns it on (ORBIT_PROMO_IN_TESTS=1),
// so the other tests keep their exact prices whatever the date.
function active(now = Date.now()) {
  if (process.env.NODE_ENV === 'test' && process.env.ORBIT_PROMO_IN_TESTS !== '1') return false;
  return now >= utcMs(OFFER.startsAt) && now <= utcMs(OFFER.endsAt);
}

function eligible(userId, now = Date.now()) {
  if (!userId || !active(now)) return false;
  const u = db.prepare('SELECT created_at FROM users WHERE id = ?').get(Number(userId));
  if (!u) return false;
  const c = utcMs(u.created_at);
  return c >= utcMs(OFFER.startsAt) && c <= utcMs(OFFER.endsAt);
}

function percentFor(userId) { return eligible(userId) ? OFFER.percent : 0; }

// A price after the offer. Plans and services have no other discount, so the offer applies as is.
function apply(userId, cents) {
  const p = percentFor(userId);
  const c = Math.round(Number(cents) || 0);
  return p ? Math.round(c * (1 - p / 100)) : c;
}

module.exports = { OFFER, active, eligible, percentFor, apply };
