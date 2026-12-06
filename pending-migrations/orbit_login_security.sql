
CREATE TABLE IF NOT EXISTS orbit_login_attempts (
  bucket TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL DEFAULT 0,
  window_start INTEGER NOT NULL,
  blocked_until INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_orbit_login_attempts_expiry
ON orbit_login_attempts(window_start);
