CREATE TABLE IF NOT EXISTS referral_commissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,

  referrer_id INTEGER NOT NULL,
  referred_user_id INTEGER NOT NULL,

  source_type TEXT NOT NULL,
  source_id TEXT NOT NULL,

  amount_paid_cents INTEGER NOT NULL
    CHECK (amount_paid_cents > 0),

  commission_percent INTEGER NOT NULL
    CHECK (commission_percent BETWEEN 1 AND 10),

  commission_cents INTEGER NOT NULL
    CHECK (commission_cents > 0),

  wallet_transaction_id INTEGER,

  created_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY (referrer_id)
    REFERENCES users(id),

  FOREIGN KEY (referred_user_id)
    REFERENCES users(id),

  FOREIGN KEY (wallet_transaction_id)
    REFERENCES wallet_transactions(id),

  UNIQUE (
    referrer_id,
    source_type,
    source_id
  )
);

CREATE INDEX IF NOT EXISTS
idx_referral_commissions_referrer
ON referral_commissions(referrer_id);

CREATE INDEX IF NOT EXISTS
idx_referral_commissions_referred
ON referral_commissions(referred_user_id);

CREATE UNIQUE INDEX IF NOT EXISTS
idx_referral_rate_upgrades_payment_reference_unique
ON referral_rate_upgrades(payment_reference)
WHERE payment_reference IS NOT NULL;
