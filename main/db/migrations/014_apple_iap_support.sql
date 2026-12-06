-- Orbit Apple IAP support
-- ADDITIVE ONLY: no DROP, no DELETE, no rebuild of existing tables.

ALTER TABLE subscriptions
ADD COLUMN purchase_source TEXT;

ALTER TABLE subscriptions
ADD COLUMN apple_transaction_id TEXT;

ALTER TABLE subscriptions
ADD COLUMN apple_product_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS
idx_subscriptions_apple_transaction
ON subscriptions(apple_transaction_id)
WHERE apple_transaction_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS apple_iap_transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,

  transaction_id TEXT NOT NULL UNIQUE,
  original_transaction_id TEXT,

  user_id INTEGER NOT NULL
    REFERENCES users(id) ON DELETE CASCADE,

  course_id INTEGER NOT NULL
    REFERENCES courses(id) ON DELETE CASCADE,

  product_id TEXT NOT NULL,

  environment TEXT,

  purchased_at TEXT,
  verified_at TEXT NOT NULL DEFAULT (datetime('now')),

  raw_jws TEXT NOT NULL,

  status TEXT NOT NULL DEFAULT 'verified'
    CHECK (status IN ('verified','revoked','refunded'))
);

CREATE INDEX IF NOT EXISTS
idx_apple_iap_user
ON apple_iap_transactions(user_id);

CREATE INDEX IF NOT EXISTS
idx_apple_iap_course
ON apple_iap_transactions(course_id);

CREATE INDEX IF NOT EXISTS
idx_apple_iap_product
ON apple_iap_transactions(product_id);
