'use strict';

const crypto = require('crypto');
const speakeasy = require('speakeasy');
const db = require('../db/connection');

const STEP_SECONDS = 30;

function consumeTotpCode({ userId, secret, token }) {
  if (!userId || !secret || !/^\d{6}$/.test(String(token || ''))) {
    return false;
  }

  const now = Math.floor(Date.now() / 1000);

  const result = speakeasy.totp.verifyDelta({
    secret,
    encoding: 'base32',
    token: String(token),
    time: now,
    step: STEP_SECONDS,
    window: 1
  });

  if (!result || !Number.isInteger(result.delta)) return false;

  const acceptedStep = Math.floor(now / STEP_SECONDS) + result.delta;
  const secretFingerprint = crypto
    .createHash('sha256')
    .update(String(secret))
    .digest('hex');

  // UNIQUE constraint makes consumption atomic across concurrent requests.
  const inserted = db.prepare(`
    INSERT OR IGNORE INTO totp_used_steps
      (user_id, secret_fingerprint, time_step)
    VALUES (?, ?, ?)
  `).run(userId, secretFingerprint, acceptedStep);

  return inserted.changes === 1;
}

module.exports = { consumeTotpCode };
