// fix86: one-time picture codes (CAPTCHA) for sign-up and repeated failed logins.
function up(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS orbit_captchas (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_orbit_captchas_expires ON orbit_captchas(expires_at);
  `);
}
module.exports = { up };
