require('dotenv').config();
require('./src/utils/asyncErrors'); // ORBIT_ASYNC_ERRORS_V1: async route errors go to the error handler instead of stopping the server
const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const path = require('path');
const fs = require('fs');

const { assertRuntimeSchema } = require('./src/db/runtime-schema-contract');
assertRuntimeSchema();

const { attachUser } = require('./src/middleware/auth');
// Runtime startup is intentionally read-only with respect to schema/catalog data.
// Apply migrations and seed data explicitly with `npm run migrate` / `npm run seed`.

const app = express();
app.set('trust proxy', 1); // needed behind Nginx/IIS reverse proxy for correct req.ip

// ORBIT_ALLOWED_ORIGINS_V1 (review H9): the site and dashboard addresses come from
// ALLOWED_ORIGINS in .env (comma-separated), so staging runs the same code as production.
const ORBIT_ALLOWED_ORIGINS = String(process.env.ALLOWED_ORIGINS || 'https://orbitiraq.com,https://www.orbitiraq.com,https://dashboard.orbitiraq.com')
  .split(',').map((o) => o.trim().replace(/\/+$/, '')).filter(Boolean);
const configuredOrigin = process.env.FRONTEND_URL || 'http://127.0.0.1:4000';
const localOrigins = new Set([
  configuredOrigin,
  'http://127.0.0.1:4000',
  'http://localhost:4000',
  'http://127.0.0.1:5500',
  'http://localhost:5500',
  ...ORBIT_ALLOWED_ORIGINS,
]);
app.use(cors({
  origin(origin, callback) {
    // Requests served by this same Express app have no cross-origin problem.
    if (!origin || localOrigins.has(origin)) return callback(null, true);
    const err = new Error('CORS request blocked');
    err.status = 403;
    err.code = 'cors_forbidden';
    return callback(err);
  },
  credentials: true,
}));
app.use(cookieParser());
app.disable('x-powered-by');
app.use((req,res,next)=>{ res.setHeader('X-Content-Type-Options','nosniff'); res.setHeader('Referrer-Policy','strict-origin-when-cross-origin'); res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()'); res.setHeader('X-Frame-Options','SAMEORIGIN'); next(); });
app.use((req, res, next) => { req.locale = ['ar','en'].includes(req.get('X-Orbit-Locale')) ? req.get('X-Orbit-Locale') : ((req.cookies && req.cookies.orbit_locale) || 'ar'); res.setHeader('Content-Language', req.locale); next(); });
app.use(express.json({ limit: '2mb' }));
app.use(function (err, req, res, next) { /* orbit-fix21-api-errors */ if (err && (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400))) return res.status(400).json({ error: 'bad_json', message: 'صيغة البيانات المرسلة غير صحيحة' }); if (err && err.type === 'entity.too.large') return res.status(413).json({ error: 'too_large', message: 'حجم البيانات كبير' }); return next(err); });
app.use(function (req, res, next) { /* orbit-monitor-server */ var u = String(req.originalUrl || ''); if (u.indexOf('/api') !== 0 || u.indexOf('/api/content/telemetry') === 0) return next(); var t0 = Date.now(); res.on('finish', function () { try { var ms = Date.now() - t0; var p = u.split('?')[0].replace(/\/\d+(?=\/|$)/g, '/:id').replace(/[0-9a-f]{16,}/gi, ':hash'); if (!global.orbitRecordServerEvent) return; if (res.statusCode >= 500) global.orbitRecordServerEvent({ kind: 'server_error', title: 'خطأ ' + res.statusCode + ' بالسيرفر: ' + req.method + ' ' + p, duration_ms: ms, detail: { status: res.statusCode } }); else if (ms > 3000) global.orbitRecordServerEvent({ kind: 'server_slow', title: 'السيرفر بطيء: ' + req.method + ' ' + p, duration_ms: ms, detail: { status: res.statusCode } }); } catch (e) {} }); next(); });
app.use(express.urlencoded({ extended: true }));
app.use(attachUser);

// ORBIT_GLOBAL_API_LIMITER_V1
// General protection against API flooding.
// Authentication endpoints retain their stricter dedicated limiter.
// ORBIT_RATE_LIMIT_TUNING_V2
const orbitApiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 2000,
  standardHeaders: true,
  legacyHeaders: false,
  // Health and runtime translation have their own handling.
  // Translation has a dedicated limiter in content.js, so it must not
  // consume the global API quota and block auth/student requests.
  skip: (req) =>
    req.path === '/health' ||
    req.path === '/auth/me' ||
    req.path === '/content/i18n/translate',
  message: {
    error: 'too_many_requests',
    message: 'طلبات كثيرة جدًا، يرجى المحاولة بعد قليل'
  }
});

app.use('/api', orbitApiLimiter);

// ORBIT_API_REQUEST_INTEGRITY_V1
// Blocks browser-based cross-site modification attempts while preserving
// Orbit public GET requests, multipart uploads and trusted dashboard requests.

const orbitTrustedOrigins = new Set(ORBIT_ALLOWED_ORIGINS);

app.use('/api', (req, res, next) => {
  const method = String(req.method || 'GET').toUpperCase();

  if (!['POST','PUT','PATCH','DELETE'].includes(method)) {
    return next();
  }

  const origin = String(req.get('Origin') || '').trim();
  const fetchSite = String(req.get('Sec-Fetch-Site') || '').toLowerCase();

  // A real browser trying to modify Orbit from another website is rejected.
  if (fetchSite === 'cross-site') {
    return res.status(403).json({
      error: 'cross_site_request_blocked',
      message: 'تم رفض الطلب لأسباب أمنية'
    });
  }

  // When browsers provide Origin it must belong to Orbit.
  if (origin && !orbitTrustedOrigins.has(origin)) {
    return res.status(403).json({
      error: 'untrusted_origin',
      message: 'مصدر الطلب غير مسموح'
    });
  }

  // Reject unexpected body formats without breaking JSON/forms/uploads.
  const contentLength = Number(req.get('Content-Length') || 0);
  const contentType = String(req.get('Content-Type') || '').toLowerCase();

  if (
    contentLength > 0 &&
    !contentType.startsWith('application/json') &&
    !contentType.startsWith('application/x-www-form-urlencoded') &&
    !contentType.startsWith('multipart/form-data')
  ) {
    return res.status(415).json({
      error: 'unsupported_content_type',
      message: 'نوع الطلب غير مسموح'
    });
  }

  next();
});


// Serve uploaded proof images (admin + owning user only would be ideal; kept simple here -
// see README security notes for hardening this in production).
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

// ORBIT_PROTECTED_PAYMENT_PROOFS_V1
// Payment proofs must never be publicly served.
// ORBIT_PROOFS_BLOCK_V2 (review M-i): payment proofs are never served as static files,
// however the path is written (%70roofs, //proofs, Proofs, ..).
app.use('/uploads', (req, res, next) => {
  let p = String(req.path || '');
  for (let i = 0; i < 3; i++) { try { const d = decodeURIComponent(p); if (d === p) break; p = d; } catch (e) { return res.status(400).end(); } }
  p = p.toLowerCase().replace(/\\/g, '/').replace(/\/{2,}/g, '/');
  if (/(^|\/)proofs(\/|$)/.test(p) || /(^|\/)\.\.?(\/|$)/.test(p) || /(^|\/)\./.test(p)) return res.status(403).json({ error: 'protected_file', message: 'هذا الملف محمي' });
  next();
});
app.use('/uploads/proofs', (_req, res) => {
  return res.status(403).json({
    error: 'protected_file',
    message: 'هذا الملف محمي'
  });
});

app.use('/uploads', express.static(uploadsDir));

// Serve approved public preview media. Full paid lectures remain protected by API/Bunny access rules.
const mediaDir = path.resolve(__dirname, '..', 'media');
if (fs.existsSync(mediaDir)) {
  app.use('/media', require('./src/middleware/privateMedia'));
  app.use('/media', express.static(mediaDir, {
    fallthrough: true,
    setHeaders(res) {
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.setHeader('X-Content-Type-Options', 'nosniff');
    },
  }));
}

app.use('/api/protected-files', require('./src/routes/protectedFiles'));
app.use('/api/auth', require('./src/routes/auth'));
app.use('/api/account-center', require('./src/routes/account-center'));
app.use('/api/courses', require('./src/routes/courses'));
// ORBIT_DYNAMIC_PAYMENT_METHODS_V1
app.use('/api/payment-methods', require('./src/routes/paymentMethods'));
app.use('/api/payments-v2', require('./src/routes/paymentsV2'));
app.use('/api/subscriptions', require('./src/routes/subscriptions'));
app.use('/api/membership', require('./src/routes/membership'));
app.use('/api/wallet', require('./src/routes/wallet'));
app.use('/api/competitions', require('./src/routes/competitions'));
// ORBIT_WEEKLY_MAGAZINE_CMS_V1
app.use('/api/magazine', require('./src/routes/magazine'));
app.use('/api/content', require('./src/routes/content'));
app.use('/api/learning', require('./src/routes/learning'));
app.use('/api/lms', require('./src/routes/lms'));
app.use('/api/career', require('./src/routes/career'));
app.use('/api/admin', require('./src/routes/admin'));
app.use('/api/anas', require('./src/routes/anas'));
// review M-b/M-q: the unused anas-v3 assistant (no page calls it) is no longer mounted.
app.use('/api/research-experts', require('./src/routes/researchExperts'));
// ORBIT_PUBLISH_PHASE1
app.use('/api/publish', require('./src/routes/publish'));


// ORBIT_EXPERT_CONVERSATIONS_V1
const expertConversationsRouter = require('./src/routes/expertConversations');
app.use('/api/expert-conversations', expertConversationsRouter);


// ORBIT_HEALTH_REVISION_V1 (review H9): version from package.json and the deployed Git commit
// (REVISION file written by the deploy script), so anyone can check which code is running.
const ORBIT_VERSION = (() => { try { return require('./package.json').version; } catch (e) { return 'unknown'; } })();
const ORBIT_REVISION = (() => { try { return fs.readFileSync(path.join(__dirname, 'REVISION'), 'utf8').trim().slice(0, 40); } catch (e) { return process.env.ORBIT_COMMIT || 'unknown'; } })();
app.get('/api/health', (req, res) => res.json({ ok: true, version: ORBIT_VERSION, commit: ORBIT_REVISION, time: new Date().toISOString() }));
// fix74 (third review, part 3 point 3): an outside monitor watches this URL too. It answers 503 when the
// last successful hourly database copy to Drive is older than 2 hours (or unknown), so a stopped cron,
// a failing upload or a dead server all reach the owner. The file holds only a Unix time, written by
// /root/orbit-offsite/hourly-db-upload.sh after each successful upload.
app.get('/api/health/backup', (req, res) => {
  const f = process.env.ORBIT_BACKUP_HEARTBEAT_FILE || '/var/lib/orbit-heartbeat/last-hourly-ok';
  const maxAge = Number(process.env.ORBIT_BACKUP_MAX_AGE_SECONDS || 7200);
  let t = 0; try { t = Number(String(require('fs').readFileSync(f, 'utf8')).trim()) || 0; } catch (e) {}
  const age = t ? Math.floor(Date.now() / 1000) - t : null;
  const ok = age !== null && age >= 0 && age <= maxAge;
  res.set('Cache-Control', 'no-store');
  res.status(ok ? 200 : 503).json({ ok, backup: ok ? 'fresh' : 'stale', age_minutes: age === null ? null : Math.floor(age / 60) });
});

// (review P3) The old ../frontend static mount was removed: nginx serves the pages.

// Centralized error handler - never leaks stack traces to the client, always logs server-side.
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err && err.code === 'cors_forbidden') {
    console.warn('[security] blocked cross-origin request');
    return res.status(403).json({
      error: 'untrusted_origin',
      message: 'مصدر الطلب غير مسموح'
    });
  }

  if (err && err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({
      error: 'file_too_large',
      message: 'حجم الملف يتجاوز الحد المسموح'
    });
  }
  console.error('[unhandled error]', err);

  if (err.message && err.message.includes('نوع الملف')) {
    return res.status(400).json({ error: 'invalid_file', message: err.message });
  }

  res.status(500).json({
    error: 'server_error',
    message: 'حدث خطأ غير متوقع'
  });
});

const PORT = process.env.PORT || 4010;
app.use('/api', function (req, res, next) { /* orbit-fix21-api-404 */ if (res.headersSent) return next(); res.status(404).json({ error: 'not_found', message: 'المسار غير موجود' }); });

app.listen(PORT, '127.0.0.1', () => {
  console.log(`[orbit] backend listening on 127.0.0.1:${PORT}`);
  // fix118: greeting e-mails for occasions and the new-year welcome offer (live backend only)
  try { if (require('./src/utils/occasionMailer').start()) console.log('[occasions] mailer on'); } catch (e) { console.error('[occasions] not started:', e.message); }
});
