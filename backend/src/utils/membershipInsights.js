// fix100: what the student panel needs to show a plan: its benefits, what the student has used,
// the days left, and only in the renewal window, an offer for the next tier based on the
// student's own purchases (what they would have saved, what it opens for them).
const db = require('../db/connection');
const { getActiveMembership } = require('./pricing');

const RENEW_WINDOW_DAYS = 7; // the same first day as the e-mail reminders (membershipExpiryNotifications: 7, 3, 1)

const n = (v) => Number(v) || 0;
const priceOf = (t, cycle) => (cycle === 'annual' ? (n(t.annual_price_cents) || n(t.monthly_price_cents) * 12) : n(t.monthly_price_cents));

function tierView(t) {
  return {
    code: t.code, name_ar: t.name_ar, name_en: t.name_en,
    monthly_price_cents: n(t.monthly_price_cents), annual_price_cents: priceOf(t, 'annual'),
    discount_percent: n(t.discount_percent), all_courses_open: !!t.all_courses_open,
    open_access_level: t.open_access_level, includes_consultations: !!t.includes_consultations,
    includes_trips: !!t.includes_trips, referral_enabled: !!t.referral_enabled, referral_percent: n(t.referral_percent),
  };
}

function rankCount(table, code, extra) {
  const rank = { bronze: 1, gold: 2, diamond: 3 };
  const rows = db.prepare('SELECT tier_required FROM ' + table + (extra ? ' WHERE ' + extra : '')).all();
  return rows.filter((r) => (rank[r.tier_required] || 9) <= (rank[code] || 0)).length;
}

function insights(userId) {
  const m = getActiveMembership(userId);
  if (!m) return { active: null };
  const tier = db.prepare('SELECT * FROM membership_tiers WHERE id = ?').get(m.tier_id);
  const now = Date.now();
  const utc = (v) => { const t = String(v || ''); return new Date(/^\d{4}-\d\d-\d\d \d/.test(t) ? t.replace(' ', 'T') + 'Z' : t).getTime(); }; // SQLite datetime() is UTC
  const exp = m.expires_at ? utc(m.expires_at) : null;
  const msLeft = exp == null ? null : Math.max(0, exp - now);
  const daysLeft = msLeft == null ? null : Math.ceil(msLeft / 86400000);
  const totalDays = m.billing_cycle === 'annual' ? 365 : 30;
  const renewal = msLeft != null && msLeft <= RENEW_WINDOW_DAYS * 86400000;

  // the courses bought since this plan started (the plan's discount was applied to them)
  const since = m.started_at || m.created_at;
  const bought = db.prepare(`SELECT c.price_cents orig, s.price_paid_cents paid FROM subscriptions s JOIN courses c ON c.id = s.course_id
    WHERE s.user_id = ? AND s.status = 'active' AND datetime(s.created_at) >= datetime(?)`).all(userId, since);
  const origSum = bought.reduce((a, b) => a + n(b.orig), 0);
  const paidSum = bought.reduce((a, b) => a + (b.paid == null ? n(b.orig) : n(b.paid)), 0);

  const ownedIds = db.prepare("SELECT course_id FROM subscriptions WHERE user_id = ? AND status = 'active'").all(userId).map((r) => r.course_id);
  const available = db.prepare("SELECT id, price_cents FROM courses WHERE status = 'active'").all();
  const notOwned = available.filter((c) => !ownedIds.includes(c.id));

  const usage = {
    courses_bought: bought.length,
    saved_cents: Math.max(0, origSum - paidSum),
    consultations: n((db.prepare('SELECT COUNT(*) k FROM consultations WHERE user_id = ?').get(userId) || {}).k),
    library_items: rankCount('open_access_resources', tier.code),
    trips: tier.includes_trips ? rankCount('scientific_trips', tier.code, "trip_date IS NULL OR date(trip_date) >= date('now')") : 0,
    courses_open: tier.all_courses_open ? available.length : 0,
  };

  const out = {
    active: {
      tier: tierView(tier), billing_cycle: m.billing_cycle, started_at: m.started_at, expires_at: m.expires_at,
      days_left: daysLeft, total_days: totalDays, renewal_window: renewal, renew_window_days: RENEW_WINDOW_DAYS,
    },
    usage,
    renew: renewal ? {
      price_cents: priceOf(tier, m.billing_cycle),
      annual_price_cents: priceOf(tier, 'annual'),
      annual_saves_cents: Math.max(0, n(tier.monthly_price_cents) * 12 - priceOf(tier, 'annual')),
    } : null,
    upsell: null,
  };

  // The next tier is mentioned only in the renewal window, and only with numbers from this student.
  if (renewal) {
    const next = db.prepare('SELECT * FROM membership_tiers WHERE sort_order > ? ORDER BY sort_order ASC LIMIT 1').get(tier.sort_order);
    if (next) {
      const wouldPay = next.all_courses_open ? 0 : Math.round(origSum * (1 - n(next.discount_percent) / 100));
      out.upsell = {
        tier: tierView(next),
        price_diff_cents: Math.max(0, priceOf(next, m.billing_cycle) - priceOf(tier, m.billing_cycle)),
        price_cents: priceOf(next, m.billing_cycle),
        would_have_saved_cents: Math.max(0, paidSum - wouldPay), // on the courses this student bought in this period
        extra_library_items: Math.max(0, rankCount('open_access_resources', next.code) - usage.library_items),
        trips: next.includes_trips ? rankCount('scientific_trips', next.code, "trip_date IS NULL OR date(trip_date) >= date('now')") : 0,
        unlock_value_cents: next.all_courses_open ? notOwned.reduce((a, c) => a + n(c.price_cents), 0) : 0,
        unlock_courses: next.all_courses_open ? notOwned.length : 0,
      };
    }
  }
  return out;
}

// fix114: moving up a tier before the renewal window: the member pays only the difference between
// the two plans for the days left, the new tier starts now and ends on the same day as the old one.
// Used by pay-membership (the price charged) and by the plan cards on the site (the price shown).
const DAY = 86400000;
const utcMs = (v) => { const t = String(v || ''); return new Date(/^\d{4}-\d\d-\d\d \d/.test(t) ? t.replace(' ', 'T') + 'Z' : t).getTime(); };
function upgradeQuote(act, from, to) {
  const cycle = act.billing_cycle === 'annual' ? 'annual' : 'monthly';
  const periodMs = (cycle === 'annual' ? 365 : 30) * DAY;
  const leftMs = act.expires_at ? Math.max(0, utcMs(act.expires_at) - Date.now()) : periodMs;
  const full = Math.max(0, priceOf(to, cycle) - priceOf(from, cycle));
  const diff = full > 0 ? Math.max(100, Math.ceil(full * Math.min(leftMs, periodMs) / periodMs)) : 0;
  return { cycle, diff_cents: Math.min(diff, full || diff), full_diff_cents: full, days_left: Math.ceil(leftMs / DAY), expires_at: act.expires_at };
}

// What the plan cards show a signed-in member: which plan is theirs, and for each higher plan
// the difference they would pay now. Nothing for someone without a plan.
function planState(userId) {
  const m = getActiveMembership(userId);
  if (!m) return { active: null, options: [] };
  const tier = db.prepare('SELECT * FROM membership_tiers WHERE id = ?').get(m.tier_id);
  const leftMs = m.expires_at ? utcMs(m.expires_at) - Date.now() : Infinity;
  const renewal = leftMs <= RENEW_WINDOW_DAYS * DAY;
  const higher = db.prepare('SELECT * FROM membership_tiers WHERE sort_order > ? ORDER BY sort_order ASC').all(tier.sort_order);
  return {
    active: { code: tier.code, name_ar: tier.name_ar, name_en: tier.name_en, sort_order: n(tier.sort_order), billing_cycle: m.billing_cycle, expires_at: m.expires_at, renewal_window: renewal },
    options: higher.map((t) => {
      const q = upgradeQuote(m, tier, t);
      // in the renewal window the higher plan is bought for a new full period instead (fix100)
      const pr = require('./promo');
      return { code: t.code, name_ar: t.name_ar, name_en: t.name_en, mode: renewal ? 'renew_up' : 'difference', price_cents: pr.apply(userId, renewal ? priceOf(t, m.billing_cycle) : q.diff_cents), full_diff_cents: q.full_diff_cents, cycle: q.cycle };
    }),
    lower: db.prepare('SELECT code FROM membership_tiers WHERE sort_order < ?').all(tier.sort_order).map((r) => r.code),
  };
}

module.exports = { insights, planState, upgradeQuote, RENEW_WINDOW_DAYS };
