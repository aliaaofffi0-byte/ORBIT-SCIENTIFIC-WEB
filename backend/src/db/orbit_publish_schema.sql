PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS orbit_publish_access_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  payment_method TEXT NOT NULL,
  proof_image_url TEXT NOT NULL,
  price_usd_cents INTEGER NOT NULL DEFAULT 500,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','approved','rejected')),
  rejection_reason TEXT,
  reviewed_by INTEGER,
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_publish_access_requests_user
ON orbit_publish_access_requests(user_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS orbit_publish_access (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  request_id INTEGER,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active','revoked','expired')),
  starts_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (request_id) REFERENCES orbit_publish_access_requests(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_publish_access_user_exp
ON orbit_publish_access(user_id, status, expires_at);

CREATE TABLE IF NOT EXISTS orbit_publish_journals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  alternative_title TEXT,
  issn TEXT,
  eissn TEXT,
  publisher TEXT,
  country TEXT,
  scope TEXT,
  subjects TEXT,
  website TEXT,
  language TEXT,
  open_access INTEGER NOT NULL DEFAULT 0,
  apc_usd REAL,
  indexing_json TEXT,
  scopus_active INTEGER NOT NULL DEFAULT 0,
  latest_quartile TEXT,
  latest_year INTEGER,
  source_label TEXT,
  source_url TEXT,
  source_updated_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_publish_journal_issn
ON orbit_publish_journals(issn);

CREATE UNIQUE INDEX IF NOT EXISTS idx_publish_journal_eissn
ON orbit_publish_journals(eissn);

CREATE INDEX IF NOT EXISTS idx_publish_journal_title ON orbit_publish_journals(title);
CREATE INDEX IF NOT EXISTS idx_publish_journal_country ON orbit_publish_journals(country);
CREATE INDEX IF NOT EXISTS idx_publish_journal_quartile ON orbit_publish_journals(latest_quartile);

CREATE TABLE IF NOT EXISTS orbit_publish_journal_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  journal_id INTEGER NOT NULL,
  year INTEGER NOT NULL,
  category TEXT,
  quartile TEXT,
  citescore REAL,
  percentile REAL,
  source_label TEXT,
  source_url TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(journal_id, year, category),
  FOREIGN KEY (journal_id) REFERENCES orbit_publish_journals(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_publish_history_journal_year
ON orbit_publish_journal_history(journal_id, year DESC);

CREATE TABLE IF NOT EXISTS orbit_publish_cases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_code TEXT NOT NULL UNIQUE,
  user_id INTEGER NOT NULL,

  researcher_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  country TEXT,
  university TEXT,
  college TEXT,
  department TEXT,
  academic_degree TEXT,
  orcid TEXT,

  manuscript_title TEXT NOT NULL,
  research_field TEXT,
  specialization TEXT,
  article_type TEXT,
  study_type TEXT,
  preferred_quartile TEXT,
  max_apc_usd REAL,
  target_journal_id INTEGER,
  target_journal_name TEXT,

  prior_submission INTEGER NOT NULL DEFAULT 0,
  prior_journal TEXT,
  prior_manuscript_id TEXT,
  prior_decision TEXT,

  payment_method TEXT NOT NULL,
  proof_image_url TEXT NOT NULL,
  support_price_usd_cents INTEGER NOT NULL DEFAULT 4900,

  status TEXT NOT NULL DEFAULT 'payment_pending'
    CHECK (status IN (
      'payment_pending','preparing','journal_selection','ready_to_submit',
      'submitted','with_editor','under_review','minor_revision','major_revision',
      'resubmitted','accepted','rejected','production','published','closed'
    )),
  payment_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (payment_status IN ('pending','approved','rejected')),
  payment_rejection_reason TEXT,
  reviewed_by INTEGER,
  reviewed_at TEXT,
  activated_at TEXT,

  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (target_journal_id) REFERENCES orbit_publish_journals(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_publish_cases_user
ON orbit_publish_cases(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_publish_cases_status
ON orbit_publish_cases(status, payment_status);

CREATE TABLE IF NOT EXISTS orbit_publish_decisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id INTEGER NOT NULL,
  decision TEXT NOT NULL
    CHECK (decision IN ('accepted','minor_revision','major_revision','rejected','other')),
  decision_date TEXT,
  editor_letter_text TEXT,
  primary_reason TEXT,
  secondary_reasons_json TEXT,
  orbit_review_json TEXT,
  user_notes TEXT,
  reviewed_by INTEGER,
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (case_id) REFERENCES orbit_publish_cases(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_publish_decisions_case
ON orbit_publish_decisions(case_id, created_at DESC);

CREATE TABLE IF NOT EXISTS orbit_publish_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id INTEGER NOT NULL,
  user_id INTEGER,
  event_type TEXT NOT NULL,
  status_from TEXT,
  status_to TEXT,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (case_id) REFERENCES orbit_publish_cases(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_publish_events_case
ON orbit_publish_events(case_id, created_at DESC);


-- ============================================================
-- ORBIT PUBLISH — SAVED JOURNALS 2.5
-- ============================================================

CREATE TABLE IF NOT EXISTS orbit_publish_saved_journals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  journal_id INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),

  UNIQUE(user_id, journal_id),

  FOREIGN KEY (user_id)
    REFERENCES users(id)
    ON DELETE CASCADE,

  FOREIGN KEY (journal_id)
    REFERENCES orbit_publish_journals(id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_publish_saved_journals_user
ON orbit_publish_saved_journals(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_publish_saved_journals_journal
ON orbit_publish_saved_journals(journal_id);

-- ORBIT_PUBLISH_SAVED_JOURNALS_2_5
