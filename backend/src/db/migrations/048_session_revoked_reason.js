// fix98: remember why a session ended, so a phone that was replaced by another phone can say so.
function up(db) {
  const cols = db.prepare('PRAGMA table_info(sessions)').all().map((c) => c.name);
  if (!cols.includes('revoked_reason')) db.exec('ALTER TABLE sessions ADD COLUMN revoked_reason TEXT');
}
module.exports = { up };
