const db = require('./connection');
const { getActiveMembership } = require('../utils/pricing');

/** Single source of truth for "does this user have full access to this course's lectures". */
function courseHasFullAccess(userId, courseId) {
  if (!userId) return false;
  const membership = getActiveMembership(userId);
  if (membership && membership.all_courses_open) return true;
  const sub = db.prepare(`SELECT 1 FROM subscriptions WHERE user_id = ? AND course_id = ? AND status = 'active'`).get(userId, courseId);
  return !!sub;
}

module.exports = { courseHasFullAccess };
