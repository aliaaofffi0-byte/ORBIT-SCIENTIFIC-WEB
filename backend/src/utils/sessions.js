const db = require('../db/connection');
const { generateToken, hashToken } = require('./crypto');

// fix97: a signed-in student stays signed in. A session ends only when the student signs out,
// or after 30 days with no visit at all. Every visit pushes the 30 days forward (sliding window).
const IDLE_DAYS = 30;
const IDLE_MS = IDLE_DAYS * 24 * 60 * 60 * 1000;
const COOKIE_NAME = 'orbit_session';
// fix112: set beside the session cookie once it is a 30-day cookie. A browser that still holds an older
// browser-only cookie (from before the 30-day rule) has no mark, so its cookie is renewed on its next visit.
const PERSIST_MARK = 'orbit_p';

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
    SET revoked_at = datetime('now'), revoked_reason = 'other_device'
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

  revokeExistingSameTypeSession(userId, userAgent);

  const rawToken = generateToken(32);
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + IDLE_MS).toISOString(); // fix97: always 30 days from the last visit

  db.prepare(`
    INSERT INTO sessions (user_id, token_hash, device_info, ip_address, expires_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(userId, tokenHash, userAgent, req.ip, expiresAt);

  return rawToken;
}

/** Returns the session row (with user_id) if valid, extends expiry (sliding window). Null if invalid/expired. */
function validateAndTouchSession(rawToken) {
  if (!rawToken) return null;
  const tokenHash = hashToken(rawToken);
  const session = db.prepare(`SELECT * FROM sessions WHERE token_hash = ?`).get(tokenHash);
  if (!session) return null;
  if (session.revoked_at) return null;
  const utc = (v) => { const t = String(v || ''); return new Date(/^\d{4}-\d\d-\d\d \d/.test(t) ? t.replace(' ', 'T') + 'Z' : t).getTime(); }; // fix112: SQLite datetime() is UTC
  if (utc(session.expires_at) < Date.now()) return null;
  // fix97: no cap on the total age; only 30 days without any visit ends it.
  // The new expiry is written at most once an hour, so normal browsing does not write on every request.
  const expMs = utc(session.expires_at);
  if (IDLE_MS - (expMs - Date.now()) > 60 * 60 * 1000) {
    db.prepare(`UPDATE sessions SET expires_at = ? WHERE id = ?`).run(new Date(Date.now() + IDLE_MS).toISOString(), session.id);
    session._refreshCookie = true;
  }
  return session;
}

// fix98: why a cookie no longer works ('other_device' when another phone/computer of the same kind signed in)
function revokedReason(rawToken) {
  if (!rawToken) return null;
  try { const r = db.prepare('SELECT revoked_reason FROM sessions WHERE token_hash = ? AND revoked_at IS NOT NULL').get(hashToken(rawToken)); return r ? r.revoked_reason : null; } catch (e) { return null; }
}

function revokeSession(rawToken) {
  const tokenHash = hashToken(rawToken);
  db.prepare(`UPDATE sessions SET revoked_at = datetime('now') WHERE token_hash = ?`).run(tokenHash);
}

function revokeAllSessionsForUser(userId) {
  db.prepare(`UPDATE sessions SET revoked_at = datetime('now') WHERE user_id = ? AND revoked_at IS NULL`).run(userId);
}

// Signs out every other device and keeps the one making the request.
function revokeOtherSessionsForUser(userId, currentRawToken) {
  return db.prepare(`UPDATE sessions SET revoked_at = datetime('now') WHERE user_id = ? AND revoked_at IS NULL AND token_hash != ?`)
    .run(userId, hashToken(String(currentRawToken || ''))).changes;
}

function cookieOptions(remember = true) {
  // fix97: the cookie lives 30 days and is renewed with the session, so closing the browser does not sign out.
  // fix97b: only a new account whose owner unticked "تذكرني" gets a browser-session cookie.
  const o = { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/' };
  if (remember !== false) o.maxAge = IDLE_MS;
  return o;
}

module.exports = {
  PERSIST_MARK,
  COOKIE_NAME,
  createSession,
  validateAndTouchSession,
  revokeSession,
  revokeAllSessionsForUser,
  cookieOptions,
  revokeOtherSessionsForUser,
  revokedReason,
};
