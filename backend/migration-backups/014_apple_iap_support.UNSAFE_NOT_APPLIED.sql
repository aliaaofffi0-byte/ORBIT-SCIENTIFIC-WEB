PRAGMA foreign_keys = OFF;

BEGIN TRANSACTION;

CREATE TABLE subscriptions_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','active','rejected','expired')),
  payment_method TEXT
    CHECK (payment_method IN ('mastercard','zaincash','free_grant','apple_iap')),
  proof_image_url TEXT,
  price_paid_cents INTEGER,
  discount_percent_applied INTEGER NOT NULL DEFAULT 0,
  reviewed_by INTEGER REFERENCES users(id),
  reviewed_at TEXT,
  rejection_reason TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, course_id)
);

INSERT INTO subscriptions_new (
  id,
  user_id,
  course_id,
  status,
  payment_method,
  proof_image_url,
  price_paid_cents,
  discount_percent_applied,
  reviewed_by,
  reviewed_at,
  rejection_reason,
  created_at,
  updated_at
)
SELECT
  id,
  user_id,
  course_id,
  status,
  payment_method,
  proof_image_url,
  price_paid_cents,
  discount_percent_applied,
  reviewed_by,
  reviewed_at,
  rejection_reason,
  created_at,
  updated_at
FROM subscriptions;

DROP TABLE subscriptions;

ALTER TABLE subscriptions_new
RENAME TO subscriptions;

CREATE INDEX IF NOT EXISTS idx_subscriptions_user
ON subscriptions(user_id);

CREATE INDEX IF NOT EXISTS idx_subscriptions_status
ON subscriptions(status);

COMMIT;

PRAGMA foreign_keys = ON;
