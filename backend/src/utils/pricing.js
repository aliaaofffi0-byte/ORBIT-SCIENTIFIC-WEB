const db = require('../db/connection');

/**
 * Returns the user's currently ACTIVE membership (bronze/gold/diamond) with its tier info,
 * or null if none. A membership counts as active only if status='active' AND
 * (expires_at IS NULL OR expires_at > now). This is the single source of truth for
 * "what tier is this user on right now" - every other calculation must call this,
 * never re-derive it independently.
 */
function getActiveMembership(userId) {
  return db.prepare(`
    SELECT um.*, mt.code AS tier_code, mt.discount_percent, mt.all_courses_open,
           mt.open_access_level, mt.includes_consultations, mt.includes_trips,
           mt.trip_tier, mt.referral_enabled, mt.referral_percent
    FROM user_memberships um
    JOIN membership_tiers mt ON mt.id = um.tier_id
    WHERE um.user_id = ? AND um.status = 'active'
      AND (um.expires_at IS NULL OR datetime(um.expires_at) > datetime('now'))
    ORDER BY um.started_at DESC
    LIMIT 1
  `).get(userId) || null;
}

/**
 * FORMULA (explicit, single source, no stacking):
 *   discount_percent = membership.all_courses_open ? 100 : (membership ? membership.discount_percent : 0)
 *   final_price_cents = round(course.price_cents * (1 - discount_percent / 100))
 *
 * Two discount sources: the active membership tier and (fix118) the new-year offer for
 * new accounts. The MAX of the two applies, never the sum - discounts never stack.
 */
function calculateCoursePrice(userId, course) {
  const membership = getActiveMembership(userId);
  let discountPercent = 0;
  if (membership) {
    discountPercent = membership.all_courses_open ? 100 : membership.discount_percent;
  }
  // fix118: the new-year offer for new accounts; the higher discount counts, never both.
  const promo = require('./promo').percentFor(userId);
  const promoApplied = promo > Number(discountPercent || 0);
  if (promoApplied) discountPercent = promo;
  const finalPriceCents = Math.round(course.price_cents * (1 - discountPercent / 100));
  return {
    originalPriceCents: course.price_cents,
    discountPercent,
    finalPriceCents,
    membershipTierCode: membership ? membership.tier_code : null,
    promoApplied,
  };
}

module.exports = { getActiveMembership, calculateCoursePrice };
