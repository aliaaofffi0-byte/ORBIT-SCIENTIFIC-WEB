-- Second review, P2P instant activation: a referral commission earned on a course paid
-- from Orbit balance waits here until an admin releases it (the course itself opens at once).
CREATE TABLE IF NOT EXISTS p2p_held_commissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  subscription_id INTEGER NOT NULL UNIQUE REFERENCES subscriptions(id),
  buyer_user_id INTEGER NOT NULL REFERENCES users(id),
  amount_paid_cents INTEGER NOT NULL CHECK (amount_paid_cents > 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','released','rejected')),
  reviewed_by INTEGER REFERENCES users(id),
  reviewed_at TEXT,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_p2p_held_commissions_status ON p2p_held_commissions(status, created_at);
CREATE INDEX IF NOT EXISTS idx_p2p_ledger_kind_user_time ON p2p_ledger(kind, user_id, created_at);
