PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS payment_transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,

  user_id INTEGER NOT NULL,

  purpose_type TEXT NOT NULL
    CHECK (purpose_type IN (
      'course',
      'membership',
      'research',
      'other'
    )),

  purpose_id INTEGER,

  provider TEXT NOT NULL,
  payment_method TEXT NOT NULL,

  external_reference TEXT UNIQUE,

  amount_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'IQD',

  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN (
      'pending',
      'requires_action',
      'processing',
      'paid',
      'failed',
      'cancelled',
      'refunded'
    )),

  gateway_transaction_id TEXT,

  proof_image_url TEXT,

  metadata_json TEXT,

  paid_at TEXT,
  failed_at TEXT,
  refunded_at TEXT,

  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY(user_id) REFERENCES users(id)
);

CREATE INDEX IF NOT EXISTS
idx_payment_transactions_user
ON payment_transactions(user_id);

CREATE INDEX IF NOT EXISTS
idx_payment_transactions_status
ON payment_transactions(status);

CREATE INDEX IF NOT EXISTS
idx_payment_transactions_purpose
ON payment_transactions(purpose_type, purpose_id);


CREATE TABLE IF NOT EXISTS payment_tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,

  user_id INTEGER NOT NULL,

  provider TEXT NOT NULL,

  token_reference TEXT NOT NULL,

  brand TEXT,
  last4 TEXT,
  expiry_month INTEGER,
  expiry_year INTEGER,

  is_default INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,

  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  UNIQUE(provider, token_reference),

  FOREIGN KEY(user_id) REFERENCES users(id)
);

CREATE INDEX IF NOT EXISTS
idx_payment_tokens_user
ON payment_tokens(user_id);


CREATE TABLE IF NOT EXISTS recurring_memberships (
  id INTEGER PRIMARY KEY AUTOINCREMENT,

  user_id INTEGER NOT NULL,
  membership_plan_id INTEGER,

  payment_token_id INTEGER,

  provider TEXT NOT NULL,

  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN (
      'pending',
      'active',
      'past_due',
      'cancelled',
      'expired'
    )),

  auto_renew INTEGER NOT NULL DEFAULT 1,

  current_period_start TEXT,
  current_period_end TEXT,
  next_charge_at TEXT,

  cancel_at_period_end INTEGER NOT NULL DEFAULT 0,

  last_payment_transaction_id INTEGER,

  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY(user_id) REFERENCES users(id),
  FOREIGN KEY(payment_token_id) REFERENCES payment_tokens(id),
  FOREIGN KEY(last_payment_transaction_id)
    REFERENCES payment_transactions(id)
);

CREATE INDEX IF NOT EXISTS
idx_recurring_memberships_user
ON recurring_memberships(user_id);

CREATE INDEX IF NOT EXISTS
idx_recurring_memberships_next_charge
ON recurring_memberships(status, auto_renew, next_charge_at);


CREATE TABLE IF NOT EXISTS payment_webhook_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,

  provider TEXT NOT NULL,
  event_id TEXT NOT NULL,
  event_type TEXT,

  payload_json TEXT NOT NULL,

  processed INTEGER NOT NULL DEFAULT 0,
  processed_at TEXT,

  created_at TEXT NOT NULL DEFAULT (datetime('now')),

  UNIQUE(provider, event_id)
);
