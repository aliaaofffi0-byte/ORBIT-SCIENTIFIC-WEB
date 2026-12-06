const express = require('express');
const db = require('../db/connection');
const { attachUser, requireAuth } = require('../middleware/auth');
const { hasAnyCertificate, isEligibleForCategory, getEligibleCategories } = require('../utils/careerHub');
const { logAction } = require('../utils/audit');

const router = express.Router();

const CATEGORY_LABELS = {
  histopathology: { ar: 'علم الأمراض النسيجي', en: 'Histopathology' },
  bioinformatics: { ar: 'المعلوماتية الحيوية', en: 'Bioinformatics' },
  ai: { ar: 'الذكاء الاصطناعي', en: 'AI' },
  medical_research: { ar: 'البحث العلمي الطبي', en: 'Medical Research' },
  medical_labs: { ar: 'المختبرات الطبية', en: 'Medical Labs' },
  medical_sciences: { ar: 'العلوم الطبية', en: 'Medical Sciences' },
  digital_marketing: { ar: 'التسويق الرقمي', en: 'Digital Marketing' },
  startup_development: { ar: 'تطوير المشاريع الناشئة', en: 'Startup Development' },
};

// ---- Career hub status: is the section unlocked for this user, and for which fields ----
router.get('/status', attachUser, (req, res) => {
  if (!req.user) return res.json({ unlocked: false, eligibleCategories: [] });
  const unlocked = hasAnyCertificate(req.user.id);
  res.json({ unlocked, eligibleCategories: unlocked ? getEligibleCategories(req.user.id) : [] });
});

// ---- List jobs the current user is eligible to see (published + within their unlocked categories) ----
router.get('/jobs', requireAuth, (req, res) => {
  const eligibleCategories = getEligibleCategories(req.user.id);
  if (eligibleCategories.length === 0) {
    return res.json({ jobs: [], categories: CATEGORY_LABELS });
  }
  const placeholders = eligibleCategories.map(() => '?').join(',');
  const jobs = db.prepare(`
    SELECT j.*, c.title_ar AS related_course_title_ar, c.title_en AS related_course_title_en,
      (SELECT status FROM job_applications ja WHERE ja.job_id = j.id AND ja.user_id = ?) AS my_application_status
    FROM jobs j
    LEFT JOIN courses c ON c.id = j.related_course_id
    WHERE j.status = 'published' AND j.category IN (${placeholders})
      AND (j.application_deadline IS NULL OR datetime(j.application_deadline) >= datetime('now'))
    ORDER BY j.featured DESC, j.published_at DESC
  `).all(req.user.id, ...eligibleCategories);
  res.json({ jobs, categories: CATEGORY_LABELS });
});

// ---- Apply to a job (must be eligible for its category) ----
router.post('/jobs/:id/apply', requireAuth, (req, res) => {
  const job = db.prepare(`SELECT * FROM jobs WHERE id = ? AND status = 'published'`).get(req.params.id);
  if (!job) return res.status(404).json({ error: 'not_found' });
  if (!isEligibleForCategory(req.user.id, job.category)) {
    return res.status(403).json({ error: 'not_eligible', message: 'هذه الفرصة غير متاحة لك حاليًا - تحتاج شهادة في نفس المجال' });
  }
  const existing = db.prepare('SELECT 1 FROM job_applications WHERE job_id = ? AND user_id = ?').get(job.id, req.user.id);
  if (existing) return res.status(409).json({ error: 'already_applied' });

  db.prepare('INSERT INTO job_applications (job_id, user_id) VALUES (?, ?)').run(job.id, req.user.id);
  logAction({ actorId: req.user.id, action: 'job_application_submitted', targetType: 'job', targetId: job.id });
  res.status(201).json({ ok: true });
});

// ---- My applications ----
router.get('/applications/mine', requireAuth, (req, res) => {
  const rows = db.prepare(`
    SELECT ja.*, j.title_ar, j.title_en, j.company_name
    FROM job_applications ja JOIN jobs j ON j.id = ja.job_id
    WHERE ja.user_id = ? ORDER BY ja.applied_at DESC
  `).all(req.user.id);
  res.json({ applications: rows });
});

module.exports = router;
