-- Binance-style feedback: after a completed P2P order the buyer rates the agent (positive or negative, short comment).
CREATE TABLE IF NOT EXISTS p2p_feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL UNIQUE REFERENCES p2p_orders(id),
  agent_id INTEGER NOT NULL REFERENCES p2p_agents(id),
  buyer_id INTEGER NOT NULL REFERENCES users(id),
  positive INTEGER NOT NULL CHECK (positive IN (0,1)),
  comment TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_p2p_feedback_agent ON p2p_feedback(agent_id, created_at);
