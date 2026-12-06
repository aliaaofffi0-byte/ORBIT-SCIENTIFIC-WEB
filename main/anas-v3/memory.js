'use strict';
const db = require('../db/connection');

function loadMemory(userId) {
  if (!userId) return '';
  const rows = db.prepare('SELECT memory_key, memory_value FROM anas_v3_memory WHERE user_id=? ORDER BY updated_at DESC LIMIT 30').all(userId);
  return rows.map(r => `${r.memory_key}: ${r.memory_value}`).join('\n');
}

function learnMemory(userId, text) {
  if (!userId) return;
  const rules = [
    ['name', /(?:اسمي|اني اسمي|أنا اسمي|my name is)\s+([^،.!؟\n]{2,50})/i],
    ['specialty', /(?:اختصاصي|تخصصي|اختصاصي هو|my specialty is)\s+([^،.!؟\n]{2,90})/i],
    ['university', /(?:جامعتي|ادرس في|أدرس في|my university is|I study at)\s+([^،.!؟\n]{2,120})/i],
    ['degree', /(?:اني طالب|أنا طالب|مرحلتي|degree is)\s+([^،.!؟\n]{2,70})/i]
  ];
  const stmt = db.prepare(`INSERT INTO anas_v3_memory(user_id,memory_key,memory_value,updated_at)
    VALUES(?,?,?,datetime('now')) ON CONFLICT(user_id,memory_key)
    DO UPDATE SET memory_value=excluded.memory_value,updated_at=datetime('now')`);
  for (const [key, regex] of rules) {
    const m = String(text).match(regex);
    if (m && m[1]) stmt.run(userId, key, m[1].trim());
  }
}
module.exports = { loadMemory, learnMemory };
