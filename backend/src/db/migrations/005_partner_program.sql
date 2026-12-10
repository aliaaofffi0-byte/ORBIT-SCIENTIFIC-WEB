-- Real cash withdrawal requests. wallet_balances.balance_cents only decreases when a
-- request reaches 'completed' (money actually sent) - a 'pending' request merely
-- reserves the amount so it can't be double-requested.
CREATE TABLE IF NOT EXISTS withdrawal_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount_cents INTEGER NOT NULL,
  payout_method TEXT NOT NULL CHECK (payout_method IN ('bank_transfer','zaincash','mastercard')),
  payout_details TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','completed','rejected')),
  requested_at TEXT NOT NULL DEFAULT (datetime('now')),
  reviewed_by INTEGER REFERENCES users(id),
  reviewed_at TEXT,
  rejection_reason TEXT
);
CREATE INDEX IF NOT EXISTS idx_withdrawals_user ON withdrawal_requests(user_id);
CREATE INDEX IF NOT EXISTS idx_withdrawals_status ON withdrawal_requests(status);

-- Orbit Partner Program. A Diamond member applies; only after admin approval do they
-- earn commissions and get a partner dashboard. commission_percent is per-partner and
-- admin-editable (default 5%). `tier` is future-ready for Partner/Silver/Gold/Platinum
-- levels, not yet tied to different benefits.
CREATE TABLE IF NOT EXISTS partners (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','suspended')),
  commission_percent INTEGER NOT NULL DEFAULT 5,
  tier TEXT NOT NULL DEFAULT 'partner' CHECK (tier IN ('partner','silver','gold','platinum')),
  applied_at TEXT NOT NULL DEFAULT (datetime('now')),
  reviewed_by INTEGER REFERENCES users(id),
  reviewed_at TEXT,
  rejection_reason TEXT
);

-- Simple notification inbox (used for admin -> partner messages, extensible later).
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  sent_by INTEGER REFERENCES users(id),
  read_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id);
