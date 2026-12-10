const db = require('../db/connection');
const { validateAndTouchSession, COOKIE_NAME } = require('../utils/sessions');

/** Attaches req.user if a valid session cookie is present. Never blocks the request. */
function attachUser(req, res, next) {
  const rawToken = req.cookies ? req.cookies[COOKIE_NAME] : null;
  const session = validateAndTouchSession(rawToken);
  if (session) {
    const user = db.prepare(`SELECT id, email, first_name, last_name, role, status, locale, referral_code, totp_enabled, email_verified FROM users WHERE id = ?`).get(session.user_id);
    if (user && user.status === 'active') {
      req.user = user;
      req.sessionToken = rawToken;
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

module.exports = { attachUser, requireAuth, requireAdmin, requireInstructor };

