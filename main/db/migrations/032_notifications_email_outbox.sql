-- ORBIT 032: email notification outbox and operational service monitors.

CREATE TABLE operational_service_monitors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  service_key TEXT NOT NULL UNIQUE,
  service_name TEXT NOT NULL,
  provider TEXT,
  monitor_type TEXT NOT NULL
    CHECK (monitor_type IN ('fixed_expiry','usage_threshold')),
  expires_at TEXT,
  threshold_value REAL,
  current_value REAL,
  threshold_operator TEXT
    CHECK (threshold_operator IN ('gte','lte')),
  metric_unit TEXT,
  billing_url TEXT,
  source_mode TEXT NOT NULL DEFAULT 'manual'
    CHECK (source_mode IN ('manual','api')),
  verified_at TEXT,
  enabled INTEGER NOT NULL DEFAULT 1
    CHECK (enabled IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (
    (monitor_type = 'fixed_expiry' AND expires_at IS NOT NULL)
    OR
    (monitor_type = 'usage_threshold'
      AND threshold_value IS NOT NULL
      AND threshold_operator IS NOT NULL)
  )
);

CREATE INDEX idx_operational_monitors_enabled
ON operational_service_monitors(enabled, monitor_type);

CREATE TABLE notification_outbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  notification_type TEXT NOT NULL
    CHECK (notification_type IN (
      'membership_expiry',
      'admin_service_expiry',
      'admin_usage_threshold'
    )),
  recipient TEXT NOT NULL,
  subject TEXT NOT NULL,
  html_body TEXT NOT NULL,
  dedupe_key TEXT NOT NULL UNIQUE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  membership_id INTEGER REFERENCES user_memberships(id) ON DELETE SET NULL,
  service_id INTEGER REFERENCES operational_service_monitors(id)
    ON DELETE SET NULL,
  expiry_snapshot TEXT,
  days_before INTEGER,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN (
      'pending','sending','sent','failed','cancelled'
    )),
  attempt_count INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  next_attempt_at TEXT,
  locked_until TEXT,
  last_error TEXT,
  sent_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_notification_outbox_due
ON notification_outbox(status, next_attempt_at);

CREATE INDEX idx_notification_outbox_membership
ON notification_outbox(membership_id, expiry_snapshot);

CREATE INDEX idx_notification_outbox_service
ON notification_outbox(service_id, status);
