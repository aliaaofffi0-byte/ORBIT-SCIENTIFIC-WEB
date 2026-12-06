-- ==========================================================
-- ORBIT GOOGLE PLAY BASE PLANS V1
--
-- Google Play model:
--   subscription product = tier
--   base plan            = billing cycle
--
-- Example:
--   orbit_membership_bronze
--       monthly
--       annual
-- ==========================================================

ALTER TABLE google_play_transactions
ADD COLUMN base_plan_id TEXT;

CREATE TABLE google_play_subscription_plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,

  product_id TEXT NOT NULL,

  base_plan_id TEXT NOT NULL,

  tier_id INTEGER NOT NULL
    REFERENCES membership_tiers(id),

  tier_code TEXT NOT NULL,

  billing_cycle TEXT NOT NULL
    CHECK (
      billing_cycle IN (
        'monthly',
        'annual'
      )
    ),

  active INTEGER NOT NULL DEFAULT 1
    CHECK (active IN (0,1)),

  created_at TEXT NOT NULL DEFAULT
    (datetime('now')),

  updated_at TEXT NOT NULL DEFAULT
    (datetime('now')),

  UNIQUE(product_id, base_plan_id)
);

CREATE INDEX idx_google_play_subscription_plans_product
ON google_play_subscription_plans(product_id);

CREATE INDEX idx_google_play_subscription_plans_tier
ON google_play_subscription_plans(tier_id);

-- ----------------------------------------------------------
-- BRONZE
-- ----------------------------------------------------------

INSERT INTO google_play_subscription_plans (
  product_id,
  base_plan_id,
  tier_id,
  tier_code,
  billing_cycle
)
SELECT
  'orbit_membership_bronze',
  'monthly',
  id,
  code,
  'monthly'
FROM membership_tiers
WHERE code = 'bronze';

INSERT INTO google_play_subscription_plans (
  product_id,
  base_plan_id,
  tier_id,
  tier_code,
  billing_cycle
)
SELECT
  'orbit_membership_bronze',
  'annual',
  id,
  code,
  'annual'
FROM membership_tiers
WHERE code = 'bronze';

-- ----------------------------------------------------------
-- GOLD
-- ----------------------------------------------------------

INSERT INTO google_play_subscription_plans (
  product_id,
  base_plan_id,
  tier_id,
  tier_code,
  billing_cycle
)
SELECT
  'orbit_membership_gold',
  'monthly',
  id,
  code,
  'monthly'
FROM membership_tiers
WHERE code = 'gold';

INSERT INTO google_play_subscription_plans (
  product_id,
  base_plan_id,
  tier_id,
  tier_code,
  billing_cycle
)
SELECT
  'orbit_membership_gold',
  'annual',
  id,
  code,
  'annual'
FROM membership_tiers
WHERE code = 'gold';

-- ----------------------------------------------------------
-- DIAMOND
-- ----------------------------------------------------------

INSERT INTO google_play_subscription_plans (
  product_id,
  base_plan_id,
  tier_id,
  tier_code,
  billing_cycle
)
SELECT
  'orbit_membership_diamond',
  'monthly',
  id,
  code,
  'monthly'
FROM membership_tiers
WHERE code = 'diamond';

INSERT INTO google_play_subscription_plans (
  product_id,
  base_plan_id,
  tier_id,
  tier_code,
  billing_cycle
)
SELECT
  'orbit_membership_diamond',
  'annual',
  id,
  code,
  'annual'
FROM membership_tiers
WHERE code = 'diamond';

