CREATE TABLE IF NOT EXISTS orbit_publish_scimago_metrics (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      journal_id INTEGER NOT NULL,
      scimago_source_id TEXT NOT NULL,
      year INTEGER NOT NULL,
      sjr REAL,
      h_index INTEGER,
      best_quartile TEXT,
      coverage TEXT,
      categories_json TEXT,
      areas_json TEXT,
      area_quartiles_json TEXT,
      category_quartiles_json TEXT,
      source_label TEXT NOT NULL DEFAULT 'SCImago SJR',
      source_url TEXT NOT NULL DEFAULT 'https://www.scimagojr.com/',
      imported_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(journal_id, year),
      UNIQUE(scimago_source_id, year),
      FOREIGN KEY(journal_id)
        REFERENCES orbit_publish_journals(id)
        ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_publish_scimago_metrics_year
      ON orbit_publish_scimago_metrics(year);

    CREATE INDEX IF NOT EXISTS idx_publish_scimago_metrics_quartile
      ON orbit_publish_scimago_metrics(best_quartile);

    CREATE INDEX IF NOT EXISTS idx_publish_scimago_metrics_sourceid
      ON orbit_publish_scimago_metrics(scimago_source_id);
