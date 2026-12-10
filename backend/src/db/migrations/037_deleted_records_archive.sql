-- Review H7: deleted lessons are archived (row + dependent rows as JSON) before removal,
-- so an admin mistake can be restored by hand. Written by src/utils/lessonArchive.js.
CREATE TABLE IF NOT EXISTS orbit_deleted_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entity TEXT NOT NULL,
  entity_id INTEGER NOT NULL,
  data TEXT NOT NULL,
  deleted_by INTEGER,
  deleted_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_orbit_deleted_records_entity ON orbit_deleted_records(entity, entity_id);
