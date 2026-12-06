const db = require('../db/connection');
const { generateToken, hashToken } = require('./crypto');

const INACTIVITY_MINUTES = parseInt(process.env.SESSION_INACTIVITY_MINUTES || '60', 10);
const COOKIE_NAME = 'orbit_session';

// ORBIT_DEVICE_SESSION_LIMIT_V1
// Student accounts: maximum 1 mobile session + 1 computer session.
// Admin accounts are intentionally exempt.

function deviceType(userAgent = '') {
  const ua = String(userAgent).toLowerCase();

  return /android|iphone|ipad|ipod|mobile|windows phone|blackberry|opera mini/.test(ua)
    ? 'mobile'
    : 'computer';
}

function revokeExistingSameTypeSession(userId, currentUserAgent) {
  const user = db.prepare(
    'SELECT role FROM users WHERE id = ?'
  ).get(userId);

  // Do not restrict administrators.
  if (!user || user.role === 'admin') return;

  const wantedType = deviceType(currentUserAgent);

  const active = db.prepare(`
    SELECT id, device_info
    FROM sessions
    WHERE user_id = ?
      AND revoked_at IS NULL
      AND datetime(expires_at) > datetime('now')
  `).all(userId);

  const revoke = db.prepare(`
    UPDATE sessions
    SET revoked_at = datetime('now')
    WHERE id = ?
      AND revoked_at IS NULL
  `);

  let replacedCount = 0;

  const tx = db.transaction(() => {
    for (const session of active) {
      if (deviceType(session.device_info) === wantedType) {
        revoke.run(session.id);
        replacedCount++;
      }
    }
  });

  tx();

  // ORBIT_SESSION_SECURITY_EVENTS_V1
  if (replacedCount > 0) {
    try {
      db.prepare(`
        INSERT INTO lms_security_events(
          user_id,
          event_type,
          lecture_id,
          ip_address,
          user_agent,
          metadata_json,
          created_at
        )
        VALUES (?, ?, NULL, ?, ?, ?, datetime('now'))
      `).run(
        userId,
        'device_session_replaced',
        null,
        String(currentUserAgent || '').slice(0,255),
        JSON.stringify({
          device_type: wantedType,
          replaced_sessions: replacedCount
        })
      );
    } catch (_) {}
  }
}


function createSession(userId, req, rememberMe = false) {
  const userAgent = (req.headers['user-agent'] || '').slice(0, 255);

  return db.transaction(() => {
  revokeExistingSameTypeSession(userId, userAgent);

  const rawToken = generateToken(32);
  const tokenHash = hashToken(rawToken);
  const sessionMinutes = rememberMe ? 30 * 24 * 60 : INACTIVITY_MINUTES;
  const expiresAt = new Date(Date.now() + sessionMinutes * 60 * 1000).toISOString();

  db.prepare(`
    INSERT INTO sessions (user_id, token_hash, device_info, ip_address, expires_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(userId, tokenHash, userAgent, req.ip, expiresAt);

  return rawToken;
  }).immediate();
}

/** Returns the session row (with user_id) if valid, extends expiry (sliding window). Null if invalid/expired. */
function validateAndTouchSession(rawToken) {
  if (typeof rawToken !== 'string' ||
      rawToken.length < 32 ||
      rawToken.length > 256) return null;
  const tokenHash = hashToken(rawToken);
  const session = db.prepare(`SELECT * FROM sessions WHERE token_hash = ?`).get(tokenHash);
  if (!session) return null;
  if (session.revoked_at) return null;
  const expiry = Date.parse(session.expires_at);
  if (!Number.isFinite(expiry) || expiry <= Date.now()) return null;

  const remainingMs = new Date(session.expires_at).getTime() - Date.now();
  const rememberedSession = remainingMs > (INACTIVITY_MINUTES + 5) * 60 * 1000;
  const extensionMinutes = rememberedSession ? 30 * 24 * 60 : INACTIVITY_MINUTES;
  const newExpiry = new Date(Date.now() + extensionMinutes * 60 * 1000).toISOString();
  db.prepare(`UPDATE sessions SET expires_at = ? WHERE id = ?`).run(newExpiry, session.id);
  return session;
}

function revokeSession(rawToken) {
  const tokenHash = hashToken(rawToken);
  db.prepare(`UPDATE sessions SET revoked_at = datetime('now') WHERE token_hash = ?`).run(tokenHash);
}

function revokeAllSessionsForUser(userId) {
  db.prepare(`UPDATE sessions SET revoked_at = datetime('now') WHERE user_id = ? AND revoked_at IS NULL`).run(userId);
}

function cookieOptions(rememberMe = false) {
  const options = {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
  };

  if (rememberMe) {
    options.maxAge = 30 * 24 * 60 * 60 * 1000;
  }

  return options;
}

module.exports = {
  COOKIE_NAME,
  createSession,
  validateAndTouchSession,
  revokeSession,
  revokeAllSessionsForUser,
  cookieOptions,
};
