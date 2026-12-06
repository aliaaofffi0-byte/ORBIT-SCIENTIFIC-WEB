
CREATE TABLE IF NOT EXISTS orbit_mfa_recovery_codes (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  used_at TEXT,
  PRIMARY KEY(user_id,code_hash)
);
