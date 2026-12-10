const multer = require('multer');
const path = require('path');
const crypto = require('crypto');
const fs = require('fs');

const { execFileSync } = require('child_process');
const { safePngFile } = require('./pngIntegrity');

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

  if (!(allowed[ext] && allowed[ext].includes(mime))) return false;
  // ORBIT_PNG_INTEGRITY_V1 (review H13): a PNG must end exactly at IEND.
  if (mime === 'image/png' && !safePngFile(file.path)) return false;
  return true;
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


// orbitProofDedupe: the same payment proof file cannot be used twice.
// ORBIT_PROOF_DEDUPE_V2 (review H13):
//  - uses the app's own database connection (DB_PATH), not a second hardcoded file;
//  - claims the hash atomically (INSERT OR IGNORE), so two parallel uploads of one file cannot both pass;
//  - releases the hash when the request does not succeed, so a rejected attempt can be retried;
//  - fails closed: if the check cannot run, the upload is refused instead of skipped.
function orbitProofDedupe(req, res, next) {
  if (!req.file || !req.file.path) return next();
  let h;
  try {
    const db = require('../db/connection');
    h = crypto.createHash('sha256').update(fs.readFileSync(req.file.path)).digest('hex');
    const claimed = db.prepare('INSERT OR IGNORE INTO payment_proof_hashes (sha256, user_id, route, file_name) VALUES (?, ?, ?, ?)')
      .run(h, req.user ? req.user.id : null, String(req.originalUrl || '').slice(0, 120), path.basename(req.file.path));
    if (claimed.changes !== 1) {
      try { fs.unlinkSync(req.file.path); } catch (e) {}
      return res.status(409).json({ error: 'duplicate_proof', message: 'إثبات الدفع هذا مستخدم بطلب سابق. ارفع إثبات التحويل الخاص بهذا الطلب، وإذا رُفض طلبك السابق وتريد إعادة إرساله تواصل مع الدعم.' });
    }
    res.on('finish', () => {
      if (res.statusCode < 400) return;
      try { db.prepare('DELETE FROM payment_proof_hashes WHERE sha256 = ? AND file_name = ?').run(h, path.basename(req.file.path)); } catch (e) { console.error('[orbitProofDedupe] release failed', e.message); }
    });
    next();
  } catch (e) {
    console.error('[orbitProofDedupe]', e.message);
    try { fs.unlinkSync(req.file.path); } catch (e2) {}
    return res.status(503).json({ error: 'proof_check_unavailable', message: 'تعذر فحص ملف الإثبات الآن. حاول مرة أخرى بعد دقيقة.' });
  }
}

module.exports = {
  uploadProof,
  UPLOAD_DIR,
  proofSignatureGuard: [proofSignatureGuard, orbitProofDedupe],
  orbitProofDedupe
};
