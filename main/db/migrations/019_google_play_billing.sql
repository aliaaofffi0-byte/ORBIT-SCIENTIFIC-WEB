-- ==========================================================
-- ORBIT GOOGLE PLAY BILLING V1
-- Durable server-side purchase ledger.
-- Does NOT alter Apple IAP, ZainCash, manual payments,
-- wallet, referrals, or Research Experts.
-- ==========================================================

CREATE TABLE google_play_transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,

  purchase_token TEXT NOT NULL UNIQUE,

  order_id TEXT,

  user_id INTEGER NOT NULL
    REFERENCES users(id) ON DELETE CASCADE,

  product_id TEXT NOT NULL,

  product_type TEXT NOT NULL
    CHECK (
      product_type IN (
        'inapp',
        'subs'
      )
    ),

  entitlement_type TEXT NOT NULL
    CHECK (
      entitlement_type IN (
        'course',
        'membership'
      )
    ),

  course_id INTEGER
    REFERENCES courses(id),

  tier_id INTEGER
    REFERENCES membership_tiers(id),

  tier_code TEXT,

  billing_cycle TEXT
    CHECK (
      billing_cycle IS NULL OR
      billing_cycle IN (
        'monthly',
        'annual'
      )
    ),

  package_name TEXT NOT NULL DEFAULT
    'com.orbitiraq.orbitscientific',

  purchase_state TEXT NOT NULL DEFAULT
    'verified'
    CHECK (
      purchase_state IN (
        'pending',
        'verified',
        'cancelled',
        'refunded',
        'revoked'
      )
    ),

  acknowledgement_state TEXT NOT NULL DEFAULT
    'pending'
    CHECK (
      acknowledgement_state IN (
        'pending',
        'acknowledged',
        'not_required',
        'failed'
      )
    ),

  purchase_time TEXT,

  expiry_time TEXT,

  google_order_id TEXT,

  raw_response_json TEXT,

  verified_at TEXT NOT NULL DEFAULT
    (datetime('now')),

  acknowledged_at TEXT,

  created_at TEXT NOT NULL DEFAULT
    (datetime('now')),

  updated_at TEXT NOT NULL DEFAULT
    (datetime('now')),

  CHECK (
    (
      entitlement_type = 'course'
      AND course_id IS NOT NULL
      AND tier_id IS NULL
      AND tier_code IS NULL
      AND billing_cycle IS NULL
    )
    OR
    (
      entitlement_type = 'membership'
      AND course_id IS NULL
      AND tier_id IS NOT NULL
      AND tier_code IS NOT NULL
      AND billing_cycle IS NOT NULL
    )
  )
);

CREATE INDEX idx_google_play_transactions_user
ON google_play_transactions(user_id);

CREATE INDEX idx_google_play_transactions_product
ON google_play_transactions(product_id);

CREATE INDEX idx_google_play_transactions_order
ON google_play_transactions(order_id);

CREATE INDEX idx_google_play_transactions_state
ON google_play_transactions(purchase_state);

CREATE INDEX idx_google_play_transactions_course
ON google_play_transactions(course_id);

CREATE INDEX idx_google_play_transactions_tier
ON google_play_transactions(tier_id);

CREATE TABLE google_play_product_map (
  id INTEGER PRIMARY KEY AUTOINCREMENT,

  product_id TEXT NOT NULL UNIQUE,

  product_type TEXT NOT NULL
    CHECK (
      product_type IN (
        'inapp',
        'subs'
      )
    ),

  entitlement_type TEXT NOT NULL
    CHECK (
      entitlement_type IN (
        'course',
        'membership'
      )
    ),

  course_id INTEGER
    REFERENCES courses(id),

  tier_id INTEGER
    REFERENCES membership_tiers(id),

  tier_code TEXT,

  billing_cycle TEXT
    CHECK (
      billing_cycle IS NULL OR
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

  CHECK (
    (
      entitlement_type = 'course'
      AND product_type = 'inapp'
      AND course_id IS NOT NULL
      AND tier_id IS NULL
      AND tier_code IS NULL
      AND billing_cycle IS NULL
    )
    OR
    (
      entitlement_type = 'membership'
      AND product_type = 'subs'
      AND course_id IS NULL
      AND tier_id IS NOT NULL
      AND tier_code IS NOT NULL
      AND billing_cycle IS NOT NULL
    )
  )
);

CREATE INDEX idx_google_play_product_map_course
ON google_play_product_map(course_id);

CREATE INDEX idx_google_play_product_map_tier
ON google_play_product_map(tier_id);

-- ----------------------------------------------------------
-- CURRENT ACTIVE PAID COURSES
-- ----------------------------------------------------------

INSERT INTO google_play_product_map (
  product_id,
  product_type,
  entitlement_type,
  course_id
)
SELECT
  'orbit_course_histopathology_theoretical',
  'inapp',
  'course',
  id
FROM courses
WHERE slug = 'histopathology-theoretical'
  AND status = 'active';

INSERT INTO google_play_product_map (
  product_id,
  product_type,
  entitlement_type,
  course_id
)
SELECT
  'orbit_course_bioinformatics_beginner',
  'inapp',
  'course',
  id
FROM courses
WHERE slug = 'bioinformatics-beginner'
  AND status = 'active';

INSERT INTO google_play_product_map (
  product_id,
  product_type,
  entitlement_type,
  course_id
)
SELECT
  'orbit_course_ai_digital_marketing_startups',
  'inapp',
  'course',
  id
FROM courses
WHERE slug = 'ai-digital-marketing-startups'
  AND status = 'active';

-- ----------------------------------------------------------
-- MEMBERSHIPS
--
-- One Google Play subscription product per tier.
-- Monthly / annual are represented as base plans.
-- The product map keeps billing-cycle rows independently
-- for server-side entitlement mapping.
-- ----------------------------------------------------------

INSERT INTO google_play_product_map (
  product_id,
  product_type,
  entitlement_type,
  tier_id,
  tier_code,
  billing_cycle
)
SELECT
  'orbit_membership_bronze',
  'subs',
  'membership',
  id,
  code,
  'monthly'
FROM membership_tiers
WHERE code = 'bronze';

INSERT INTO google_play_product_map (
  product_id,
  product_type,
  entitlement_type,
  tier_id,
  tier_code,
  billing_cycle
)
SELECT
  'orbit_membership_gold',
  'subs',
  'membership',
  id,
  code,
  'monthly'
FROM membership_tiers
WHERE code = 'gold';

INSERT INTO google_play_product_map (
  product_id,
  product_type,
  entitlement_type,
  tier_id,
  tier_code,
  billing_cycle
)
SELECT
  'orbit_membership_diamond',
  'subs',
  'membership',
  id,
  code,
  'monthly'
FROM membership_tiers
WHERE code = 'diamond';

