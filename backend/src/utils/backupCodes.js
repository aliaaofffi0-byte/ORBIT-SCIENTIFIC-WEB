'use strict';
// ORBIT_PRINTED_RECOVERY_CODES_V1 (review H1/H13)
// Ten one-time codes like 7KQM-3XRP, shown once when 2FA is turned on (or renewed),
// to print or write down. Only their hashes are stored. Each one can replace the
// 6-digit code from the app once. They never travel by e-mail.
const crypto = require('crypto');
const db = require('../db/connection');
const { hashToken } = require('./crypto');

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I
const COUNT = 10;
const PATTERN = /^[A-Z2-9]{4}-?[A-Z2-9]{4}$/;

function normalize(code) {
  const c = String(code || '').trim().toUpperCase().replace(/\s+/g, '');
  if (!PATTERN.test(c)) return null;
  return c.replace('-', '').replace(/^(.{4})(.{4})$/, '$1-$2');
}
function looksLikeBackupCode(code) { return normalize(code) !== null; }

function randomCode() {
  let s = '';
  for (let i = 0; i < 8; i++) s += ALPHABET[crypto.randomInt(ALPHABET.length)];
  return s.slice(0, 4) + '-' + s.slice(4);
}

// Replaces any old codes with ten new ones and returns them (the only time they exist in clear).
function generate(userId) {
  const codes = [];
  while (codes.length < COUNT) { const c = randomCode(); if (!codes.includes(c)) codes.push(c); }
  db.transaction(() => {
    db.prepare('DELETE FROM totp_backup_codes WHERE user_id = ?').run(userId);
    const ins = db.prepare('INSERT INTO totp_backup_codes (user_id, code_hash) VALUES (?, ?)');
    for (const c of codes) ins.run(userId, hashToken(c));
  })();
  return codes;
}

// Uses one code. True only once per code, even with parallel requests.
function consume(userId, code) {
  const c = normalize(code);
  if (!c) return false;
  return db.prepare("UPDATE totp_backup_codes SET used_at = datetime('now') WHERE user_id = ? AND code_hash = ? AND used_at IS NULL")
    .run(userId, hashToken(c)).changes === 1;
}

function remaining(userId) {
  return db.prepare('SELECT COUNT(*) c FROM totp_backup_codes WHERE user_id = ? AND used_at IS NULL').get(userId).c;
}

function clear(userId) { db.prepare('DELETE FROM totp_backup_codes WHERE user_id = ?').run(userId); }

module.exports = { generate, consume, remaining, clear, looksLikeBackupCode, normalize };
