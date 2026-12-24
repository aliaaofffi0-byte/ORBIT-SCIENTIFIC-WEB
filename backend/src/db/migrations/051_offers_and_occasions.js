// fix118: what a plan bought from balance really cost (offers and upgrades can lower it), and the
// greeting e-mails for occasions: one row per occasion and person, so a restart never sends twice.
function up(db) {
  const cols = db.prepare('PRAGMA table_info(user_memberships)').all().map((c) => c.name);
  if (cols.length && !cols.includes('price_paid_cents')) db.exec('ALTER TABLE user_memberships ADD COLUMN price_paid_cents INTEGER');
  db.exec(`CREATE TABLE IF NOT EXISTS occasion_mail_log (
    campaign TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'sent',
    attempts INTEGER NOT NULL DEFAULT 1,
    error TEXT,
    sent_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (campaign, user_id)
  )`);
  db.exec(`CREATE TABLE IF NOT EXISTS mail_optout (
    user_id INTEGER PRIMARY KEY,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
}
module.exports = { up };
