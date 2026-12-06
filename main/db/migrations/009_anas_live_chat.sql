ALTER TABLE anas_conversations ADD COLUMN customer_token TEXT;
ALTER TABLE anas_conversations ADD COLUMN telegram_notified_at TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_anas_customer_token ON anas_conversations(customer_token);
