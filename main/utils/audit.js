const db = require('../db/connection');

/**
 * Records an entry in audit_logs. Call this for every sensitive operation:
 * approvals/rejections, role changes, financial changes, account disable/enable, etc.
 */
function logAction({ actorId = null, action, targetType = null, targetId = null, meta = null }) {
  db.prepare(`
    INSERT INTO audit_logs (actor_id, action, target_type, target_id, meta_json)
    VALUES (?, ?, ?, ?, ?)
  `).run(actorId, action, targetType, targetId, meta ? JSON.stringify(meta) : null);
}

module.exports = { logAction };
