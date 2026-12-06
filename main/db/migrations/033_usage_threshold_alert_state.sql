ALTER TABLE operational_service_monitors
ADD COLUMN threshold_alert_active INTEGER NOT NULL DEFAULT 0
CHECK (threshold_alert_active IN (0, 1));
