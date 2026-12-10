

/* =========================================================
   ORBIT REFERRAL V2
   Diamond automatic referral system
   Base: 1%
   Upgrade: +1% per 100,000 IQD
   Maximum: 10%
   ========================================================= */

/* ---------------------------------------------------------
   1. Referral earning profile
   One profile per user.
   --------------------------------------------------------- */
CREATE TABLE IF NOT EXISTS referral_profiles (
    user_id INTEGER PRIMARY KEY
        REFERENCES users(id) ON DELETE CASCADE,

    commission_percent INTEGER NOT NULL DEFAULT 1
        CHECK (commission_percent BETWEEN 1 AND 10),

    total_upgrade_steps INTEGER NOT NULL DEFAULT 0
        CHECK (total_upgrade_steps BETWEEN 0 AND 9),

    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

/* ---------------------------------------------------------
   2. Referral percentage upgrade ledger
   --------------------------------------------------------- */
CREATE TABLE IF NOT EXISTS referral_rate_upgrades (
    id INTEGER PRIMARY KEY AUTOINCREMENT,

    user_id INTEGER NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,

    from_percent INTEGER NOT NULL
        CHECK (from_percent BETWEEN 1 AND 9),

    to_percent INTEGER NOT NULL
        CHECK (to_percent BETWEEN 2 AND 10),

    amount_cents INTEGER NOT NULL,

    payment_source TEXT NOT NULL
        CHECK (payment_source IN ('wallet','external_payment')),

    status TEXT NOT NULL DEFAULT 'completed'
        CHECK (status IN ('pending','completed','rejected')),

    wallet_transaction_id INTEGER,

    payment_reference TEXT,

    reviewed_by INTEGER
        REFERENCES users(id),

    reviewed_at TEXT,

    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_referral_rate_upgrades_user
ON referral_rate_upgrades(user_id);

CREATE INDEX IF NOT EXISTS idx_referral_rate_upgrades_status
ON referral_rate_upgrades(status);

/* ---------------------------------------------------------
   3. Rebuild wallet_transactions so referral upgrades
      can be recorded explicitly.
   --------------------------------------------------------- */
ALTER TABLE wallet_transactions RENAME TO wallet_transactions_v1_backup;

CREATE TABLE wallet_transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,

    user_id INTEGER NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,

    type TEXT NOT NULL
        CHECK (type IN ('credit','debit')),

    amount_cents INTEGER NOT NULL,

    source_type TEXT NOT NULL
        CHECK (
            source_type IN (
                'referral_commission',
                'admin_adjustment',
                'redeem_on_purchase',
                'referral_rate_upgrade'
            )
        ),

    source_id INTEGER,

    description TEXT,

    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT INTO wallet_transactions (
    id,
    user_id,
    type,
    amount_cents,
    source_type,
    source_id,
    description,
    created_at
)
SELECT
    id,
    user_id,
    type,
    amount_cents,
    source_type,
    source_id,
    description,
    created_at
FROM wallet_transactions_v1_backup;

DROP TABLE wallet_transactions_v1_backup;

CREATE INDEX IF NOT EXISTS idx_wallet_tx_user
ON wallet_transactions(user_id);

/* ---------------------------------------------------------
   4. Diamond referral configuration
   Base commission becomes 1%.
   --------------------------------------------------------- */
UPDATE membership_tiers
SET referral_enabled = 1,
    referral_percent = 1
WHERE code = 'diamond';


