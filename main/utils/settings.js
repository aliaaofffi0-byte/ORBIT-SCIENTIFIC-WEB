const db = require('../db/connection');

const DEFAULTS = {
  free_preview_seconds: '600',
  competition_trigger_step: '2',       // opens a new competition every N active subscriptions
  competition_time_limit_seconds: '600',
  referral_validity_days: '365',
  platform_name: 'Orbit',
};

function getSetting(key) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  if (row) return row.value;
  return DEFAULTS[key] !== undefined ? DEFAULTS[key] : null;
}

function getSettingInt(key) {
  const v = getSetting(key);
  return v === null ? null : parseInt(v, 10);
}

function setSetting(key, value) {
  db.prepare(`
    INSERT INTO settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
  `).run(key, String(value));
}

module.exports = { getSetting, getSettingInt, setSetting, DEFAULTS };
