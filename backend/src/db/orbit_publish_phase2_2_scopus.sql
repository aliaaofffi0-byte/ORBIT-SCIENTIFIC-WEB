CREATE TABLE IF NOT EXISTS orbit_publish_scopus_pending_titles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  issn TEXT,
  eissn TEXT,
  acceptance_date TEXT,
  publisher TEXT,
  snapshot_date TEXT NOT NULL,
  source_url TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(title,issn,eissn,snapshot_date)
);

CREATE INDEX IF NOT EXISTS idx_publish_scopus_pending_title
ON orbit_publish_scopus_pending_titles(title);

CREATE TABLE IF NOT EXISTS orbit_publish_scopus_discontinued (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  scopus_source_id TEXT,
  title TEXT NOT NULL,
  issn TEXT,
  eissn TEXT,
  publisher TEXT,
  change_type TEXT,
  final_year INTEGER,
  final_volume TEXT,
  final_issue TEXT,
  final_pages TEXT,
  snapshot_date TEXT NOT NULL,
  source_url TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(scopus_source_id,snapshot_date)
);

CREATE INDEX IF NOT EXISTS idx_publish_scopus_discontinued_title
ON orbit_publish_scopus_discontinued(title);
