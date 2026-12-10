// Review M-j: the server records how many dinars the student should transfer, and the rate used,
// when the transfer proof is uploaded (before, only the browser computed it).
function hasColumn(db, t, c) { return db.prepare(`PRAGMA table_info("${t}")`).all().some((x) => x.name === c); }
function up(db) {
  for (const t of ['subscriptions', 'user_memberships']) {
    if (!hasColumn(db, t, 'expected_iqd')) db.exec(`ALTER TABLE "${t}" ADD COLUMN expected_iqd INTEGER`);
    if (!hasColumn(db, t, 'iqd_rate')) db.exec(`ALTER TABLE "${t}" ADD COLUMN iqd_rate REAL`);
  }
}
module.exports = { up };
