-- ORBIT 031: allow research service payouts in wallet transactions.
-- Rebuild parent and dependent child atomically under the migration runner.

CREATE TEMP TABLE _orbit_wallet_tx_backup AS
SELECT id,user_id,type,amount_cents,source_type,source_id,description,created_at
FROM wallet_transactions;

CREATE TEMP TABLE _orbit_referral_backup AS
SELECT id,referrer_id,referred_user_id,source_type,source_id,
       amount_paid_cents,commission_percent,commission_cents,
       wallet_transaction_id,created_at
FROM referral_commissions;

CREATE TEMP TABLE _orbit_sequence_backup AS
SELECT name,seq FROM sqlite_sequence
WHERE name IN ('wallet_transactions','referral_commissions');

DROP TABLE referral_commissions;
DROP TABLE wallet_transactions;

CREATE TABLE wallet_transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK(type IN ('credit','debit')),
    amount_cents INTEGER NOT NULL,
    source_type TEXT NOT NULL CHECK(source_type IN (
        'referral_commission',
        'admin_adjustment',
        'redeem_on_purchase',
        'referral_rate_upgrade',
        'research_service_order'
    )),
    source_id INTEGER,
    description TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT INTO wallet_transactions
(id,user_id,type,amount_cents,source_type,source_id,description,created_at)
SELECT id,user_id,type,amount_cents,source_type,source_id,description,created_at
FROM _orbit_wallet_tx_backup;

CREATE TABLE referral_commissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    referrer_id INTEGER NOT NULL,
    referred_user_id INTEGER NOT NULL,
    source_type TEXT NOT NULL,
    source_id TEXT NOT NULL,
    amount_paid_cents INTEGER NOT NULL CHECK(amount_paid_cents > 0),
    commission_percent INTEGER NOT NULL
        CHECK(commission_percent BETWEEN 1 AND 10),
    commission_cents INTEGER NOT NULL CHECK(commission_cents > 0),
    wallet_transaction_id INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY(referrer_id) REFERENCES users(id),
    FOREIGN KEY(referred_user_id) REFERENCES users(id),
    FOREIGN KEY(wallet_transaction_id) REFERENCES wallet_transactions(id),
    UNIQUE(referrer_id,source_type,source_id)
);

INSERT INTO referral_commissions
(id,referrer_id,referred_user_id,source_type,source_id,
 amount_paid_cents,commission_percent,commission_cents,
 wallet_transaction_id,created_at)
SELECT id,referrer_id,referred_user_id,source_type,source_id,
       amount_paid_cents,commission_percent,commission_cents,
       wallet_transaction_id,created_at
FROM _orbit_referral_backup;

CREATE INDEX idx_referral_commissions_referrer
ON referral_commissions(referrer_id);

CREATE INDEX idx_referral_commissions_referred
ON referral_commissions(referred_user_id);

CREATE INDEX idx_wallet_tx_user
ON wallet_transactions(user_id);

UPDATE sqlite_sequence
SET seq=COALESCE(
    (SELECT seq FROM _orbit_sequence_backup
     WHERE name='wallet_transactions'),
    (SELECT MAX(id) FROM wallet_transactions),0
)
WHERE name='wallet_transactions';

INSERT INTO sqlite_sequence(name,seq)
SELECT 'wallet_transactions',
       COALESCE(
         (SELECT seq FROM _orbit_sequence_backup
          WHERE name='wallet_transactions'),
         (SELECT MAX(id) FROM wallet_transactions),0
       )
WHERE NOT EXISTS (
    SELECT 1 FROM sqlite_sequence WHERE name='wallet_transactions'
);

UPDATE sqlite_sequence
SET seq=COALESCE(
    (SELECT seq FROM _orbit_sequence_backup
     WHERE name='referral_commissions'),
    (SELECT MAX(id) FROM referral_commissions),0
)
WHERE name='referral_commissions';

INSERT INTO sqlite_sequence(name,seq)
SELECT 'referral_commissions',
       COALESCE(
         (SELECT seq FROM _orbit_sequence_backup
          WHERE name='referral_commissions'),
         (SELECT MAX(id) FROM referral_commissions),0
       )
WHERE NOT EXISTS (
    SELECT 1 FROM sqlite_sequence WHERE name='referral_commissions'
);

DROP TABLE _orbit_wallet_tx_backup;
DROP TABLE _orbit_referral_backup;
DROP TABLE _orbit_sequence_backup;
