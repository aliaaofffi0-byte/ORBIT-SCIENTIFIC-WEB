// fix74 (third review, part 1 point 4): a referral commission earned on a membership paid from
// Orbit balance must wait for an admin, like a course. The held table only knew subscriptions,
// so it gets source_type/source_id (subscription_id stays for courses, NULL for memberships).
// Point 2: one table for the client's Idempotency-Key, so a repeated payment request is refused.
function cols(db, t) { return db.prepare(`PRAGMA table_info("${t}")`).all().map((c) => c.name); }
function up(db) {
  const have = cols(db, 'p2p_held_commissions');
  if (!have.includes('source_type')) {
    db.exec(`
      CREATE TABLE p2p_held_commissions_v2 (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        source_type TEXT NOT NULL DEFAULT 'subscription' CHECK (source_type IN ('subscription','membership')),
        source_id INTEGER NOT NULL,
        subscription_id INTEGER UNIQUE REFERENCES subscriptions(id),
        buyer_user_id INTEGER NOT NULL REFERENCES users(id),
        amount_paid_cents INTEGER NOT NULL CHECK (amount_paid_cents > 0),
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','released','rejected')),
        reviewed_by INTEGER REFERENCES users(id),
        reviewed_at TEXT,
        note TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE (source_type, source_id)
      );
      INSERT INTO p2p_held_commissions_v2 (id, source_type, source_id, subscription_id, buyer_user_id, amount_paid_cents, status, reviewed_by, reviewed_at, note, created_at)
        SELECT id, 'subscription', subscription_id, subscription_id, buyer_user_id, amount_paid_cents, status, reviewed_by, reviewed_at, note, created_at FROM p2p_held_commissions;
      DROP TABLE p2p_held_commissions;
      ALTER TABLE p2p_held_commissions_v2 RENAME TO p2p_held_commissions;
      CREATE INDEX IF NOT EXISTS idx_p2p_held_commissions_status ON p2p_held_commissions(status, created_at);
    `);
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS p2p_payment_keys (
      user_id INTEGER NOT NULL REFERENCES users(id),
      idem_key TEXT NOT NULL,
      route TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, idem_key)
    );
    CREATE INDEX IF NOT EXISTS idx_p2p_payment_keys_time ON p2p_payment_keys(created_at);
  `);
}
module.exports = { up };
