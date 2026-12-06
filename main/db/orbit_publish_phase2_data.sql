PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS orbit_publish_sync_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'running'
    CHECK (status IN ('running','success','failed')),
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  finished_at TEXT,
  processed INTEGER NOT NULL DEFAULT 0,
  inserted INTEGER NOT NULL DEFAULT 0,
  updated INTEGER NOT NULL DEFAULT 0,
  skipped INTEGER NOT NULL DEFAULT 0,
  message TEXT
);

CREATE INDEX IF NOT EXISTS idx_publish_sync_runs_source
ON orbit_publish_sync_runs(source_key, started_at DESC);

CREATE TABLE IF NOT EXISTS orbit_publish_source_registry (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_key TEXT NOT NULL UNIQUE,
  source_name TEXT NOT NULL,
  source_url TEXT,
  data_kind TEXT NOT NULL,
  licensing_note TEXT,
  enabled INTEGER NOT NULL DEFAULT 1,
  last_success_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT INTO orbit_publish_source_registry
(source_key,source_name,source_url,data_kind,licensing_note,enabled)
VALUES
('doaj','Directory of Open Access Journals','https://doaj.org/','open_access_metadata','Journal metadata available under CC0; use DOAJ attribution in Orbit UI.',1)
ON CONFLICT(source_key) DO NOTHING;

INSERT INTO orbit_publish_source_registry
(source_key,source_name,source_url,data_kind,licensing_note,enabled)
VALUES
('crossref','Crossref','https://www.crossref.org/','doi_and_bibliographic_metadata','Crossref REST metadata is broadly reusable; production access should use polite identification and caching.',1)
ON CONFLICT(source_key) DO NOTHING;

INSERT INTO orbit_publish_source_registry
(source_key,source_name,source_url,data_kind,licensing_note,enabled)
VALUES
('scimago_sjr','SCImago Journal & Country Rank','https://www.scimagojr.com/','quartile_sjr','Use with explicit SCImago attribution. SJR quartile is not labeled as an official Scopus CiteScore quartile.',1)
ON CONFLICT(source_key) DO NOTHING;

INSERT INTO orbit_publish_source_registry
(source_key,source_name,source_url,data_kind,licensing_note,enabled)
VALUES
('scopus_official','Scopus / Elsevier','https://dev.elsevier.com/','official_scopus_metadata','Commercial use requires appropriate Elsevier API/data license or a permitted licensed export.',1)
ON CONFLICT(source_key) DO NOTHING;

INSERT INTO orbit_publish_source_registry
(source_key,source_name,source_url,data_kind,licensing_note,enabled)
VALUES
('iraq_local','Iraqi Academic Scientific Journals / MoHESR','https://mohesr.gov.iq/','local_journal_directory','Curated local journal records should retain the official source URL and verification date.',1)
ON CONFLICT(source_key) DO NOTHING;
