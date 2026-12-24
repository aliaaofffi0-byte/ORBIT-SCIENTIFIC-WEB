const db = require('../db/connection');
const { validateAndTouchSession, COOKIE_NAME, PERSIST_MARK, cookieOptions } = require('../utils/sessions');

/** Attaches req.user if a valid session cookie is present. Never blocks the request. */
function adminHosts() {
  return String(process.env.ORBIT_ADMIN_HOSTS || '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
}
/** True when the request came through the admin surface. Without ORBIT_ADMIN_HOSTS (dev/tests) every host counts. */
function adminSurface(req) {
  const hosts = adminHosts();
  if (!hosts.length) return true;
  const host = String(req.get ? (req.get('Host') || '') : '').toLowerCase().replace(/:\d+$/, '');
  const local = host === '127.0.0.1' || host === 'localhost';
  if (!local && !hosts.includes(host)) return false;
  const origin = String(req.get ? (req.get('Origin') || '') : '').trim();
  if (origin) { let oh = ''; try { oh = new URL(origin).hostname.toLowerCase(); } catch (e) { return false; } if (!hosts.includes(oh) && !(local && (oh === '127.0.0.1' || oh === 'localhost'))) return false; }
  return true;
}
function attachUser(req, res, next) {
  const rawToken = req.cookies ? req.cookies[COOKIE_NAME] : null;
  const session = validateAndTouchSession(rawToken);
  if (session) {
    const user = db.prepare(`SELECT id, email, first_name, last_name, role, status, locale, referral_code, totp_enabled, email_verified FROM users WHERE id = ?`).get(session.user_id);
    if (user && user.status === 'active') {
      // orbit-fix70: admin powers only on the admin surface (dashboard). On the public
      // site an admin session acts as a normal user, so no admin request works from there.
      if (user.role === 'admin' && !adminSurface(req)) { user.role = 'user'; req.adminOffSurface = true; }
      req.user = user;
      req.sessionToken = rawToken;
      // fix97: renew the 30-day cookie together with the session (at most once an hour)
      // fix112: also renewed at once when the browser holds an older browser-only cookie (no PERSIST_MARK),
      // so closing the browser never signs anyone out. Only signing out, or 30 days with no visit, ends it.
      const needsPersist = !(req.cookies && req.cookies[PERSIST_MARK]);
      if ((session._refreshCookie || needsPersist) && res && typeof res.cookie === 'function' && !res.headersSent) {
        try { res.cookie(COOKIE_NAME, rawToken, cookieOptions(true)); res.cookie(PERSIST_MARK, '1', cookieOptions(true)); if (req.cookies && req.cookies.orbit_nr) res.clearCookie('orbit_nr', { path: '/' }); } catch (e) {}
      }
    }
  }
  next();
}

/** Blocks the request unless authenticated. Every protected route uses this on the backend
 *  (never relies on the frontend hiding a button). */
function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'unauthenticated', message: 'يجب تسجيل الدخول للمتابعة' });
  }
  next();
}

/** Blocks the request unless the authenticated user is an admin. */
function requireAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'unauthenticated', message: 'يجب تسجيل الدخول للمتابعة' });
  }
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden', message: 'لا تملك صلاحية الوصول لهذا المورد' });
  }
  next();
}


/** Blocks unless the authenticated user is linked to an active instructor. */
function requireInstructor(req, res, next) {
  if (!req.user) {
    return res.status(401).json({
      error: 'unauthenticated',
      message: 'يجب تسجيل الدخول للمتابعة'
    });
  }

  const link = db.prepare(`
    SELECT l.instructor_id, i.name, i.name_en
    FROM instructor_user_links l
    JOIN instructors i ON i.id = l.instructor_id
    WHERE l.user_id = ?
      AND l.status = 'active'
    LIMIT 1
  `).get(req.user.id);

  if (!link) {
    return res.status(403).json({
      error: 'instructor_required',
      message: 'هذا الحساب غير مرتبط بمدرب معتمد'
    });
  }

  req.instructor = link;
  next();
}

module.exports = {
  adminSurface, attachUser, requireAuth, requireAdmin, requireInstructor };

