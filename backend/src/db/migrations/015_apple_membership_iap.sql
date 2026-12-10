-- ORBIT BUILD 36
-- Apple App Store subscription support.
-- Website/manual payment flow remains unchanged.

CREATE TABLE IF NOT EXISTS apple_membership_transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,

    transaction_id TEXT NOT NULL UNIQUE,
    original_transaction_id TEXT,

    user_id INTEGER NOT NULL,
    tier_id INTEGER NOT NULL,

    tier_code TEXT NOT NULL,
    billing_cycle TEXT NOT NULL,

    product_id TEXT NOT NULL,
    environment TEXT,

    purchased_at TEXT,
    expires_at TEXT,

    raw_jws TEXT NOT NULL,

    status TEXT NOT NULL DEFAULT 'verified',

    verified_at TEXT NOT NULL DEFAULT (datetime('now')),

    FOREIGN KEY (user_id)
        REFERENCES users(id),

    FOREIGN KEY (tier_id)
        REFERENCES membership_tiers(id)
);

CREATE INDEX IF NOT EXISTS
idx_apple_membership_transactions_user
ON apple_membership_transactions(user_id);

CREATE INDEX IF NOT EXISTS
idx_apple_membership_transactions_original
ON apple_membership_transactions(original_transaction_id);

CREATE INDEX IF NOT EXISTS
idx_apple_membership_transactions_product
ON apple_membership_transactions(product_id);


ALTER TABLE user_memberships
ADD COLUMN purchase_source TEXT;

ALTER TABLE user_memberships
ADD COLUMN apple_transaction_id TEXT;

ALTER TABLE user_memberships
ADD COLUMN apple_original_transaction_id TEXT;

ALTER TABLE user_memberships
ADD COLUMN apple_product_id TEXT;
