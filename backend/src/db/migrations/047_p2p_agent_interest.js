// fix92: a student who tries an agent with no balance leaves a mark, so the agent sees that customers are waiting.
function up(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS p2p_agent_interest (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      agent_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      day TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(agent_id, user_id, day)
    );
    CREATE INDEX IF NOT EXISTS idx_p2p_agent_interest_agent ON p2p_agent_interest(agent_id, created_at);
  `);
}
module.exports = { up };
