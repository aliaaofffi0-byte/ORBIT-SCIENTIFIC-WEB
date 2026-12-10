ALTER TABLE anas_conversations ADD COLUMN title TEXT;
ALTER TABLE anas_conversations ADD COLUMN archived INTEGER NOT NULL DEFAULT 0;
ALTER TABLE anas_conversations ADD COLUMN model_name TEXT;
ALTER TABLE anas_conversations ADD COLUMN last_response_id TEXT;

CREATE TABLE IF NOT EXISTS anas_user_memory (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  memory_key TEXT NOT NULL,
  memory_value TEXT NOT NULL,
  confidence REAL NOT NULL DEFAULT 1,
  source_conversation_id INTEGER REFERENCES anas_conversations(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, memory_key)
);

CREATE TABLE IF NOT EXISTS anas_feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  message_id INTEGER NOT NULL REFERENCES anas_messages(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  rating INTEGER NOT NULL CHECK(rating IN (-1,1)),
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(message_id, user_id)
);

CREATE TABLE IF NOT EXISTS anas_usage (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  conversation_id INTEGER REFERENCES anas_conversations(id) ON DELETE SET NULL,
  model TEXT,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  used_web INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_anas_memory_user ON anas_user_memory(user_id);
CREATE INDEX IF NOT EXISTS idx_anas_feedback_message ON anas_feedback(message_id);
CREATE INDEX IF NOT EXISTS idx_anas_usage_user_created ON anas_usage(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_anas_conversations_user_updated ON anas_conversations(user_id, updated_at);
