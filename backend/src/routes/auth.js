const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const passwordHasher = require('../utils/passwordHasher'); // fix88: hashing off the main thread
const rateLimit = require('express-rate-limit');
const speakeasy = require('speakeasy');
const { consumeTotpCode } = require('../utils/totpReplay');
const qrcode = require('qrcode');
const db = require('../db/connection');
const { requireAuth } = require('../middleware/auth');
const sessions = require('../utils/sessions');
const { createSession, revokeSession, revokeAllSessionsForUser, revokeOtherSessionsForUser, cookieOptions, COOKIE_NAME } = sessions;
const { generateToken, hashToken, generateReferralCode } = require('../utils/crypto');
const { logAction } = require('../utils/audit');
const { sendMail } = require('../utils/mailer');
const { sendWelcomeWhatsApp } = require('../utils/whatsapp');
const { getSettingInt } = require('../utils/settings');

const router = express.Router();
const loginSecurity = require('../utils/loginSecurity');
const backupCodes = require('../utils/backupCodes');
// ORBIT_AUTH_NO_STORE_V1 (review H13): auth answers (sessions, codes, QR secrets) are never cached.
router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); res.set('Pragma', 'no-cache'); next(); });
function orbitSafeEqual(a, b) {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
const ORBIT_DUMMY_HASH = bcrypt.hashSync('orbit-dummy-password-for-timing', 12); // ORBIT_LOGIN_NO_ENUMERATION_V1

// ORBIT_LOGIN_ALIASES_V1 — second login email for the same account + 2FA recovery code by email
function orbitFindUserByEmail(email) {
  const e = String(email || '').trim().toLowerCase();
  const u = db.prepare('SELECT * FROM users WHERE email = ?').get(e);
  if (u) return u;
  const a = db.prepare('SELECT user_id FROM user_login_emails WHERE email = ?').get(e);
  return a ? db.prepare('SELECT * FROM users WHERE id = ?').get(a.user_id) : undefined;
}
function orbitUserEmails(user) {
  return [user.email, ...db.prepare('SELECT email FROM user_login_emails WHERE user_id = ?').all(user.id).map(r => r.email)];
}

const loginLimiter = rateLimit({
  // ORBIT_LOGIN_LIMIT_V2
  // Normal successful logins do not consume the failed-attempt quota.
  windowMs: 5 * 60 * 1000,
  max: 30,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'too_many_login_attempts',
    message: 'تعذر تسجيل الدخول مؤقتًا. حاول مرة أخرى بعد دقائق قليلة.'
  }
});

function isValidEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}
function isValidPassword(pw) {
  return typeof pw === 'string' && pw.length >= 8;
}
// fix86: sign-up rules and the picture code (CAPTCHA).
const rules = require('../utils/signupRules');
const captcha = require('../utils/captcha');
const LOGIN_CAPTCHA_AFTER = 3; // failed logins (this account, this address) before the picture code is asked
const captchaLimiter = rateLimit({ windowMs: 5 * 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false, message: { error: 'too_many_requests', message: 'طلبات كثيرة، انتظر قليلًا.' } });
router.get('/captcha', captchaLimiter, (req, res) => {
  res.set('Cache-Control', 'no-store');
  const c = captcha.issue();
  res.json({ id: c.id, svg: c.svg, length: captcha.LEN, expiresInSeconds: c.expiresInSeconds });
});
function publicUser(u) {
  return { id: u.id, email: u.email, firstName: u.first_name, lastName: u.last_name, role: u.role, locale: u.locale, referralCode: u.referral_code, totpEnabled: !!u.totp_enabled, emailVerified: !!u.email_verified };
}

// ---- Registration + email verification ----
function generateVerificationCode() {
  return String(crypto.randomInt(100000, 1000000)); // ORBIT_SECURE_OTP_V1: cryptographic generator
}

function verificationEmailHtml({ firstName, code }) {
  return `
    <div dir="rtl" style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#10233f">
      <h2 style="color:#0b2545">مرحبًا ${firstName || ''} في Orbit</h2>
      <p>استخدم رمز التحقق التالي لإكمال إنشاء حسابك:</p>
      <div style="font-size:34px;font-weight:700;letter-spacing:8px;background:#eef7fb;padding:18px;text-align:center;border-radius:14px">${code}</div>
      <p>الرمز صالح لمدة 15 دقيقة. لا تشاركه مع أي شخص.</p>
      <p style="color:#617086">إذا لم تطلب إنشاء هذا الحساب، تجاهل الرسالة.</p>
    </div>`;
}

async function issueVerificationCode(user) {
  const code = generateVerificationCode();
  const codeHash = hashToken(code);
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

  // Send first. Only persist a usable OTP after the mail provider accepts it.
  const result = await sendMail({
    to: user.email,
    subject: 'رمز تأكيد حسابك في Orbit',
    html: verificationEmailHtml({ firstName: user.first_name, code }),
  });

  db.prepare(`
    UPDATE users
    SET email_verification_code_hash = ?,
        email_verification_expires_at = ?,
        email_verification_sent_at = datetime('now'),
        updated_at = datetime('now')
    WHERE id = ? AND email_verified = 0
  `).run(codeHash, expiresAt, user.id);

  return result;
}

router.post('/register', loginLimiter, async (req, res, next) => {
  const body = req.body || {};
  const { password, locale } = body;
  // fix86: every field is checked here with a clear message for that field.
  const bad = (error, field, message) => res.status(400).json({ error, field, message });
  if (body.website) return bad('invalid_request', null, 'تعذر إنشاء الحساب'); // hidden field only robots fill
  let p;
  if ((p = rules.nameProblem(body.firstName, 'الاسم الأول'))) return bad('invalid_name', 'firstName', p);
  if ((p = rules.nameProblem(body.lastName, 'الاسم الأخير'))) return bad('invalid_name', 'lastName', p);
  if ((p = rules.emailProblem(body.email))) return bad('invalid_email', 'email', p);
  const ph = rules.normalizePhone(body.phone);
  if (ph.error) return bad('invalid_phone', 'phone', ph.error);
  if ((p = rules.passwordProblem(password))) return bad('weak_password', 'password', p);
  if (body.passwordConfirm !== undefined && body.passwordConfirm !== password) return bad('password_mismatch', 'passwordConfirm', 'تأكيد كلمة المرور لا يطابق كلمة المرور');
  if ((p = rules.referralProblem(body.referralCode))) return bad('invalid_referral', 'referralCode', p);
  if (!captcha.check(body.captchaId, body.captchaAnswer)) return res.status(400).json({ error: 'captcha_wrong', field: 'captcha', captchaRequired: true, message: 'رمز الصورة غير صحيح. اكتب الأرقام الظاهرة بالصورة الجديدة.' });
  if ((p = await rules.emailDomainProblem(body.email))) return bad('invalid_email_domain', 'email', p);
  const firstName = rules.cleanName(body.firstName), lastName = rules.cleanName(body.lastName), phone = ph.phone;
  const email = rules.normalizeEmail(body.email);
  const referralCode = body.referralCode ? String(body.referralCode).trim().toUpperCase() : '';

  const normalizedEmail = email;
  const existing = db.prepare('SELECT * FROM users WHERE email = ?').get(normalizedEmail);
  if (!existing && db.prepare('SELECT 1 FROM user_login_emails WHERE email = ?').get(normalizedEmail)) return res.status(409).json({ error: 'email_taken', message: 'هذا البريد الإلكتروني مستخدم بالفعل' });
  if (existing) {
    if (!existing.email_verified && existing.status === 'active') {
      // ORBIT_PREHIJACK_FIX_V1 (review H2): an unverified account belongs to whoever
      // owns the mailbox. Registering again replaces the password and name, and the
      // new code only activates the account together with this new password.
      if (existing.email_verification_sent_at && Date.now() - new Date(existing.email_verification_sent_at + 'Z').getTime() < 60_000) {
        return res.status(429).json({ error: 'resend_too_soon', message: 'انتظر دقيقة قبل طلب رمز جديد.', needsVerification: true, email: normalizedEmail });
      }
      db.prepare(`UPDATE users SET password_hash = ?, first_name = ?, last_name = ?, phone = ?, locale = ?, updated_at = datetime('now')
        WHERE id = ? AND email_verified = 0`).run(await passwordHasher.hash(password, 12), firstName, lastName, phone || null, locale === 'en' ? 'en' : 'ar', existing.id);
      revokeAllSessionsForUser(existing.id);
      try {
        await issueVerificationCode(db.prepare('SELECT * FROM users WHERE id = ?').get(existing.id));
      } catch (err) {
        console.error('[registration email error]', { code: err.code, message: err.message });
        return res.status(502).json({ error: 'email_delivery_failed', message: 'تم حفظ الحساب، لكن تعذر إرسال رمز التحقق حاليًا. حاول إعادة الإرسال بعد دقيقة.', needsVerification: true, email: normalizedEmail });
      }
      logAction({ actorId: existing.id, action: 'unverified_account_reregistered', targetType: 'user', targetId: existing.id });
      return res.status(201).json({ needsVerification: true, email: normalizedEmail, message: 'أرسلنا رمز تحقق جديد إلى بريدك الإلكتروني.' });
    }
    return res.status(409).json({ error: 'email_taken', field: 'email', message: 'هذا البريد مسجّل عندنا. سجّل الدخول، وإذا نسيت كلمة المرور اضغط "نسيت كلمة المرور؟".' });
  }

  const passwordHash = await passwordHasher.hash(password, 12);
  // ORBIT_MEMBERSHIP_REFERRAL_V3
  // Personal referral codes are granted only after an Orbit membership
  // becomes active. Creating a free account no longer grants a code.
  const myReferralCode = null;

  let referrer = null;
  if (referralCode) {
    referrer = db.prepare(`
      SELECT u.id
      FROM users u
      WHERE u.referral_code = ?
        AND EXISTS (
          SELECT 1
          FROM user_memberships um
          JOIN membership_tiers mt
            ON mt.id = um.tier_id
          WHERE um.user_id = u.id
            AND um.status = 'active'
            AND (
              um.expires_at IS NULL
              OR datetime(um.expires_at) > datetime('now')
            )
            AND lower(COALESCE(mt.trip_tier, '')) = 'diamond'
            AND COALESCE(mt.referral_enabled, 0) = 1
        )
      LIMIT 1
    `).get(referralCode.toUpperCase());
    // fix86: a code that belongs to nobody (or to someone without an active Diamond plan) is said, not silently dropped.
    if (!referrer) return bad('referral_not_found', 'referralCode', 'كود الإحالة هذا غير فعّال. تأكد منه، أو اترك الخانة فارغة.');
  }

  let userId;
  try {
    const tx = db.transaction(() => {
      const info = db.prepare(`
        INSERT INTO users (email, password_hash, first_name, last_name, phone, locale,
                           referral_code, referred_by_user_id, email_verified)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
      `).run(normalizedEmail, passwordHash, firstName, lastName, phone || null,
        locale === 'en' ? 'en' : 'ar', myReferralCode, referrer ? referrer.id : null);

      if (referrer) {
        const validityDays = getSettingInt('referral_validity_days') || 365;
        db.prepare(`
          INSERT INTO referrals (referrer_id, referred_id, expires_at)
          VALUES (?, ?, datetime('now', '+' || ? || ' days'))
        `).run(referrer.id, info.lastInsertRowid, validityDays);
      }
      return info.lastInsertRowid;
    });
    userId = tx();
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    await issueVerificationCode(user);
    logAction({ actorId: userId, action: 'verification_email_sent', targetType: 'user', targetId: userId });
    return res.status(201).json({
      needsVerification: true,
      email: user.email,
      message: 'تم إنشاء الحساب. أرسلنا رمز تحقق إلى بريدك الإلكتروني.',
    });
  } catch (err) {
    // Keep the pending account so the customer can retry verification later.
    console.error('[registration email error]', {
      code: err.code,
      message: err.message,
      response: err.response,
    });
    return res.status(502).json({
      error: 'email_delivery_failed',
      message: 'تم حفظ الحساب، لكن تعذر إرسال رمز التحقق حاليًا. حاول إعادة الإرسال بعد دقيقة.',
      needsVerification: true,
      email: normalizedEmail,
    });
  }
});

router.post('/verify-email', loginLimiter, async (req, res) => {
  // ORBIT_VERIFY_REMEMBERME_FIX_V1
  const { email, code, password, rememberMe = false } = req.body || {};
  if (!isValidEmail(email) || !/^\d{6}$/.test(String(code || ''))) {
    return res.status(400).json({ error: 'invalid_code', message: 'أدخل رمز التحقق المكوّن من 6 أرقام' });
  }
  // ORBIT_PREHIJACK_FIX_V1 (review H2): the code activates the account only with its password.
  if (!password) return res.status(400).json({ error: 'password_required', message: 'اكتب كلمة المرور التي أنشأت بها الحساب ثم اضغط تأكيد.' });
  const normalized = email.toLowerCase();
  const wait = loginSecurity.blockedFor('verify', normalized, req.ip);
  if (wait) return res.status(429).json(loginSecurity.tooManyMessage(wait));
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(normalized);
  if (!user) return res.status(400).json({ error: 'invalid_code', message: 'رمز التحقق غير صحيح' });
  if (user.email_verified) return res.status(409).json({ error: 'already_verified', message: 'تم تفعيل هذا الحساب مسبقًا' });
  if (!user.email_verification_code_hash || !user.email_verification_expires_at ||
      new Date(user.email_verification_expires_at).getTime() < Date.now()) {
    return res.status(400).json({ error: 'expired_code', message: 'انتهت صلاحية الرمز. اطلب رمزًا جديدًا.' });
  }
  if (!orbitSafeEqual(hashToken(String(code)), user.email_verification_code_hash)) {
    loginSecurity.recordFailure('verify', normalized, req.ip);
    // fix86: say clearly that the code is wrong and how many tries are left.
    const left = Math.max(0, loginSecurity.LIMIT_ACCOUNT_IP - loginSecurity.failures('verify', normalized, req.ip));
    return res.status(400).json({ error: 'invalid_code', field: 'code', attemptsLeft: left, message: left > 0 ? `رمز التحقق غير صحيح. تأكد من آخر رسالة وصلتك (باقي ${left} محاولات).` : 'رمز التحقق غير صحيح. توقفت المحاولات مؤقتًا لمدة 15 دقيقة.' });
  }
  if (!await passwordHasher.compare(String(password), user.password_hash)) {
    loginSecurity.recordFailure('verify', normalized, req.ip);
    return res.status(400).json({ error: 'verify_password_mismatch', message: 'كلمة المرور لا تطابق آخر تسجيل لهذا البريد. سجّل من جديد بنفس البريد لتصلك رمز جديد.' });
  }

  // Consume the code atomically: a second request with the same code changes nothing.
  const done = db.prepare(`
    UPDATE users SET email_verified = 1, email_verification_code_hash = NULL,
      email_verification_expires_at = NULL, updated_at = datetime('now')
    WHERE id = ? AND email_verified = 0 AND email_verification_code_hash = ? AND password_hash = ?
  `).run(user.id, user.email_verification_code_hash, user.password_hash);
  if (done.changes !== 1) return res.status(409).json({ error: 'verification_conflict', message: 'تغيّر الحساب أثناء التأكيد. اطلب رمزًا جديدًا.' });
  loginSecurity.clear('verify', normalized, req.ip);
  const verifiedUser = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  const shouldRemember = rememberMe !== false; // fix97b: remembered unless the new account unticked "تذكرني"
  const rawToken = createSession(user.id, req, shouldRemember);
  res.cookie(COOKIE_NAME, rawToken, cookieOptions(shouldRemember));
  if (shouldRemember) res.clearCookie('orbit_nr', { path: '/' }); else res.cookie('orbit_nr', '1', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/' });
  res.clearCookie('orbit_guest', { path: '/' }); // fix88
  logAction({ actorId: user.id, action: 'email_verified', targetType: 'user', targetId: user.id });

  // Optional: sends only when Meta WhatsApp Business API settings exist.
  sendWelcomeWhatsApp({ phone: user.phone, firstName: user.first_name }).catch(err => {
    console.error('[whatsapp welcome error]', err.message);
  });

  return res.json({
    user: publicUser(verifiedUser),
    message: 'تم تأكيد البريد وتفعيل حسابك بنجاح.',
    whatsappContactUrl: `https://wa.me/9647751088196?text=${encodeURIComponent('مرحبًا، تم تفعيل حسابي في منصة Orbit وأرغب بالتواصل معكم.')}`,
  });
});

router.post('/verification/resend', loginLimiter, async (req, res) => {
  const { email } = req.body || {};
  if (!isValidEmail(email)) return res.status(400).json({ error: 'invalid_email', message: 'البريد الإلكتروني غير صالح' });
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email.toLowerCase());
  if (!user || user.email_verified) {
    return res.json({ ok: true, message: 'إذا كان الحساب ينتظر التفعيل، سيصلك رمز جديد.' });
  }
  if (user.email_verification_sent_at && Date.now() - new Date(user.email_verification_sent_at + 'Z').getTime() < 60_000) {
    return res.status(429).json({ error: 'resend_too_soon', message: 'انتظر دقيقة قبل طلب رمز جديد.' });
  }
  try {
    await issueVerificationCode(user);
    return res.json({ ok: true, message: 'تم إرسال رمز تحقق جديد.' });
  } catch (err) {
    console.error('[verification resend error]', {
      code: err.code,
      message: err.message,
      response: err.response,
    });
    return res.status(502).json({
      error: 'email_delivery_failed',
      message: 'تعذر إرسال رمز التحقق حاليًا. حاول مرة أخرى بعد دقيقة.',
    });
  }
});

// ---- Login ----
router.post('/login', loginLimiter, async (req, res) => {
  const { email, password, totpCode, rememberMe = false } = req.body || {};
  if (!isValidEmail(email) || !password) {
    return res.status(400).json({ error: 'invalid_input', message: 'البريد أو كلمة المرور غير صالحة' });
  }
  const lockKey = String(email).trim().toLowerCase();
  const wait = loginSecurity.blockedFor('login', lockKey, req.ip);
  if (wait) return res.status(429).json(loginSecurity.tooManyMessage(wait));
  // fix86: after a few wrong passwords the picture code is needed too (the lock after 10 stays).
  const fails = loginSecurity.failures('login', lockKey, req.ip);
  if (fails >= LOGIN_CAPTCHA_AFTER && !captcha.check((req.body || {}).captchaId, (req.body || {}).captchaAnswer)) {
    return res.status(400).json({ error: (req.body || {}).captchaId ? 'captcha_wrong' : 'captcha_required', captchaRequired: true, message: (req.body || {}).captchaId ? 'رمز الصورة غير صحيح. اكتب الأرقام الظاهرة بالصورة الجديدة.' : 'لحماية حسابك بعد عدة محاولات خاطئة: اكتب الأرقام الظاهرة بالصورة.' });
  }
  const user = orbitFindUserByEmail(email);

  const genericError = {
    error: 'invalid_credentials',
    message: 'البريد الإلكتروني أو كلمة المرور غير صحيحة. إذا ما عندك حساب، أنشئ حسابًا جديدًا.'
  };

  // ORBIT_LOGIN_NO_ENUMERATION_V1: same answer and similar timing whether or not the email exists.
  if (!user) {
    await passwordHasher.compare(String(password), ORBIT_DUMMY_HASH);
    loginSecurity.recordFailure('login', lockKey, req.ip);
    return res.status(401).json({ ...genericError, captchaRequired: fails + 1 >= LOGIN_CAPTCHA_AFTER });
  }
  const valid = await passwordHasher.compare(String(password), user.password_hash);
  if (!valid) { loginSecurity.recordFailure('login', lockKey, req.ip); return res.status(401).json({ ...genericError, captchaRequired: fails + 1 >= LOGIN_CAPTCHA_AFTER }); }
  // Account state is only revealed to someone who knows the password.
  if (user.status !== 'active') return res.status(403).json({ error: 'account_disabled', message: 'هذا الحساب معطّل، تواصل مع الدعم' });
  if (!user.email_verified) return res.status(403).json({ error: 'email_not_verified', message: 'يجب تأكيد البريد الإلكتروني أولًا', needsVerification: true, email: user.email });

  // ORBIT_ADMIN_2FA_REQUIRED_V1: an admin account cannot sign in without 2FA.
  if (user.role === 'admin' && !user.totp_enabled && process.env.ORBIT_ADMIN_2FA_OPTIONAL !== '1') {
    return res.status(403).json({ error: 'admin_2fa_required', enrollAvailable: true, message: 'حساب الإدارة يحتاج تفعيل التحقق الثنائي (2FA) قبل الدخول. فعّله الآن من هذه الصفحة.' });
  }

  if (user.totp_enabled) {
    if (!totpCode) return res.status(200).json({ requiresTotp: true });
    const orbitCode = String(totpCode).trim();
    // ORBIT_PRINTED_RECOVERY_CODES_V1: a printed recovery code (e.g. 7KQM-3XRP) works once instead of the app code.
    if (backupCodes.looksLikeBackupCode(orbitCode)) {
      if (!backupCodes.consume(user.id, orbitCode)) { loginSecurity.recordFailure('login', lockKey, req.ip); return res.status(401).json({ error: 'invalid_recovery_code', message: 'رمز الاستعادة غير صحيح أو مستخدم سابقًا' }); }
      try { logAction({ actorId: user.id, action: '2fa_recovery_code_used', targetType: 'user', targetId: user.id, meta: { remaining: backupCodes.remaining(user.id) } }); } catch (e) {}
    } else {
      const verified = consumeTotpCode({ userId: user.id, secret: user.totp_secret, token: orbitCode });
      if (!verified) { loginSecurity.recordFailure('login', lockKey, req.ip); return res.status(401).json({ error: 'invalid_totp', message: 'رمز التحقق غير صحيح' }); }
    }
  }
  loginSecurity.clear('login', lockKey, req.ip);

  const shouldRemember = true; // fix97b: signing in always keeps the student signed in until sign-out or 30 idle days
  res.clearCookie('orbit_nr', { path: '/' });

  const rawToken = createSession(user.id, req, shouldRemember);

  res.cookie(COOKIE_NAME, rawToken, cookieOptions(shouldRemember));
  res.clearCookie('orbit_guest', { path: '/' }); // fix88
  logAction({ actorId: user.id, action: 'user_login', targetType: 'user', targetId: user.id });
  res.json({ user: publicUser(user) });
});

// ---- Logout (current device) ----
router.post('/logout', requireAuth, (req, res) => {
  revokeSession(req.sessionToken);
  res.clearCookie(COOKIE_NAME, { path: '/' });
  res.json({ ok: true });
});

// ---- Logout from ALL devices ----
router.post('/logout-all', requireAuth, (req, res) => {
  revokeAllSessionsForUser(req.user.id);
  res.clearCookie(COOKIE_NAME, { path: '/' });
  logAction({ actorId: req.user.id, action: 'logout_all_devices', targetType: 'user', targetId: req.user.id });
  res.json({ ok: true });
});

// ---- Current user ----
// fix98: a phone replaced by another phone is told why it was signed out
router.get('/me', (req, res, next) => {
  if (req.user) return next();
  const raw = req.cookies ? req.cookies[COOKIE_NAME] : null;
  if (raw && sessions.revokedReason(raw) === 'other_device') {
    res.clearCookie(COOKIE_NAME, { path: '/' });
    return res.status(401).json({ error: 'signed_in_elsewhere', message: 'تم تسجيل الدخول إلى حسابك من جهاز آخر من نفس النوع، لذلك خرجت من هذا الجهاز. يسمح الحساب بموبايل واحد وحاسبة واحدة.' });
  }
  next();
}, requireAuth, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

// ---- Permanent account deletion ----
// Privacy-safe deletion: personal identity/authentication data is irreversibly
// anonymized while internal relational records keep their user_id integrity.
router.delete('/account', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user.id;

    // Admin accounts must never be removable through the public self-service route.
    if (req.user.role === 'admin') {
      return res.status(403).json({
        error: 'admin_account_deletion_not_allowed',
        message: 'لا يمكن حذف حساب الإدارة من هذه الصفحة'
      });
    }

    const avatarUrlBeforeDeletion = db.prepare('SELECT avatar_url FROM users WHERE id = ?').get(userId)?.avatar_url || null;
    const deletedEmail = `deleted-${userId}-${Date.now()}@deleted.orbit.invalid`;
    const randomPassword = await passwordHasher.hash(
      `${userId}:${Date.now()}:${crypto.randomBytes(32).toString("hex")}`,
      12
    );

    const removeAccount = db.transaction(() => {
      // Break referral links pointing to this user where possible.
      db.prepare(`
        UPDATE users
        SET referred_by_user_id = NULL
        WHERE referred_by_user_id = ?
      `).run(userId);

      // Irreversibly remove identifying/authentication information while
      // retaining the internal row required by historical relational records.
      const result = db.prepare(`
        UPDATE users
        SET email = ?,
            password_hash = ?,
            first_name = 'Deleted',
            last_name = 'User',
            username = NULL,
            avatar_url = NULL,
            pending_delete_reason = NULL,
            pending_delete_reason_other = NULL,
            phone = NULL,
            status = 'disabled',
            referral_code = NULL,
            referred_by_user_id = NULL,
            totp_secret = NULL,
            totp_enabled = 0,
            password_reset_token_hash = NULL,
            password_reset_expires_at = NULL,
            email_verified = 0,
            email_verification_code_hash = NULL,
            email_verification_expires_at = NULL,
            email_verification_sent_at = NULL,
            updated_at = datetime('now')
        WHERE id = ? AND role != 'admin'
      `).run(deletedEmail, randomPassword, userId);

      if (result.changes !== 1) {
        throw new Error('account_delete_update_failed');
      }

      revokeAllSessionsForUser(userId);
    });

    removeAccount();

    /* ORBIT_PHASE7_AVATAR_CLEANUP */
    if (avatarUrlBeforeDeletion) {
      try {
        const fs = require('node:fs');
        const path = require('node:path');
        const cleanUrl = String(avatarUrlBeforeDeletion).split(/[?#]/, 1)[0];
        const match = cleanUrl.match(/(?:^|\/)uploads\/avatars\/([^/]+)$/);
        if (match) {
          const dir = process.env.AVATAR_UPLOAD_DIR || require('path').join(process.env.PUBLIC_UPLOADS_DIR || '/var/www/html/uploads', 'avatars');
          const file = path.join(dir, path.basename(match[1]));
          if (!path.basename(match[1]).startsWith('user-' + userId + '-')) throw new Error('not_own_avatar'); // review M-e
          if (fs.existsSync(file)) fs.unlinkSync(file);
        }
      } catch (e) { console.error('account_avatar_cleanup_failed:', e.message); }
    }

    res.clearCookie(COOKIE_NAME, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/'
    });

    res.json({
      success: true,
      accountDeleted: true,
      message: 'تم حذف الحساب نهائيًا'
    });
  } catch (err) {
    next(err);
  }
});

// ---- Password reset: request ----
router.post('/password-reset/request', (req, res) => {
  // review P3: the old e-mail link carried the reset token in the URL. The request now goes to
  // the 6-digit code flow (same body, same answer); the token is only ever sent in a POST body.
  res.redirect(307, req.baseUrl + '/password-reset/otp/request');
});

// ---- Password reset: confirm ----
router.post('/password-reset/confirm', loginLimiter, async (req, res) => {
  const { uid, token, newPassword } = req.body || {};
  if (!uid || !token || !isValidPassword(newPassword)) {
    return res.status(400).json({ error: 'invalid_input', message: rules.passwordProblem(newPassword) || 'بيانات غير صالحة' });
  }
  { const pp = rules.passwordProblem(newPassword); if (pp) return res.status(400).json({ error: 'weak_password', field: 'newPassword', message: pp }); } // fix86
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(uid);
  if (!user || !user.password_reset_token_hash || !user.password_reset_expires_at) {
    return res.status(400).json({ error: 'invalid_token', message: 'الرابط غير صالح أو منتهي' });
  }
  if (new Date(user.password_reset_expires_at).getTime() < Date.now()) {
    return res.status(400).json({ error: 'expired_token', message: 'انتهت صلاحية الرابط' });
  }
  if (!orbitSafeEqual(hashToken(token), user.password_reset_token_hash)) {
    return res.status(400).json({ error: 'invalid_token', message: 'الرابط غير صالح' });
  }

  // ORBIT_ATOMIC_RESET_V1 (review H13): the token is consumed in the same UPDATE that
  // changes the password, so the same token can never be used twice.
  const passwordHash = await passwordHasher.hash(newPassword, 12);
  const used = db.prepare('UPDATE users SET password_hash = ?, password_reset_token_hash = NULL, password_reset_expires_at = NULL WHERE id = ? AND password_reset_token_hash = ?')
    .run(passwordHash, user.id, user.password_reset_token_hash);
  if (used.changes !== 1) return res.status(400).json({ error: 'invalid_token', message: 'الرابط غير صالح أو استُخدم مسبقًا' });
  db.prepare('DELETE FROM password_reset_otps WHERE user_id = ?').run(user.id);
  revokeAllSessionsForUser(user.id); // force re-login everywhere after a password change
  logAction({ actorId: user.id, action: 'password_reset_completed', targetType: 'user', targetId: user.id });
  res.json({ ok: true });
});


// ---- Orbit v6.3.0 secure password recovery OTP ----
const { sendPasswordResetOtpWhatsApp, isOtpConfigured } = require('../utils/whatsapp');
// password_reset_otps schema is prepared explicitly outside runtime startup.
function resetOtpEmailHtml({ firstName, code }) { return `<div dir="rtl" style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#10233f"><h2 style="color:#0b2545">إعادة تعيين كلمة المرور - Orbit</h2><p>مرحبًا ${firstName||''}، رمز التحقق الخاص بك هو:</p><div style="font-size:34px;font-weight:700;letter-spacing:8px;background:#eef7fb;padding:18px;text-align:center;border-radius:14px">${code}</div><p>الرمز صالح لمدة 10 دقائق. لا تشاركه مع أي شخص.</p></div>`; }
router.post('/password-reset/otp/request', loginLimiter, async (req,res)=>{
  const email=String(req.body?.email||'').trim().toLowerCase(), channel=req.body?.channel==='whatsapp'?'whatsapp':'email';
  if(channel==='whatsapp' && !isOtpConfigured()) return res.status(503).json({error:'whatsapp_unavailable',message:'خدمة استعادة كلمة المرور عبر واتساب غير مفعّلة حاليًا. استخدم البريد الإلكتروني.'});
  if(isValidEmail(email)){
    const user=orbitFindUserByEmail(email);
    if(user){
      const prev=db.prepare('SELECT sent_at FROM password_reset_otps WHERE user_id=?').get(user.id);
      if(prev && Date.now()-new Date(prev.sent_at).getTime()<60000) return res.status(429).json({error:'wait_before_resend',message:'انتظر دقيقة قبل طلب رمز جديد'});
      const code=generateVerificationCode(), now=new Date().toISOString(), expires=new Date(Date.now()+10*60*1000).toISOString();
      let delivered=false;
      try{
        if(channel==='email'){ await sendMail({to:email,subject:'رمز إعادة تعيين كلمة المرور - Orbit',html:resetOtpEmailHtml({firstName:user.first_name,code})}); delivered=true; }
        else if(user.phone){ const r=await sendPasswordResetOtpWhatsApp({phone:user.phone,code}); delivered=!r?.skipped; }
      }catch(e){ console.error('Password reset OTP delivery failed:',e.message); }
      if(delivered){ db.prepare(`INSERT INTO password_reset_otps(user_id,code_hash,channel,expires_at,attempts,sent_at) VALUES(?,?,?,?,0,?) ON CONFLICT(user_id) DO UPDATE SET code_hash=excluded.code_hash,channel=excluded.channel,expires_at=excluded.expires_at,attempts=0,sent_at=excluded.sent_at`).run(user.id,hashToken(code),channel,expires,now); logAction({actorId:user.id,action:'password_reset_otp_requested',targetType:'user',targetId:user.id}); }
    }
  }
  res.json({ok:true,expiresIn:600,message:'إذا كانت البيانات مرتبطة بحساب، فسيصلك رمز التحقق خلال دقائق.'});
});
router.post('/password-reset/otp/verify', loginLimiter, (req,res)=>{
  // ORBIT_ATOMIC_OTP_V1 (review H13): attempts are counted and the code is consumed
  // inside one IMMEDIATE transaction, so parallel guesses cannot pass the 5-attempt limit.
  const email=String(req.body?.email||'').trim().toLowerCase(), code=String(req.body?.code||'').trim();
  if(!isValidEmail(email)||!/^[0-9]{6}$/.test(code)) return res.status(400).json({error:'invalid_code',message:'أدخل رمزًا صحيحًا من 6 أرقام'});
  const user=orbitFindUserByEmail(email); if(!user) return res.status(400).json({error:'invalid_code',message:'الرمز غير صحيح أو منتهي'});
  const rawToken=generateToken(32);
  const outcome=db.transaction(()=>{
    const row=db.prepare('SELECT * FROM password_reset_otps WHERE user_id=?').get(user.id);
    if(!row||new Date(row.expires_at).getTime()<Date.now()){db.prepare('DELETE FROM password_reset_otps WHERE user_id=?').run(user.id);return 'expired';}
    if(row.attempts>=5){db.prepare('DELETE FROM password_reset_otps WHERE user_id=?').run(user.id);return 'too_many';}
    db.prepare('UPDATE password_reset_otps SET attempts=attempts+1 WHERE user_id=?').run(user.id);
    if(!orbitSafeEqual(hashToken(code),row.code_hash)) return 'wrong';
    db.prepare('DELETE FROM password_reset_otps WHERE user_id=?').run(user.id);
    db.prepare('UPDATE users SET password_reset_token_hash=?,password_reset_expires_at=? WHERE id=?').run(hashToken(rawToken),new Date(Date.now()+10*60*1000).toISOString(),user.id);
    return 'ok';
  }).immediate();
  if(outcome==='expired') return res.status(400).json({error:'expired_code',message:'انتهت صلاحية الرمز. اطلب رمزًا جديدًا'});
  if(outcome==='too_many') return res.status(429).json({error:'too_many_attempts',message:'تم تجاوز عدد المحاولات. اطلب رمزًا جديدًا'});
  if(outcome==='wrong') return res.status(400).json({error:'invalid_code',message:'رمز التحقق غير صحيح'});
  logAction({actorId:user.id,action:'password_reset_otp_verified',targetType:'user',targetId:user.id}); res.json({ok:true,uid:user.id,resetToken:rawToken,expiresIn:600});
});
// ---- End Orbit v6.3.0 secure password recovery OTP ----


// ---- 2FA setup: generate secret + QR ----
const twoFactorLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'too_many_2fa_attempts' }
});

// ---- 2FA setup: store pending secret only ----
router.post('/2fa/setup', requireAuth, twoFactorLimiter, async (req, res) => {
  try {
    const user = db.prepare('SELECT id, email, password_hash, totp_enabled FROM users WHERE id = ?').get(req.user.id);
    if (!user) return res.status(404).json({ error: 'user_not_found' });
    if (user.totp_enabled) return res.status(409).json({ error: 'already_enabled' });
    // ORBIT_2FA_REAUTH_V1 (review H13): a stolen session cannot attach its own authenticator.
    if (!await passwordHasher.compare(String(req.body?.currentPassword || ''), user.password_hash)) {
      return res.status(401).json({ error: 'wrong_password', message: 'كلمة المرور الحالية غير صحيحة' });
    }

    const secret = speakeasy.generateSecret({ name: `Orbit (${user.email})` });
    db.prepare('UPDATE users SET totp_pending_secret = ? WHERE id = ?')
      .run(secret.base32, user.id);

    const qr = await qrcode.toDataURL(secret.otpauth_url);
    logAction({ actorId: user.id, action: '2fa_setup_started', targetType: 'user', targetId: user.id });
    return res.json({ ok: true, secret: secret.base32, qrCodeDataUrl: qr });
  } catch (err) {
    return res.status(500).json({ error: '2fa_setup_failed' });
  }
});

// ---- 2FA enable: verify pending secret, then atomically activate ----
router.post('/2fa/enable', requireAuth, twoFactorLimiter, async (req, res) => {
  const code = String(req.body?.code || '').trim();
  if (!/^\d{6}$/.test(code)) return res.status(400).json({ error: 'invalid_code' });

  const user = db.prepare(
    'SELECT id, password_hash, totp_enabled, totp_pending_secret FROM users WHERE id = ?'
  ).get(req.user.id);

  if (!user) return res.status(404).json({ error: 'user_not_found' });
  if (user.totp_enabled) return res.status(409).json({ error: 'already_enabled' });
  if (!user.totp_pending_secret) return res.status(400).json({ error: 'not_setup' });
  if (!await passwordHasher.compare(String(req.body?.currentPassword || ''), user.password_hash)) {
    return res.status(401).json({ error: 'wrong_password', message: 'كلمة المرور الحالية غير صحيحة' });
  }

  const verified = consumeTotpCode({ userId: user.id, secret: user.totp_pending_secret, token: code });
  if (!verified) return res.status(400).json({ error: 'invalid_code' });

  db.transaction(() => {
    db.prepare(`UPDATE users
      SET totp_secret = totp_pending_secret,
          totp_pending_secret = NULL,
          totp_enabled = 1
      WHERE id = ? AND totp_enabled = 0 AND totp_pending_secret IS NOT NULL`
    ).run(user.id);
  })();

  const active = db.prepare('SELECT totp_enabled, totp_secret, totp_pending_secret FROM users WHERE id = ?').get(user.id);
  if (!active || active.totp_enabled !== 1 || !active.totp_secret || active.totp_pending_secret) {
    return res.status(409).json({ error: 'activation_not_confirmed' });
  }

  logAction({ actorId: user.id, action: '2fa_enabled', targetType: 'user', targetId: user.id });
  return res.json({ ok: true, recoveryCodes: backupCodes.generate(user.id) });
});

// ---- 2FA disable: require current password and active TOTP ----
router.post('/2fa/disable', requireAuth, twoFactorLimiter, async (req, res) => {
  const currentPassword = String(req.body?.currentPassword || '');
  const code = String(req.body?.code || '').trim();

  if (!currentPassword || !/^\d{6}$/.test(code)) {
    return res.status(400).json({ error: 'reauthentication_required' });
  }

  const user = db.prepare(
    'SELECT id, password_hash, totp_enabled, totp_secret FROM users WHERE id = ?'
  ).get(req.user.id);

  if (!user) return res.status(404).json({ error: 'user_not_found' });
  if (!user.totp_enabled || !user.totp_secret) {
    return res.status(400).json({ error: 'not_enabled' });
  }
  if (!await passwordHasher.compare(currentPassword, user.password_hash)) {
    return res.status(401).json({ error: 'wrong_password' });
  }

  const verified = consumeTotpCode({ userId: user.id, secret: user.totp_secret, token: code });
  if (!verified) return res.status(401).json({ error: 'invalid_code' });

  db.transaction(() => {
    db.prepare(`UPDATE users
      SET totp_enabled = 0, totp_secret = NULL, totp_pending_secret = NULL
      WHERE id = ? AND totp_enabled = 1`).run(user.id);
  })();

  revokeOtherSessionsForUser(user.id, req.sessionToken); // review M-h
  backupCodes.clear(user.id);
  logAction({ actorId: user.id, action: '2fa_disabled', targetType: 'user', targetId: user.id });
  return res.json({ ok: true });
});


router.post('/locale', requireAuth, (req, res) => {
  const locale = req.body && ['ar','en'].includes(req.body.locale) ? req.body.locale : 'ar';
  if (req.user) db.prepare("UPDATE users SET locale = ?, updated_at = datetime('now') WHERE id = ?").run(locale, req.user.id);
  res.cookie('orbit_locale', locale, { sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 365 * 24 * 60 * 60 * 1000 });
  return res.json({ ok: true, locale });
});

// ---- Account security: change password + active sessions (Orbit v6.2.1) ----
function orbitSessionTableInfo() {
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r => r.name);
  const table = ['sessions', 'user_sessions', 'auth_sessions'].find(t => tables.includes(t));
  if (!table) return null;

  const cols = db.prepare(`PRAGMA table_info("${table}")`).all().map(c => c.name);
  const pick = (...names) => names.find(n => cols.includes(n));
  return {
    table,
    cols,
    id: pick('id', 'session_id'),
    user: pick('user_id', 'userId'),
    token: pick('token_hash', 'session_token_hash', 'token'),
    created: pick('created_at', 'createdAt'),
    last: pick('last_activity_at', 'last_seen_at', 'updated_at', 'created_at'),
    ip: pick('ip_address', 'ip', 'created_ip'),
    ua: pick('user_agent', 'userAgent', 'device'),
    expires: pick('expires_at', 'expiresAt'),
    revoked: pick('revoked_at', 'revokedAt')
  };
}

function orbitSafeIdent(name) {
  if (!name || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new Error('unsafe_sql_identifier');
  return `"${name}"`;
}

router.post('/change-password', requireAuth, async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (!currentPassword || !isValidPassword(newPassword)) {
    return res.status(400).json({ error: 'invalid_input', message: rules.passwordProblem(newPassword) || 'تحقق من كلمة المرور الحالية والجديدة' });
  }
  { const pp = rules.passwordProblem(newPassword); if (pp) return res.status(400).json({ error: 'weak_password', field: 'newPassword', message: pp }); } // fix86

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!user || !await passwordHasher.compare(currentPassword, user.password_hash)) {
    return res.status(401).json({ error: 'wrong_password', message: 'كلمة المرور الحالية غير صحيحة' });
  }

  if (await passwordHasher.compare(newPassword, user.password_hash)) {
    return res.status(400).json({ error: 'same_password', message: 'اختر كلمة مرور جديدة مختلفة' });
  }

  const passwordHash = await passwordHasher.hash(newPassword, 12);
  db.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?")
    .run(passwordHash, user.id);

  // ORBIT_REVOKE_ON_CHANGE_V1 (review M-h): other devices are signed out.
  const signedOut = revokeOtherSessionsForUser(user.id, req.sessionToken);
  logAction({ actorId: user.id, action: 'password_changed', targetType: 'user', targetId: user.id, meta: { otherSessionsRevoked: signedOut } });
  return res.json({ ok: true, message: 'تم تغيير كلمة المرور بنجاح وتسجيل الخروج من الأجهزة الأخرى' });
});

router.get('/sessions', requireAuth, (req, res) => {
  try {
    const info = orbitSessionTableInfo();
    if (!info || !info.user || !info.id) return res.json({ sessions: [] });

    const q = orbitSafeIdent;
    const fields = [`${q(info.id)} AS id`];
    if (info.token) fields.push(`${q(info.token)} AS token_hash`);
    if (info.created) fields.push(`${q(info.created)} AS created_at`);
    if (info.last) fields.push(`${q(info.last)} AS last_active`);
    if (info.ip) fields.push(`${q(info.ip)} AS ip_address`);
    if (info.ua) fields.push(`${q(info.ua)} AS user_agent`);
    if (info.expires) fields.push(`${q(info.expires)} AS expires_at`);
    if (info.revoked) fields.push(`${q(info.revoked)} AS revoked_at`);

    const where = [`${q(info.user)} = ?`];
    if (info.revoked) where.push(`${q(info.revoked)} IS NULL`);
    if (info.expires) where.push(`(${q(info.expires)} IS NULL OR datetime(${q(info.expires)}) > datetime('now'))`);

    const orderBy = info.last || info.created || info.id;
    const sql = `SELECT ${fields.join(', ')} FROM ${q(info.table)}
                 WHERE ${where.join(' AND ')}
                 ORDER BY ${q(orderBy)} DESC`;

    let rows = db.prepare(sql).all(req.user.id);
    const currentHash = hashToken(String(req.sessionToken || ''));

    rows = rows.map(r => ({
      id: String(r.id),
      device: r.user_agent || 'جهاز غير معروف',
      ip: r.ip_address || '',
      createdAt: r.created_at || null,
      lastActive: r.last_active || r.created_at || null,
      expiresAt: r.expires_at || null,
      current: !!(info.token && (r.token_hash === currentHash || r.token_hash === req.sessionToken))
    }));

    return res.json({ sessions: rows });
  } catch (err) {
    console.error('[sessions list error]', err);
    return res.status(500).json({ error: 'sessions_error', message: 'تعذر تحميل الجلسات النشطة' });
  }
});

router.delete('/sessions/:id', requireAuth, (req, res) => {
  try {
    const info = orbitSessionTableInfo();
    if (!info || !info.user || !info.id) {
      return res.status(404).json({ error: 'sessions_unavailable', message: 'إدارة الجلسات غير متاحة' });
    }

    const q = orbitSafeIdent;
    const row = db.prepare(
      `SELECT * FROM ${q(info.table)} WHERE ${q(info.id)} = ? AND ${q(info.user)} = ?`
    ).get(req.params.id, req.user.id);

    if (!row) return res.status(404).json({ error: 'not_found', message: 'الجلسة غير موجودة' });

    if (info.token) {
      const currentHash = hashToken(String(req.sessionToken || ''));
      const value = row[info.token];
      if (value === currentHash || value === req.sessionToken) {
        return res.status(400).json({
          error: 'current_session',
          message: 'هذه جلستك الحالية. استخدم زر تسجيل الخروج إذا أردت إنهاءها.'
        });
      }
    }

    db.prepare(
      `DELETE FROM ${q(info.table)} WHERE ${q(info.id)} = ? AND ${q(info.user)} = ?`
    ).run(req.params.id, req.user.id);

    logAction({
      actorId: req.user.id,
      action: 'session_revoked',
      targetType: 'session',
      targetId: req.params.id
    });

    return res.json({ ok: true });
  } catch (err) {
    console.error('[session revoke error]', err);
    return res.status(500).json({ error: 'session_revoke_error', message: 'تعذر إنهاء الجلسة' });
  }
});


// ---- 2FA recovery: 8-digit code sent to every login email of the account ----

// ---- ORBIT_ADMIN_2FA_ENROLL_V1 (review H1) ----
// An admin without 2FA cannot sign in, so 2FA is enrolled from the login page:
// step 1 checks the password and returns a QR code, step 2 checks the password and a
// code from the app and turns 2FA on. No session is created; the admin then signs in
// normally with the password and the 6-digit code. The owner gets an email each time.
async function orbitAdminForEnroll(req, res) {
  const email = String(req.body?.email || '').trim().toLowerCase(), password = String(req.body?.password || '');
  const bad = () => res.status(401).json({ error: 'invalid_credentials', message: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.' });
  if (!isValidEmail(email) || !password) { bad(); return null; }
  const wait = loginSecurity.blockedFor('login', email, req.ip);
  if (wait) { res.status(429).json(loginSecurity.tooManyMessage(wait)); return null; }
  const user = orbitFindUserByEmail(email);
  if (!user) { await passwordHasher.compare(password, ORBIT_DUMMY_HASH); loginSecurity.recordFailure('login', email, req.ip); bad(); return null; }
  if (!await passwordHasher.compare(password, user.password_hash)) { loginSecurity.recordFailure('login', email, req.ip); bad(); return null; }
  if (user.role !== 'admin' || user.status !== 'active' || !user.email_verified) { res.status(403).json({ error: 'not_allowed', message: 'هذه الخطوة لحسابات الإدارة فقط.' }); return null; }
  if (user.totp_enabled) { res.status(409).json({ error: 'already_enabled', message: 'التحقق الثنائي مفعّل مسبقًا. سجّل الدخول بالرمز.' }); return null; }
  return { user, email };
}
router.post('/admin-2fa/enroll/start', loginLimiter, twoFactorLimiter, async (req, res) => {
  const found = await orbitAdminForEnroll(req, res); if (!found) return;
  const secret = speakeasy.generateSecret({ name: `Orbit (${found.user.email})` });
  db.prepare('UPDATE users SET totp_pending_secret = ? WHERE id = ? AND totp_enabled = 0').run(secret.base32, found.user.id);
  const qr = await qrcode.toDataURL(secret.otpauth_url);
  logAction({ actorId: found.user.id, action: '2fa_setup_started', targetType: 'user', targetId: found.user.id, meta: { via: 'login_enroll' } });
  res.json({ ok: true, secret: secret.base32, qrCodeDataUrl: qr });
});
router.post('/admin-2fa/enroll/finish', loginLimiter, twoFactorLimiter, async (req, res) => {
  const found = await orbitAdminForEnroll(req, res); if (!found) return;
  const code = String(req.body?.code || '').trim();
  if (!/^\d{6}$/.test(code)) return res.status(400).json({ error: 'invalid_code', message: 'أدخل رمزًا من 6 أرقام.' });
  const pending = db.prepare('SELECT totp_pending_secret FROM users WHERE id = ?').get(found.user.id);
  if (!pending || !pending.totp_pending_secret) return res.status(400).json({ error: 'not_setup', message: 'ابدأ من خطوة إنشاء رمز QR.' });
  if (!consumeTotpCode({ userId: found.user.id, secret: pending.totp_pending_secret, token: code })) {
    loginSecurity.recordFailure('login', found.email, req.ip);
    return res.status(400).json({ error: 'invalid_code', message: 'الرمز غير صحيح. تأكد من وقت الهاتف وجرّب الرمز الجديد.' });
  }
  const r = db.prepare(`UPDATE users SET totp_secret = totp_pending_secret, totp_pending_secret = NULL, totp_enabled = 1
    WHERE id = ? AND totp_enabled = 0 AND totp_pending_secret = ?`).run(found.user.id, pending.totp_pending_secret);
  if (r.changes !== 1) return res.status(409).json({ error: 'activation_not_confirmed', message: 'تعذر التفعيل، أعد المحاولة.' });
  logAction({ actorId: found.user.id, action: '2fa_enabled', targetType: 'user', targetId: found.user.id, meta: { via: 'login_enroll' } });
  const html = '<div dir="rtl" style="font-family:Arial,sans-serif">تم تفعيل التحقق الثنائي (2FA) على حساب الإدارة ' + found.user.email + '. إذا لم تقم بذلك، تواصل مع الدعم فورًا.</div>';
  for (const to of orbitUserEmails(found.user)) { try { await sendMail({ to, subject: 'تم تفعيل التحقق الثنائي - Orbit', html }); } catch (e) { console.error('2FA enroll notice failed:', e.message); } }
  res.json({ ok: true, recoveryCodes: backupCodes.generate(found.user.id), message: 'تم تفعيل التحقق الثنائي. اطبع رموز الاستعادة واحفظها، ثم سجّل الدخول بكلمة المرور والرمز من التطبيق.' });
});

// ---- Printed recovery codes: how many are left, and renew (needs password + app code) ----
router.get('/2fa/recovery-codes', requireAuth, (req, res) => {
  res.json({ enabled: !!req.user.totp_enabled || !!req.user.totpEnabled, remaining: backupCodes.remaining(req.user.id) });
});
router.post('/2fa/recovery-codes', requireAuth, twoFactorLimiter, async (req, res) => {
  const user = db.prepare('SELECT id, password_hash, totp_enabled, totp_secret FROM users WHERE id = ?').get(req.user.id);
  if (!user || !user.totp_enabled || !user.totp_secret) return res.status(400).json({ error: 'not_enabled', message: 'فعّل التحقق الثنائي أولاً.' });
  if (!await passwordHasher.compare(String(req.body?.currentPassword || ''), user.password_hash)) return res.status(401).json({ error: 'wrong_password', message: 'كلمة المرور الحالية غير صحيحة' });
  const code = String(req.body?.code || '').trim();
  if (!/^\d{6}$/.test(code) || !consumeTotpCode({ userId: user.id, secret: user.totp_secret, token: code })) return res.status(401).json({ error: 'invalid_code', message: 'رمز التطبيق غير صحيح' });
  logAction({ actorId: user.id, action: '2fa_recovery_codes_renewed', targetType: 'user', targetId: user.id });
  res.json({ ok: true, recoveryCodes: backupCodes.generate(user.id) });
});

module.exports = router;
