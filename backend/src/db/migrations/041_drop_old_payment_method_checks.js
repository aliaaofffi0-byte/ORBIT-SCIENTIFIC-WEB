// Review (2nd check): a database built from migrations kept the old 001_init CHECKs that allow only
// 'mastercard'/'zaincash' as payment_method, so manual P2P payments were refused on a fresh install.
// Production never had these CHECKs (its tables were rebuilt earlier). Removing a CHECK does not change
// stored data, so the table definition is edited in place (SQLite's documented writable_schema procedure).
const RE = /\s*CHECK\s*\(\s*payment_method\s+IN\s*\([^)]*\)\s*\)/i;
function up(db) {
  const rows = db.prepare("SELECT name, sql FROM sqlite_master WHERE type='table' AND name IN ('subscriptions','user_memberships')").all()
    .filter((r) => RE.test(r.sql));
  if (!rows.length) return;
  const version = db.pragma('schema_version', { simple: true });
  db.unsafeMode(true);
  try {
    db.pragma('writable_schema = ON');
    for (const r of rows) db.prepare("UPDATE sqlite_master SET sql = ? WHERE type='table' AND name = ?").run(r.sql.replace(RE, ''), r.name);
    db.pragma(`schema_version = ${version + 1}`);
    db.pragma('writable_schema = OFF');
  } finally { db.unsafeMode(false); }
  const ok = db.pragma('integrity_check', { simple: true });
  if (ok !== 'ok') throw new Error('integrity_check after 041: ' + ok);
}
module.exports = { up };
