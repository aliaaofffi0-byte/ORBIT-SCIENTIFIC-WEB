// fix85 (platform decisions, 2026-12-21):
//  1. Instructors: 25% of every paid course goes to the instructor's Orbit balance. The admin
//     keeps the instructor's payout account on the instructor (payout_method/account/holder),
//     and every share is one row in instructor_earnings (one per subscription).
//  2. Diamond referral: a flat 10% on every referred purchase, paid into the Orbit (P2P) balance,
//     so it can be spent on the site or cashed out through an agent. Old wallet balances move there.
//  3. Cash-out through agents: an agent ad can BUY Orbit balance (side = 'buy'); the user's balance
//     is held in the order until the user confirms the agent's payment arrived.
function cols(db, t) { return db.prepare(`PRAGMA table_info("${t}")`).all().map((c) => c.name); }

function up(db) {
  const inst = cols(db, 'instructors');
  for (const c of ['payout_method', 'payout_account', 'payout_holder']) if (!inst.includes(c)) db.exec(`ALTER TABLE instructors ADD COLUMN ${c} TEXT`);

  db.exec(`
    CREATE TABLE IF NOT EXISTS instructor_earnings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      subscription_id INTEGER NOT NULL UNIQUE REFERENCES subscriptions(id),
      course_id INTEGER NOT NULL REFERENCES courses(id),
      instructor_id INTEGER NOT NULL REFERENCES instructors(id),
      buyer_user_id INTEGER NOT NULL REFERENCES users(id),
      user_id INTEGER REFERENCES users(id),
      amount_paid_cents INTEGER NOT NULL CHECK (amount_paid_cents > 0),
      share_percent INTEGER NOT NULL CHECK (share_percent BETWEEN 1 AND 100),
      share_cents INTEGER NOT NULL CHECK (share_cents > 0),
      status TEXT NOT NULL CHECK (status IN ('credited','unlinked')),
      ledger_id INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      credited_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_instructor_earnings_instructor ON instructor_earnings(instructor_id, status);
  `);

  const ads = cols(db, 'p2p_ads');
  if (!ads.includes('side')) db.exec("ALTER TABLE p2p_ads ADD COLUMN side TEXT NOT NULL DEFAULT 'sell' CHECK (side IN ('sell','buy'))");
  const ord = cols(db, 'p2p_orders');
  if (!ord.includes('side')) db.exec("ALTER TABLE p2p_orders ADD COLUMN side TEXT NOT NULL DEFAULT 'sell' CHECK (side IN ('sell','buy'))");
  for (const c of ['payout_account', 'payout_holder']) if (!ord.includes(c)) db.exec(`ALTER TABLE p2p_orders ADD COLUMN ${c} TEXT`);
  db.exec('CREATE INDEX IF NOT EXISTS idx_p2p_orders_side_status ON p2p_orders(side, status)');

  const rc = cols(db, 'referral_commissions');
  if (!rc.includes('p2p_ledger_id')) db.exec('ALTER TABLE referral_commissions ADD COLUMN p2p_ledger_id INTEGER');

  // Flat 10% for every Diamond referrer (the paid 1% -> 10% upgrade is retired).
  db.exec("UPDATE referral_profiles SET commission_percent = 10, updated_at = datetime('now') WHERE commission_percent <> 10");

  // Old wallet money (referral commissions) moves to the Orbit balance. Money already asked for in a
  // pending withdrawal stays in the wallet so the admin can still complete or reject that request.
  const rows = db.prepare(`SELECT w.user_id, w.balance_cents,
      COALESCE((SELECT SUM(amount_cents) FROM withdrawal_requests r WHERE r.user_id = w.user_id AND r.status = 'pending'), 0) pending
    FROM wallet_balances w WHERE w.balance_cents > 0`).all();
  for (const r of rows) {
    const move = Number(r.balance_cents) - Number(r.pending);
    if (!(move > 0)) continue;
    db.prepare("UPDATE wallet_balances SET balance_cents = balance_cents - ?, updated_at = datetime('now') WHERE user_id = ?").run(move, r.user_id);
    db.prepare("INSERT INTO wallet_transactions (user_id, type, amount_cents, source_type, description) VALUES (?, 'debit', ?, 'admin_adjustment', 'MOVED_TO_ORBIT_BALANCE')").run(r.user_id, move);
    db.prepare("INSERT INTO p2p_balances (user_id, balance_cents) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET balance_cents = balance_cents + excluded.balance_cents, updated_at = datetime('now')").run(r.user_id, move);
    db.prepare("INSERT INTO p2p_ledger (kind, user_id, amount_cents, note) VALUES ('wallet_move', ?, ?, 'wallet balance moved to Orbit balance (fix85)')").run(r.user_id, move);
  }
}

module.exports = { up };
