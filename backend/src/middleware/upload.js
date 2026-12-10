const multer = require('multer');
const path = require('path');
const crypto = require('crypto');
const fs = require('fs');

const { execFileSync } = require('child_process');

// ORBIT_PROOF_SIGNATURE_VALIDATION_V1

function detectedMime(filePath) {
  try {
    return String(
      execFileSync(
        '/usr/bin/file',
        ['--brief', '--mime-type', filePath],
        { encoding: 'utf8', timeout: 3000 }
      )
    ).trim().toLowerCase();
  } catch (_) {
    return '';
  }
}

function validateProofSignature(file) {
  if (!file || !file.path) return false;

  const ext = path.extname(file.originalname || '').toLowerCase();
  const mime = detectedMime(file.path);

  const allowed = {
    '.jpg':  ['image/jpeg'],
    '.jpeg': ['image/jpeg'],
    '.png':  ['image/png'],
    '.webp': ['image/webp'],
    '.pdf':  ['application/pdf']
  };

  return Boolean(
    allowed[ext] &&
    allowed[ext].includes(mime)
  );
}

function proofSignatureGuard(req, res, next) {
  if (!req.file) return next();

  if (validateProofSignature(req.file)) {
    return next();
  }

  try {
    if (req.file.path && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }
  } catch (_) {}

  return res.status(400).json({
    error: 'invalid_file_signature',
    message: 'نوع ملف إثبات الدفع الحقيقي لا يطابق الامتداد أو الملف غير مسموح'
  });
}


const UPLOAD_DIR = path.join(__dirname, '..', '..', 'uploads', 'proofs');
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const name = crypto.randomBytes(16).toString('hex') + ext;
    cb(null, name);
  },
});

const ALLOWED = new Set(['.jpg', '.jpeg', '.png', '.webp', '.pdf']);

function fileFilter(req, file, cb) {
  const ext = path.extname(file.originalname).toLowerCase();
  if (!ALLOWED.has(ext)) {
    return cb(new Error('نوع الملف غير مسموح - يُقبل فقط JPG, PNG, WEBP, PDF'));
  }
  cb(null, true);
}

const uploadProof = multer({
  storage,
  fileFilter,
  limits: { fileSize: 8 * 1024 * 1024 }, // 8MB
});


// orbitProofDedupe: the same payment proof file cannot be used twice
const orbitProofDb = (() => { try { return require('../db'); } catch (e) { try { return require('../config/db'); } catch (e2) { return null; } } })();
function orbitProofHashDb() {
  let db = orbitProofDb; if (db && db.db) db = db.db; if (db && db.default) db = db.default;
  if (!db || typeof db.prepare !== 'function') { const D = require('better-sqlite3'); db = new D(path.join(__dirname, '..', '..', 'data', 'orbit.db')); }
  db.prepare("CREATE TABLE IF NOT EXISTS payment_proof_hashes (sha256 TEXT PRIMARY KEY, user_id INTEGER, route TEXT, file_name TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')))").run();
  return db;
}
function orbitProofDedupe(req, res, next) {
  try {
    if (!req.file || !req.file.path) return next();
    const h = crypto.createHash('sha256').update(fs.readFileSync(req.file.path)).digest('hex');
    const db = orbitProofHashDb();
    const prev = db.prepare('SELECT user_id, route, created_at FROM payment_proof_hashes WHERE sha256 = ?').get(h);
    if (prev) {
      try { fs.unlinkSync(req.file.path); } catch (e) {}
      return res.status(409).json({ error: 'duplicate_proof', message: 'إثبات الدفع هذا مستخدم بطلب سابق. ارفع إثبات التحويل الخاص بهذا الطلب، وإذا رُفض طلبك السابق وتريد إعادة إرساله تواصل مع الدعم.' });
    }
    db.prepare('INSERT INTO payment_proof_hashes (sha256, user_id, route, file_name) VALUES (?, ?, ?, ?)').run(h, req.user ? req.user.id : null, req.originalUrl.slice(0, 120), path.basename(req.file.path));
    next();
  } catch (e) { console.error('[orbitProofDedupe]', e.message); next(); }
}

module.exports = {
  uploadProof,
  UPLOAD_DIR,
  proofSignatureGuard: [proofSignatureGuard, orbitProofDedupe],
  orbitProofDedupe
};
