process.chdir('/root/backend');
const Database = require('/root/backend/node_modules/better-sqlite3');
const db = new Database('/root/backend/data/orbit.db');
const r = db.prepare("UPDATE user_memberships SET status = 'expired' WHERE status = 'active' AND expires_at IS NOT NULL AND datetime(expires_at) < datetime('now')").run();
console.log(new Date().toISOString(), 'expired memberships:', r.changes);
