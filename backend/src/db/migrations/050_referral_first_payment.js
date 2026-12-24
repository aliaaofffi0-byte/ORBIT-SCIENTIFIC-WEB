// fix116: a Diamond referrer earns 10% only on the first payment (a course or a plan) of each
// person they brought. This table keeps, for each buyer, which payment was the first one.
// Existing buyers: their earliest course or plan payment already made is marked as the first.
function up(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS referral_first_payment (
    buyer_user_id INTEGER PRIMARY KEY,
    source_type TEXT NOT NULL,
    source_id TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  const has = (t) => !!db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(t);
  const cols = (t) => (has(t) ? db.prepare('PRAGMA table_info(' + t + ')').all().map((c) => c.name) : []);
  const rows = [];
  if (has('p2p_held_commissions')) {
    const c = cols('p2p_held_commissions'); const st = c.includes('source_type') ? "COALESCE(source_type, 'subscription')" : "'subscription'"; const sid = c.includes('source_id') ? 'COALESCE(source_id, subscription_id)' : 'subscription_id';
    rows.push(...db.prepare(`SELECT buyer_user_id u, ${st} t, CAST(${sid} AS TEXT) i, created_at at FROM p2p_held_commissions`).all());
  }
  if (has('referral_commissions')) rows.push(...db.prepare('SELECT referred_user_id u, source_type t, CAST(source_id AS TEXT) i, created_at at FROM referral_commissions').all());
  if (has('subscriptions') && cols('subscriptions').includes('price_paid_cents')) rows.push(...db.prepare("SELECT user_id u, 'subscription' t, CAST(id AS TEXT) i, created_at at FROM subscriptions WHERE price_paid_cents > 0 AND status IN ('active','expired','cancelled')").all());
  if (has('user_memberships')) rows.push(...db.prepare("SELECT user_id u, 'membership' t, CAST(id AS TEXT) i, created_at at FROM user_memberships WHERE status IN ('active','expired','cancelled') AND COALESCE(proof_image_url, '') != ''").all());
  const first = new Map();
  for (const r of rows) { if (!r.u) continue; const k = Number(r.u); const p = first.get(k); if (!p || String(r.at || '') < String(p.at || '')) first.set(k, r); }
  const ins = db.prepare('INSERT OR IGNORE INTO referral_first_payment (buyer_user_id, source_type, source_id, created_at) VALUES (?, ?, ?, COALESCE(?, datetime(\'now\')))');
  for (const [u, r] of first) ins.run(u, r.t, String(r.i), r.at);
}
module.exports = { up };
