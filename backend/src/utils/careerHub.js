const db = require('../db/connection');

/** True if the user holds at least one certificate at all (unlocks the section, not a specific job). */
function hasAnyCertificate(userId) {
  return !!db.prepare('SELECT 1 FROM certificates WHERE user_id = ? LIMIT 1').get(userId);
}

/**
 * True if the user is eligible for a job in `category`: they must hold a certificate
 * for a course that is tagged with that career category. Broad match (any course in
 * the same field), per the approved design - not a match to one specific course.
 */
function isEligibleForCategory(userId, category) {
  const row = db.prepare(`
    SELECT 1 FROM certificates cert
    JOIN course_career_categories ccc ON ccc.course_id = cert.course_id
    WHERE cert.user_id = ? AND ccc.category = ?
    LIMIT 1
  `).get(userId, category);
  return !!row;
}

/** All career categories the user is currently eligible for, derived fresh from their certificates. */
function getEligibleCategories(userId) {
  const rows = db.prepare(`
    SELECT DISTINCT ccc.category FROM certificates cert
    JOIN course_career_categories ccc ON ccc.course_id = cert.course_id
    WHERE cert.user_id = ?
  `).all(userId);
  return rows.map(r => r.category);
}

module.exports = { hasAnyCertificate, isEligibleForCategory, getEligibleCategories };
