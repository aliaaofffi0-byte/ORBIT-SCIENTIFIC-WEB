
CREATE TABLE IF NOT EXISTS research_dispute_files (
 id INTEGER PRIMARY KEY,
 dispute_id INTEGER NOT NULL REFERENCES research_disputes(id),
 uploaded_by INTEGER NOT NULL REFERENCES users(id),
 file_path TEXT NOT NULL UNIQUE,
 original_name TEXT NOT NULL,
 mime_type TEXT NOT NULL,
 file_size INTEGER NOT NULL CHECK(file_size > 0),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_research_dispute_files_dispute
 ON research_dispute_files(dispute_id);
