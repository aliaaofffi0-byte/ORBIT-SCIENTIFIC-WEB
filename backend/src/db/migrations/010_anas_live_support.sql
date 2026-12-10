ALTER TABLE anas_conversations ADD COLUMN guest_token_hash TEXT;
ALTER TABLE anas_conversations ADD COLUMN last_customer_message_at TEXT;
ALTER TABLE anas_conversations ADD COLUMN last_staff_message_at TEXT;
ALTER TABLE anas_conversations ADD COLUMN closed_at TEXT;
CREATE INDEX IF NOT EXISTS idx_anas_guest_token_hash ON anas_conversations(guest_token_hash);
CREATE INDEX IF NOT EXISTS idx_anas_updated_at ON anas_conversations(updated_at);
