'use strict';
// ORBIT_LOGIN_LOCKOUT_V1 (review H1/H13)
// Counts failed attempts in two buckets:
//   - account + IP : 10 failures in 15 minutes  -> blocked for 15 minutes
//   - account alone: 30 failures in 15 minutes  -> blocked for 15 minutes
//     (stops a password guess spread over many IP addresses)
// A success clears both buckets. Table: orbit_login_attempts (migration 036).
const crypto = require('crypto');
const db = require('../db/connection');

const WINDOW = 15 * 60;
const BLOCK = 15 * 60;
const LIMIT_ACCOUNT_IP = 10;
const LIMIT_ACCOUNT = 30;

function bucket(kind, account, ip) {
  return crypto.createHash('sha256')
    .update(JSON.stringify([kind, String(account || '').trim().toLowerCase(), ip == null ? null : String(ip)]))
    .digest('hex');
}
function buckets(kind, account, ip) {
  return [
    { key: bucket(kind, account, ip), limit: LIMIT_ACCOUNT_IP },
    { key: bucket(kind, account, null), limit: LIMIT_ACCOUNT },
  ];
}
const now = () => Math.floor(Date.now() / 1000);

// Seconds until the account may try again, or 0 when it is not blocked.
function blockedFor(kind, account, ip) {
  const t = now();
  let wait = 0;
  for (const b of buckets(kind, account, ip)) {
    const row = db.prepare('SELECT blocked_until FROM orbit_login_attempts WHERE bucket = ?').get(b.key);
    if (row && row.blocked_until > t) wait = Math.max(wait, row.blocked_until - t);
  }
  return wait;
}

function recordFailure(kind, account, ip) {
  const t = now();
  db.transaction(() => {
    for (const b of buckets(kind, account, ip)) {
      const row = db.prepare('SELECT * FROM orbit_login_attempts WHERE bucket = ?').get(b.key);
      if (!row || t - row.window_start >= WINDOW || (row.blocked_until && row.blocked_until <= t)) {
        db.prepare(`INSERT INTO orbit_login_attempts (bucket, attempts, window_start, blocked_until) VALUES (?, 1, ?, 0)
          ON CONFLICT(bucket) DO UPDATE SET attempts = 1, window_start = excluded.window_start, blocked_until = 0`).run(b.key, t);
        continue;
      }
      const attempts = row.attempts + 1;
      db.prepare('UPDATE orbit_login_attempts SET attempts = ?, blocked_until = ? WHERE bucket = ?')
        .run(attempts, attempts >= b.limit ? t + BLOCK : 0, b.key);
    }
  }).immediate();
}

// fix86: failed attempts so far for this account from this address (0 when the window is over).
function failures(kind, account, ip) {
  const row = db.prepare('SELECT attempts, window_start FROM orbit_login_attempts WHERE bucket = ?').get(bucket(kind, account, ip));
  if (!row || now() - row.window_start >= WINDOW) return 0;
  return row.attempts;
}

function clear(kind, account, ip) {
  for (const b of buckets(kind, account, ip)) db.prepare('DELETE FROM orbit_login_attempts WHERE bucket = ?').run(b.key);
}

function tooManyMessage(seconds) {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  return { error: 'too_many_attempts', retryAfterSeconds: seconds, message: `محاولات خاطئة كثيرة على هذا الحساب. حاول مرة أخرى بعد ${minutes} دقيقة.` };
}

module.exports = { blockedFor, recordFailure, failures, clear, tooManyMessage, LIMIT_ACCOUNT_IP, LIMIT_ACCOUNT };
