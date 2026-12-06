CREATE TABLE IF NOT EXISTS totp_used_steps (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  secret_fingerprint TEXT NOT NULL,
  time_step INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_id, secret_fingerprint, time_step)
);

CREATE INDEX IF NOT EXISTS idx_totp_used_steps_user
ON totp_used_steps(user_id);

CREATE INDEX IF NOT EXISTS idx_totp_used_steps_time_step
ON totp_used_steps(time_step);
