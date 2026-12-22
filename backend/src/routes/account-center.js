const express = require('express');
const db = require('../db/connection');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { getActiveMembership } = require('../utils/pricing');
// ORBIT_ACCOUNT_ACTIVE_MEMBERSHIP_REFERRAL_V3

const router = express.Router();

const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { avatarSignatureGuard } = require('../middleware/avatarSignatureGuard');
const { clamavUploadGuard } = require('../middleware/clamavUploadGuard');

// ORBIT_ACCOUNT_AVATAR_UPLOAD_V1
const avatarDir = process.env.AVATAR_UPLOAD_DIR || require('path').join(process.env.PUBLIC_UPLOADS_DIR || '/var/www/html/uploads', 'avatars');
fs.mkdirSync(avatarDir, { recursive: true });

const avatarStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, avatarDir),
  filename: (req, file, cb) => {
    const extMap = {
      'image/jpeg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp'
    };

    const ext = extMap[file.mimetype] || '.jpg';

    cb(
      null,
      `user-${req.user?.id || 'x'}-${Date.now()}-${crypto.randomBytes(5).toString('hex')}${ext}`
    );
  }
});

// fix88: the page shrinks the photo to 512 x 512 (usually under 150 KB) before sending, so 2 MB is
// plenty; one file per request, no other fields.
const rateLimit = require('express-rate-limit');
const rules = require('../utils/signupRules');
const avatarImage = require('../utils/avatarImage');
const avatarLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, max: 10, standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req) => 'avatar:' + (req.user ? req.user.id : req.ip),
  message: { error: 'too_many_uploads', message: 'غيّرت الصورة مرات كثيرة. حاول بعد ساعة.' }
});
const profileLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req) => 'profile:' + (req.user ? req.user.id : req.ip),
  message: { error: 'too_many_requests', message: 'طلبات كثيرة، انتظر قليلًا.' }
});

const avatarUpload = multer({
  storage: avatarStorage,
  limits: {
    fileSize: 2 * 1024 * 1024,
    files: 1,
    fields: 0
  },
  fileFilter: (_req, file, cb) => {
    const allowed = [
      'image/jpeg',
      'image/png',
      'image/webp'
    ];

    if (!allowed.includes(file.mimetype)) {
      return cb(new Error('invalid_avatar_type'));
    }

    cb(null, true);
  }
});

/* -------------------------------------------------------
   Runtime schema is verified centrally; this route never alters it.
------------------------------------------------------- */

/* -------------------------------------------------------
   Current account center data
------------------------------------------------------- */

router.get('/me', requireAuth, (req, res) => {
  const user = db.prepare(`
    SELECT
      id,
      email,
      first_name,
      last_name,
      username,
      phone,
      avatar_url,
      referral_code,
      notify_jobs,
      notify_courses
    FROM users
    WHERE id = ?
  `).get(req.user.id);

  if (!user) {
    return res.status(404).json({
      error: 'account_not_found',
      message: 'الحساب غير موجود'
    });
  }

  const activeMembership =
    getActiveMembership(req.user.id);

  res.json({
    user: {
      ...user,

      // Referral code is an active-membership benefit.
      referral_code:
        activeMembership
          ? user.referral_code
          : null,

      has_active_membership:
        Boolean(activeMembership),

      membership_tier:
        activeMembership
          ? activeMembership.tier_code
          : null,

      notify_jobs: Boolean(user.notify_jobs),
      notify_courses: Boolean(user.notify_courses)
    }
  });
});

/* -------------------------------------------------------
   Profile
------------------------------------------------------- */

router.patch('/profile', requireAuth, profileLimiter, (req, res) => {
  const {
    firstName,
    lastName,
    phone,
    avatarUrl
  } = req.body || {};
  // fix88: the "username" field is gone (nothing on the site used it, and it took any text).
  // Names and phone follow the same rules as sign-up.
  const bad = (error, field, message) => res.status(400).json({ error, field, message });
  let p;
  if (typeof firstName === 'string' && (p = rules.nameProblem(firstName, 'الاسم الأول'))) return bad('invalid_name', 'firstName', p);
  if (typeof lastName === 'string' && (p = rules.nameProblem(lastName, 'اسم العائلة'))) return bad('invalid_name', 'lastName', p);
  let cleanPhone = null;
  if (typeof phone === 'string') {
    const ph = rules.normalizePhone(phone);
    if (ph.error) return bad('invalid_phone', 'phone', ph.error);
    cleanPhone = ph.phone;
  }
  const cleanUsername = null;

  db.prepare(`
    UPDATE users
    SET
      first_name = COALESCE(?, first_name),
      last_name = COALESCE(?, last_name),
      username = COALESCE(?, username),
      phone = COALESCE(?, phone),
      avatar_url = COALESCE(?, avatar_url),
      updated_at = datetime('now')
    WHERE id = ?
  `).run(
    typeof firstName === 'string' ? rules.cleanName(firstName) : null,
    typeof lastName === 'string' ? rules.cleanName(lastName) : null,
    cleanUsername,
    cleanPhone,
    // review M-e: a user can only point to their own uploaded picture (or nothing).
    (typeof avatarUrl === 'string' && new RegExp('^/uploads/avatars/user-' + req.user.id + '-[A-Za-z0-9.-]+$').test(avatarUrl.trim())) ? avatarUrl.trim() : null,
    req.user.id
  );

  res.json({
    success: true,
    message: 'تم تحديث معلومات الحساب'
  });
});


/* -------------------------------------------------------
   Avatar upload
------------------------------------------------------- */

// fix88: a too-big file or an upload error answers with a clear message instead of a crash page.
function avatarUploadStep(req, res, next) {
  avatarUpload.single('avatar')(req, res, (err) => {
    if (!err) return next();
    const msg = err.code === 'LIMIT_FILE_SIZE' ? 'حجم الصورة أكبر من 2 ميغابايت.' : err.message === 'invalid_avatar_type' ? 'نوع الصورة غير مسموح. المسموح: JPG أو PNG أو WebP.' : 'تعذر رفع الصورة.';
    return res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'avatar_too_large' : 'invalid_avatar', message: msg });
  });
}
function avatarCheckStep(req, res, next) {
  if (!req.file) return next();
  let r;
  try { r = avatarImage.checkAndClean(req.file.path, req.file.mimetype); } catch (_) { r = { ok: false, message: 'تعذر فحص الصورة.' }; }
  if (r.ok) return next();
  try { fs.unlinkSync(req.file.path); } catch (_) {}
  return res.status(400).json({ error: 'invalid_avatar_image', message: r.message });
}

router.post(
  '/avatar',
  requireAuth,
  avatarLimiter,
  avatarUploadStep,
  avatarSignatureGuard,
  avatarCheckStep,
  clamavUploadGuard,
  (req, res) => {
    if (!req.file) {
      return res.status(400).json({
        error: 'avatar_required',
        message: 'اختر صورة للحساب'
      });
    }

    const avatarUrl =
      '/uploads/avatars/' + req.file.filename;
    // fix88: the old picture file is removed, so replaced pictures do not pile up on the disk.
    const previous = db.prepare('SELECT avatar_url FROM users WHERE id = ?').get(req.user.id);

    try {
      db.prepare(`
        UPDATE users
        SET
          avatar_url = ?,
          updated_at = datetime('now')
        WHERE id = ?
      `).run(
        avatarUrl,
        req.user.id
      );
    } catch (err) {
      try {
        if (req.file && req.file.path && fs.existsSync(req.file.path)) {
          fs.unlinkSync(req.file.path);
        }
      } catch (_) {}

      console.error('[ORBIT SECURITY] Avatar DB update failed', {
        userId: req.user?.id || null
      });

      return res.status(500).json({
        error: 'avatar_save_failed',
        message: 'تعذر حفظ صورة الحساب.'
      });
    }

    try {
      const old = previous && typeof previous.avatar_url === 'string' ? path.basename(previous.avatar_url) : '';
      if (old && old !== req.file.filename && old.startsWith('user-' + req.user.id + '-')) {
        const oldPath = path.join(avatarDir, old);
        if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
      }
    } catch (_) {}

    return res.json({
      success: true,
      avatarUrl
    });
  }
);

/* ORBIT_ACCOUNT_AVATAR_DELETE_V2 */
router.delete(
  '/avatar',
  requireAuth,
  (req, res) => {

    const row = db.prepare(`
      SELECT avatar_url
      FROM users
      WHERE id = ?
    `).get(req.user.id);

    const previousAvatar =
      row && typeof row.avatar_url === 'string'
        ? row.avatar_url
        : '';

    db.prepare(`
      UPDATE users
      SET
        avatar_url = NULL,
        updated_at = datetime('now')
      WHERE id = ?
    `).run(req.user.id);

    if (previousAvatar.startsWith('/uploads/avatars/')) {
      try {
        const filename = path.basename(previousAvatar);
        // review M-e: only ever delete this user's own file.
        if (!filename.startsWith('user-' + req.user.id + '-')) throw new Error('not_own_avatar');
        const fullPath = path.join(avatarDir, filename);

        if (fs.existsSync(fullPath)) {
          fs.unlinkSync(fullPath);
        }
      } catch (_) {}
    }

    res.json({
      success: true,
      avatarUrl: null,
      message: 'تم حذف صورة الحساب'
    });
  }
);


/* -------------------------------------------------------
   Notification preferences
------------------------------------------------------- */

router.patch('/notifications', requireAuth, (req, res) => {
  const { jobs, courses } = req.body || {};

  db.prepare(`
    UPDATE users
    SET
      notify_jobs = ?,
      notify_courses = ?,
      updated_at = datetime('now')
    WHERE id = ?
  `).run(
    jobs === false ? 0 : 1,
    courses === false ? 0 : 1,
    req.user.id
  );

  res.json({
    success: true,
    notifications: {
      jobs: jobs !== false,
      courses: courses !== false
    }
  });
});

/* -------------------------------------------------------
   Delete-account reason
------------------------------------------------------- */

router.post('/delete-reason', requireAuth, (req, res) => {
  const { reason, other } = req.body || {};

  const allowed = new Set([
    'no_longer_needed',
    'technical_problem',
    'privacy',
    'another_account',
    'other'
  ]);

  if (!allowed.has(reason)) {
    return res.status(400).json({
      error: 'invalid_reason',
      message: 'اختر سببًا صحيحًا'
    });
  }

  db.prepare(`
    UPDATE users
    SET
      pending_delete_reason = ?,
      pending_delete_reason_other = ?,
      updated_at = datetime('now')
    WHERE id = ?
  `).run(
    reason,
    reason === 'other' && typeof other === 'string'
      ? other.trim().slice(0, 500)
      : null,
    req.user.id
  );

  res.json({
    success: true
  });
});

/* -------------------------------------------------------
   Admin — account center overview
------------------------------------------------------- */

router.get('/admin/users', requireAdmin, (req, res) => {
  const users = db.prepare(`
    SELECT
      id,
      email,
      first_name,
      last_name,
      username,
      phone,
      avatar_url,
      status,
      referral_code,
      notify_jobs,
      notify_courses,
      pending_delete_reason,
      pending_delete_reason_other,
      created_at,
      updated_at
    FROM users
    WHERE role != 'admin'
    ORDER BY id DESC
    LIMIT 500
  `).all();

  res.json({
    users: users.map(u => ({
      ...u,
      notify_jobs: Boolean(u.notify_jobs),
      notify_courses: Boolean(u.notify_courses)
    }))
  });
});

module.exports = router;
