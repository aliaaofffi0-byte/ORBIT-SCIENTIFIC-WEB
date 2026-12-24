'use strict';

const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const db = require('../db/connection');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { uploadProof, proofSignatureGuard } = require('../middleware/upload');
const { clamavUploadGuard } = require('../middleware/clamavUploadGuard');
const { isActivePaymentMethod, normalizePaymentMethodCode } = require('../utils/paymentMethods');
const { logAction } = require('../utils/audit');

const router = express.Router();
const journalQuery = require('../utils/journalQuery'); // fix95

const ACCESS_PRICE_USD_CENTS = Number(process.env.ORBIT_PUBLISH_ACCESS_USD_CENTS || 500);
const ACCESS_DAYS = Number(process.env.ORBIT_PUBLISH_ACCESS_DAYS || 30);
const SUPPORT_PRICE_USD_CENTS = Number(process.env.ORBIT_PUBLISH_SUPPORT_USD_CENTS || 4900);

// Orbit Publish schema is prepared explicitly outside runtime startup.

function safeJson(value, fallback = []) {
  if (!value) return fallback;
  try { return JSON.parse(value); } catch (_) { return fallback; }
}

function activeAccess(userId) {
  const row = db.prepare(`
    SELECT *
    FROM orbit_publish_access
    WHERE user_id = ?
      AND status = 'active'
      AND datetime(expires_at) > datetime('now')
    LIMIT 1
  `).get(userId);

  if (!row) {
    db.prepare(`
      UPDATE orbit_publish_access
      SET status='expired', updated_at=datetime('now')
      WHERE user_id=? AND status='active'
        AND datetime(expires_at) <= datetime('now')
    `).run(userId);
  }
  return row || null;
}

function requirePublishAccess(req, res, next) {
  const access = activeAccess(req.user.id);
  if (!access) {
    return res.status(402).json({
      error: 'publish_access_required',
      message: 'يلزم تفعيل Orbit Journal Access قبل استخدام البحث',
      priceUsdCents: ACCESS_PRICE_USD_CENTS,
      accessDays: ACCESS_DAYS
    });
  }
  req.publishAccess = access;
  next();
}

function validQuartile(q) {
  const v = String(q || '').toUpperCase();
  return ['Q1','Q2','Q3','Q4'].includes(v) ? v : null;
}

function makeCaseCode() {
  const year = new Date().getUTCFullYear();
  for (let i = 0; i < 10; i++) {
    const token = crypto.randomBytes(3).toString('hex').toUpperCase();
    const code = `ORB-PUB-${year}-${token}`;
    if (!db.prepare('SELECT 1 FROM orbit_publish_cases WHERE case_code=?').get(code)) return code;
  }
  throw new Error('case_code_generation_failed');
}

function ownerCase(caseId, userId) {
  return db.prepare(`
    SELECT * FROM orbit_publish_cases
    WHERE id=? AND user_id=?
  `).get(Number(caseId), Number(userId));
}

const latestScimagoMetric = db.prepare(`
  SELECT
    scimago_source_id,
    year,
    sjr,
    h_index,
    best_quartile,
    coverage,
    categories_json,
    areas_json,
    area_quartiles_json,
    category_quartiles_json,
    source_label,
    source_url,
    updated_at
  FROM orbit_publish_scimago_metrics
  WHERE journal_id=?
  ORDER BY year DESC
  LIMIT 1
`);

function normalizeJournal(row) {
  if (!row) return row;

  const sm = row.id ? latestScimagoMetric.get(row.id) : null;

  const scimago = sm ? {
    sourceId: sm.scimago_source_id,
    year: sm.year,
    sjr: sm.sjr,
    hIndex: sm.h_index,
    bestQuartile: sm.best_quartile,
    coverage: sm.coverage,
    categories: safeJson(sm.categories_json, []),
    areas: safeJson(sm.areas_json, []),
    areaQuartiles: safeJson(sm.area_quartiles_json, {}),
    categoryQuartiles: safeJson(sm.category_quartiles_json, {}),
    sourceLabel: sm.source_label || 'SCImago SJR',
    sourceUrl: sm.source_url || 'https://www.scimagojr.com/',
    updatedAt: sm.updated_at,
    displayLabel: `SCImago SJR Best Quartile ${sm.year}`,
    disclaimer: 'SCImago SJR (based on Scopus data), not official Scopus CiteScore quartile'
  } : null;

  return {
    ...row,
    open_access: !!row.open_access,
    scopus_active: !!row.scopus_active,
    indexing: safeJson(row.indexing_json, []),
    scopus_related_titles: safeJson(row.scopus_related_titles_json, []),
    scopus_top_level: safeJson(row.scopus_top_level_json, []),
    scopus_subject_areas: safeJson(row.scopus_subject_areas_json, []),
    scimago
  };
}

// ORBIT_PUBLISH_SCIMAGO_API_2_3


// ORBIT_PUBLISH_SCOPUS_2_2

// ---------------------------------------------------------------------
// Public product configuration: prices/features only. NO journal data.
// ---------------------------------------------------------------------
router.get('/config', (_req, res) => {
  res.json({
    product: 'Orbit Publish',
    access: {
      priceUsdCents: ACCESS_PRICE_USD_CENTS,
      days: ACCESS_DAYS
    },
    publicationSupport: {
      priceUsdCents: SUPPORT_PRICE_USD_CENTS
    },
    dataPolicy: {
      freeSearch: false,
      journalSearchRequiresPaidAccess: true
    }
  });
});

// ---------------------------------------------------------------------
// Customer access / paywall
// ---------------------------------------------------------------------
router.get('/status', requireAuth, (req, res) => {
  const access = activeAccess(req.user.id);
  const pending = db.prepare(`
    SELECT id,payment_method,price_usd_cents,status,rejection_reason,created_at,reviewed_at
    FROM orbit_publish_access_requests
    WHERE user_id=?
    ORDER BY id DESC LIMIT 1
  `).get(req.user.id);

  const cases = db.prepare(`
    SELECT id,case_code,manuscript_title,status,payment_status,target_journal_name,
           created_at,updated_at
    FROM orbit_publish_cases
    WHERE user_id=?
    ORDER BY id DESC
    LIMIT 30
  `).all(req.user.id);

  res.json({
    access: access ? {
      active: true,
      startsAt: access.starts_at,
      expiresAt: access.expires_at
    } : { active: false },
    latestAccessRequest: pending || null,
    cases
  });
});

router.post(
  '/access/request',
  requireAuth,
  uploadProof.single('proof'),
  require('../utils/manualPayments').manualOrBalanceGuard,
  proofSignatureGuard,
  clamavUploadGuard,
  (req, res) => {
    const paymentMethod = normalizePaymentMethodCode(req.body?.paymentMethod);
    if (paymentMethod === 'orbit_balance') {
      // fix73: pay from Orbit balance (P2P) and activate at once.
      // fix74: one shared function (utils/publishAccess), an Idempotency-Key, and a duplicate window.
      const sp = require('../utils/p2pSpend');
      try {
        const key = sp.readKey(req);
        const out = db.transaction(() => { sp.claimKey(req.user.id, key, 'publish-access'); return require('../utils/publishAccess').payFromBalance(req.user.id); })();
        logAction({ actorId: req.user.id, action: 'orbit_publish_access_paid_balance', targetType: 'orbit_publish_access_request', targetId: out.requestId, meta: { priceUsdCents: out.price } });
        return res.status(201).json({ ok: true, requestId: out.requestId, status: 'active', expiresAt: out.expiresAt });
      } catch (e) { if (!e.status) console.error('[publish-access balance]', e); return res.status(Number(e.status) || 500).json({ error: e.error || 'p2p_payment_failed', message: e.status ? e.message : 'تعذر الدفع من الرصيد', expiresAt: e.expiresAt }); }
    }
    if (!isActivePaymentMethod(paymentMethod)) {
      return res.status(400).json({ error: 'invalid_payment_method', message: 'طريقة الدفع غير صالحة' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'missing_proof', message: 'يجب رفع إثبات التحويل' });
    }
    if (activeAccess(req.user.id)) {
      return res.status(409).json({ error: 'already_active', message: 'الوصول مفعل بالفعل' });
    }

    const existingPending = db.prepare(`
      SELECT id FROM orbit_publish_access_requests
      WHERE user_id=? AND status='pending'
      ORDER BY id DESC LIMIT 1
    `).get(req.user.id);
    if (existingPending) {
      return res.status(409).json({
        error: 'pending_request_exists',
        requestId: existingPending.id,
        message: 'لديك طلب تفعيل قيد المراجعة'
      });
    }

    const proofUrl = `/uploads/proofs/${req.file.filename}`;
    const info = db.prepare(`
      INSERT INTO orbit_publish_access_requests
        (user_id,payment_method,proof_image_url,price_usd_cents,status)
      VALUES (?,?,?,?, 'pending')
    `).run(req.user.id, paymentMethod, proofUrl, ACCESS_PRICE_USD_CENTS);

    logAction({
      actorId: req.user.id,
      action: 'orbit_publish_access_requested',
      targetType: 'orbit_publish_access_request',
      targetId: info.lastInsertRowid,
      meta: { paymentMethod, priceUsdCents: ACCESS_PRICE_USD_CENTS }
    });

    res.status(201).json({
      ok: true,
      requestId: info.lastInsertRowid,
      status: 'pending'
    });
  }
);

// ---------------------------------------------------------------------
// PAID Journal Explorer — server-side paywall
// ---------------------------------------------------------------------
router.get('/journals/search', requireAuth, requirePublishAccess, (req, res) => {
  let q = String(req.query.q || '').trim().slice(0, 300);
  let country = String(req.query.country || '').trim();
  let quartile = validQuartile(req.query.quartile);
  let indexing = String(req.query.indexing || '').trim().toLowerCase();
  let noApc = String(req.query.no_apc || '') === '1';
  let openAccess = String(req.query.open_access || '') === '1';
  // fix95: a request written in any dialect ("اريد مجلة Q1 بالطب البيطري بدون رسوم") becomes filters + subject words.
  // The filters chosen in the page stay as they are; the sentence only fills the empty ones.
  let understood = null, termGroups = [];
  if (q && journalQuery.looksNatural(q)) {
    const p = journalQuery.parse(q);
    if (p.understood) {
      if (!quartile && p.quartile) quartile = p.quartile;
      if (!indexing && p.indexing) indexing = p.indexing;
      if (!country && p.country) country = p.country;
      if (!noApc && p.noApc) noApc = true;
      if (!openAccess && p.openAccess) openAccess = true;
      termGroups = p.terms.slice(0, 6);
      understood = { labels: p.labels, unknown: p.unknown };
      q = '';
    } else if (/[\u0600-\u06ff]/.test(q)) {
      understood = { labels: [], unknown: p.unknown };
    }
  }
  const limit = Math.min(Math.max(Number(req.query.limit || 30), 1), 100);
  const offset = Math.max(Number(req.query.offset || 0), 0);

  const where = [];
  const args = [];

  if (q) {
    const compactIssn = q.replace(/[^0-9Xx]/g, '').toUpperCase();
    const isIssnQuery = compactIssn.length === 8;

    const normalizedIssnClause = isIssnQuery ? `
      OR REPLACE(UPPER(COALESCE(issn,'')), '-', '') = ?
      OR REPLACE(UPPER(COALESCE(eissn,'')), '-', '') = ?
      OR REPLACE(UPPER(COALESCE(scopus_issn,'')), '-', '') = ?
      OR REPLACE(UPPER(COALESCE(scopus_eissn,'')), '-', '') = ?
      OR REPLACE(UPPER(COALESCE(crossref_issn,'')), '-', '') = ?
    ` : '';

    where.push(`(
      title LIKE ? OR alternative_title LIKE ? OR issn LIKE ? OR eissn LIKE ?
      OR publisher LIKE ? OR subjects LIKE ? OR scope LIKE ?
      OR scopus_source_id LIKE ? OR scopus_issn LIKE ? OR scopus_eissn LIKE ? OR scopus_asjc_codes LIKE ?
      OR crossref_title LIKE ? OR crossref_publisher LIKE ? OR crossref_issn LIKE ?
      ${normalizedIssnClause}
    )`);

    const like = `%${q}%`;

    args.push(
      like, like, like, like, like, like, like,
      like, like, like, like,
      like, like, like
    );

    if (isIssnQuery) {
      args.push(
        compactIssn,
        compactIssn,
        compactIssn,
        compactIssn,
        compactIssn
      );
    }
  }
  termGroups.forEach((group) => {
    const ors = [];
    group.slice(0, 4).forEach((w) => {
      ors.push(`title LIKE ? OR alternative_title LIKE ? OR subjects LIKE ? OR scope LIKE ? OR COALESCE(scopus_subject_areas_json,'') LIKE ? OR COALESCE(crossref_title,'') LIKE ?`);
      for (let i = 0; i < 6; i++) args.push(`%${w}%`);
    });
    if (ors.length) where.push(`(${ors.join(' OR ')})`);
  });
  if (country) {
    where.push(`country LIKE ?`);
    args.push(`%${country}%`);
  }
  if (quartile) {
    where.push(`latest_quartile=?`);
    args.push(quartile);
  }
  if (indexing === 'scopus') {
    where.push(`scopus_active=1`);
  } else if (indexing) {
    where.push(`LOWER(COALESCE(indexing_json,'')) LIKE ?`);
    args.push(`%${indexing}%`);
  }
  if (noApc) {
    where.push(`apc_usd=0`);
  }
  if (openAccess) {
    where.push(`open_access=1`);
  }

  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const count = db.prepare(`SELECT COUNT(*) c FROM orbit_publish_journals ${clause}`).get(...args).c;
  const rows = db.prepare(`
    SELECT id,title,alternative_title,issn,eissn,publisher,country,subjects,
           website,language,open_access,apc_usd,indexing_json,scopus_active,
           latest_quartile,latest_year,source_label,source_updated_at,
           scopus_source_id,scopus_issn,scopus_eissn,scopus_status,scopus_coverage,scopus_discontinued,
           scopus_languages,scopus_medline_source,scopus_open_access_status,
           scopus_articles_in_press,scopus_source_type,scopus_title_history_note,
           scopus_related_titles_json,scopus_main_publisher,scopus_asjc_codes,
           scopus_top_level_json,scopus_subject_areas_json,scopus_snapshot_date,
           scopus_final_coverage_year,scopus_final_coverage_volume,
           scopus_final_coverage_issue,scopus_final_coverage_pages,
           crossref_issn,crossref_title,crossref_publisher,
           crossref_status,crossref_checked_at
    FROM orbit_publish_journals
    ${clause}
    ORDER BY
      ${q ? `
      /* ORBIT_PUBLISH_RELEVANCE_V1 */
      CASE
        WHEN LOWER(COALESCE(title,'')) = LOWER(?) THEN 0
        WHEN LOWER(COALESCE(crossref_title,'')) = LOWER(?) THEN 1

        WHEN REPLACE(UPPER(COALESCE(issn,'')), '-', '')
             = REPLACE(UPPER(?), '-', '') THEN 2

        WHEN REPLACE(UPPER(COALESCE(eissn,'')), '-', '')
             = REPLACE(UPPER(?), '-', '') THEN 2

        WHEN REPLACE(UPPER(COALESCE(scopus_issn,'')), '-', '')
             = REPLACE(UPPER(?), '-', '') THEN 2

        WHEN REPLACE(UPPER(COALESCE(scopus_eissn,'')), '-', '')
             = REPLACE(UPPER(?), '-', '') THEN 2

        WHEN REPLACE(UPPER(COALESCE(crossref_issn,'')), '-', '')
             = REPLACE(UPPER(?), '-', '') THEN 2

        WHEN LOWER(COALESCE(title,'')) LIKE LOWER(?) THEN 3
        WHEN LOWER(COALESCE(crossref_title,'')) LIKE LOWER(?) THEN 4

        ELSE 5
      END,
      ` : ''}
      CASE latest_quartile
        WHEN 'Q1' THEN 1 WHEN 'Q2' THEN 2 WHEN 'Q3' THEN 3 WHEN 'Q4' THEN 4
        ELSE 9
      END,
      title COLLATE NOCASE
    LIMIT ? OFFSET ?
  `).all(
      ...args,
      ...(q ? [
        q, q,
        q, q, q, q, q,
        `${q}%`,
        `${q}%`
      ] : []),
      limit,
      offset
    );

  res.json({
    count,
    limit,
    offset,
    understood,
    results: rows.map(normalizeJournal)
  });
});


// ---------------------------------------------------------------------
// Saved Journals — Phase 2.5
// ---------------------------------------------------------------------

router.get('/journals/saved', requireAuth, requirePublishAccess, (req, res) => {
  const rows = db.prepare(`
    SELECT
      j.*,
      s.created_at AS saved_at
    FROM orbit_publish_saved_journals s
    JOIN orbit_publish_journals j
      ON j.id = s.journal_id
    WHERE s.user_id = ?
    ORDER BY s.created_at DESC, s.id DESC
  `).all(req.user.id);

  res.json({
    journals: rows.map(normalizeJournal),
    count: rows.length
  });
});

router.post('/journals/:id/save', requireAuth, requirePublishAccess, (req, res) => {
  const journalId = Number(req.params.id);

  if (!Number.isInteger(journalId) || journalId <= 0) {
    return res.status(400).json({ error: 'invalid_journal_id' });
  }

  const journal = db.prepare(`
    SELECT id
    FROM orbit_publish_journals
    WHERE id = ?
  `).get(journalId);

  if (!journal) {
    return res.status(404).json({ error: 'journal_not_found' });
  }

  db.prepare(`
    INSERT OR IGNORE INTO orbit_publish_saved_journals
      (user_id, journal_id)
    VALUES (?, ?)
  `).run(req.user.id, journalId);

  res.json({
    ok: true,
    saved: true,
    journalId
  });
});

router.delete('/journals/:id/save', requireAuth, requirePublishAccess, (req, res) => {
  const journalId = Number(req.params.id);

  if (!Number.isInteger(journalId) || journalId <= 0) {
    return res.status(400).json({ error: 'invalid_journal_id' });
  }

  db.prepare(`
    DELETE FROM orbit_publish_saved_journals
    WHERE user_id = ? AND journal_id = ?
  `).run(req.user.id, journalId);

  res.json({
    ok: true,
    saved: false,
    journalId
  });
});

// ORBIT_PUBLISH_SAVED_JOURNALS_2_5

router.get('/journals/:id', requireAuth, requirePublishAccess, (req, res) => {
  const journal = db.prepare(`SELECT * FROM orbit_publish_journals WHERE id=?`).get(Number(req.params.id));
  if (!journal) return res.status(404).json({ error: 'journal_not_found' });

  const history = db.prepare(`
    SELECT year,category,quartile,citescore,percentile,source_label,source_url
    FROM orbit_publish_journal_history
    WHERE journal_id=?
    ORDER BY year DESC, category COLLATE NOCASE
  `).all(journal.id);

  res.json({ journal: normalizeJournal(journal), history });
});

router.post('/journals/compare', requireAuth, requirePublishAccess, (req, res) => {
  const ids = Array.isArray(req.body?.ids)
    ? req.body.ids.map(Number).filter(Number.isFinite).slice(0, 4)
    : [];
  if (ids.length < 2) return res.status(400).json({ error: 'choose_at_least_two' });

  const placeholders = ids.map(() => '?').join(',');
  const rows = db.prepare(`
    SELECT * FROM orbit_publish_journals WHERE id IN (${placeholders})
  `).all(...ids);

  res.json({ journals: rows.map(normalizeJournal) });
});

// ---------------------------------------------------------------------
// Publication support — independent payment from $5 Journal Access
// ---------------------------------------------------------------------
router.post(
  '/publication/request',
  requireAuth,
  uploadProof.single('proof'),
  require('../utils/manualPayments').manualOrBalanceGuard,
  proofSignatureGuard,
  clamavUploadGuard,
  (req, res) => {
    const paymentMethod = normalizePaymentMethodCode(req.body?.paymentMethod);
    const fromBalance = paymentMethod === 'orbit_balance';   // fix73: P2P
    if (!fromBalance && !isActivePaymentMethod(paymentMethod)) {
      return res.status(400).json({ error: 'invalid_payment_method', message: 'طريقة الدفع غير صالحة' });
    }
    if (!fromBalance && !req.file) return res.status(400).json({ error: 'missing_proof' });

    const researcherName = String(req.body?.researcherName || '').trim();
    const email = String(req.body?.email || req.user.email || '').trim();
    const manuscriptTitle = String(req.body?.manuscriptTitle || '').trim();

    if (!researcherName || !email || !manuscriptTitle) {
      return res.status(400).json({
        error: 'missing_required_fields',
        message: 'اسم الباحث والبريد وعنوان البحث مطلوبة'
      });
    }

    const caseCode = makeCaseCode();
    const proofUrl = req.file ? `/uploads/proofs/${req.file.filename}` : null;
    const rawJournalId = req.body?.targetJournalId;
    const targetJournalId = rawJournalId === undefined || rawJournalId === null || String(rawJournalId).trim() === '' || String(rawJournalId).trim() === '0'
      ? null : Number(rawJournalId);
    let targetJournalName = String(req.body?.targetJournalName || '').trim() || null;

    // fix74 (third review, part 1 point 1): the target journal is checked BEFORE any money moves.
    // An unknown id used to fail the insert (foreign key) after the balance was taken, inside a
    // hand-opened BEGIN with no ROLLBACK.
    if (targetJournalId !== null) {
      const j = Number.isInteger(targetJournalId) && targetJournalId > 0
        ? db.prepare('SELECT title FROM orbit_publish_journals WHERE id=?').get(targetJournalId) : null;
      if (!j) {
        if (req.file) { try { require('fs').unlinkSync(req.file.path); } catch (e) {} }
        return res.status(400).json({ error: 'journal_not_found', message: 'المجلة المختارة غير موجودة. اختر مجلة من القائمة أو اترك الحقل فارغاً.' });
      }
      targetJournalName = j.title;
    }

    const maxApc = req.body?.maxApcUsd !== undefined && req.body?.maxApcUsd !== '' ? Number(req.body.maxApcUsd) : null;
    // fix118: the price kept on the case is what is charged (the new-year offer for new accounts)
    const casePrice = fromBalance ? require('../utils/promo').apply(req.user.id, SUPPORT_PRICE_USD_CENTS) : SUPPORT_PRICE_USD_CENTS;
    const insertCase = (proofForCase) => db.prepare(`
      INSERT INTO orbit_publish_cases (
        case_code,user_id,researcher_name,email,phone,country,university,college,
        department,academic_degree,orcid,manuscript_title,research_field,
        specialization,article_type,study_type,preferred_quartile,max_apc_usd,
        target_journal_id,target_journal_name,prior_submission,prior_journal,
        prior_manuscript_id,prior_decision,payment_method,proof_image_url,
        support_price_usd_cents,status,payment_status
      ) VALUES (
        ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,
        ?,?
      )
    `).run(
      caseCode, req.user.id, researcherName, email,
      String(req.body?.phone || '').trim() || null,
      String(req.body?.country || '').trim() || null,
      String(req.body?.university || '').trim() || null,
      String(req.body?.college || '').trim() || null,
      String(req.body?.department || '').trim() || null,
      String(req.body?.academicDegree || '').trim() || null,
      String(req.body?.orcid || '').trim() || null,
      manuscriptTitle,
      String(req.body?.researchField || '').trim() || null,
      String(req.body?.specialization || '').trim() || null,
      String(req.body?.articleType || '').trim() || null,
      String(req.body?.studyType || '').trim() || null,
      validQuartile(req.body?.preferredQuartile),
      Number.isFinite(maxApc) ? maxApc : null,
      targetJournalId,
      targetJournalName,
      String(req.body?.priorSubmission || '') === '1' ? 1 : 0,
      String(req.body?.priorJournal || '').trim() || null,
      String(req.body?.priorManuscriptId || '').trim() || null,
      String(req.body?.priorDecision || '').trim() || null,
      paymentMethod,
      proofForCase,
      casePrice,
      fromBalance ? 'preparing' : 'payment_pending',
      fromBalance ? 'approved' : 'pending'
    );
    const insertEvent = (caseId) => db.prepare(`
      INSERT INTO orbit_publish_events(case_id,user_id,event_type,status_to,note)
      VALUES (?,?,?,?,?)
    `).run(caseId, req.user.id, 'case_created', fromBalance ? 'preparing' : 'payment_pending', fromBalance ? 'Publication support paid from Orbit balance' : 'Publication support payment submitted');

    // fix74: one db.transaction for the payment, the case and its event. Any error rolls ALL of it
    // back (better-sqlite3 rolls back on throw), so the balance is never taken without a case and
    // the connection is never left inside an open transaction.
    // Repeats: an Idempotency-Key is claimed in the same transaction, and a second balance-paid
    // case from the same account inside the duplicate window is refused (409 duplicate_request).
    let info;
    const sp = require('../utils/p2pSpend');
    try {
      const key = fromBalance ? sp.readKey(req) : null;
      info = db.transaction(() => {
        let proofForCase = proofUrl;
        if (fromBalance) {
          sp.claimKey(req.user.id, key, 'publish-case');
          proofForCase = 'orbit-balance:' + sp.spend(req.user.id, casePrice, 'publish-case:' + caseCode, { dedupe: 'publish-case:' });
        }
        const r = insertCase(proofForCase);
        insertEvent(r.lastInsertRowid);
        return r;
      })();
    } catch (e) {
      if (req.file) { try { require('fs').unlinkSync(req.file.path); } catch (x) {} }
      if (e && e.status) return res.status(Number(e.status)).json({ error: e.error || 'p2p_payment_failed', message: e.message });
      console.error('[publication/request]', e);
      return res.status(500).json({ error: 'server_error', message: 'تعذر إنشاء الطلب، وما انخصم أي مبلغ. حاول مرة ثانية.' });
    }

    logAction({
      actorId: req.user.id,
      action: 'orbit_publish_case_created',
      targetType: 'orbit_publish_case',
      targetId: info.lastInsertRowid,
      meta: { caseCode, priceUsdCents: SUPPORT_PRICE_USD_CENTS }
    });

    res.status(201).json({
      ok: true,
      caseId: info.lastInsertRowid,
      caseCode,
      status: fromBalance ? 'preparing' : 'payment_pending'
    });
  }
);

router.get('/cases/mine', requireAuth, (req, res) => {
  const rows = db.prepare(`
    SELECT id,case_code,manuscript_title,status,payment_status,target_journal_name,
           created_at,updated_at
    FROM orbit_publish_cases
    WHERE user_id=?
    ORDER BY id DESC
  `).all(req.user.id);
  res.json({ cases: rows });
});

router.get('/cases/:id', requireAuth, (req, res) => {
  const row = ownerCase(req.params.id, req.user.id);
  if (!row) return res.status(404).json({ error: 'case_not_found' });

  const decisions = db.prepare(`
    SELECT id,decision,decision_date,primary_reason,secondary_reasons_json,
           orbit_review_json,user_notes,reviewed_at,created_at
    FROM orbit_publish_decisions
    WHERE case_id=?
    ORDER BY id DESC
  `).all(row.id).map(d => ({
    ...d,
    secondary_reasons: safeJson(d.secondary_reasons_json, []),
    orbit_review: safeJson(d.orbit_review_json, null)
  }));

  const events = db.prepare(`
    SELECT event_type,status_from,status_to,note,created_at
    FROM orbit_publish_events
    WHERE case_id=?
    ORDER BY id DESC
  `).all(row.id);

  res.json({ case: row, decisions, events });
});

router.post('/cases/:id/status', requireAuth, (req, res) => {
  const row = ownerCase(req.params.id, req.user.id);
  if (!row) return res.status(404).json({ error: 'case_not_found' });

  const allowed = new Set([
    'submitted','with_editor','under_review','minor_revision','major_revision',
    'resubmitted','accepted','rejected','production','published'
  ]);
  const status = String(req.body?.status || '');
  if (!allowed.has(status)) return res.status(400).json({ error: 'invalid_status' });
  if (row.payment_status !== 'approved') return res.status(403).json({ error: 'payment_not_approved' });

  db.transaction(() => {
    db.prepare(`
      UPDATE orbit_publish_cases SET status=?,updated_at=datetime('now') WHERE id=?
    `).run(status, row.id);
    db.prepare(`
      INSERT INTO orbit_publish_events(case_id,user_id,event_type,status_from,status_to,note)
      VALUES (?,?,?,?,?,?)
    `).run(row.id, req.user.id, 'status_changed', row.status, status, String(req.body?.note || '').trim() || null);
  })();

  res.json({ ok: true, status });
});

router.post('/cases/:id/decision', requireAuth, (req, res) => {
  const row = ownerCase(req.params.id, req.user.id);
  if (!row) return res.status(404).json({ error: 'case_not_found' });
  if (row.payment_status !== 'approved') return res.status(403).json({ error: 'payment_not_approved' });

  const decision = String(req.body?.decision || '');
  if (!['accepted','minor_revision','major_revision','rejected','other'].includes(decision)) {
    return res.status(400).json({ error: 'invalid_decision' });
  }

  const statusMap = {
    accepted: 'accepted',
    minor_revision: 'minor_revision',
    major_revision: 'major_revision',
    rejected: 'rejected',
    other: row.status
  };
  const nextStatus = statusMap[decision];

  const info = db.transaction(() => {
    const r = db.prepare(`
      INSERT INTO orbit_publish_decisions
        (case_id,decision,decision_date,editor_letter_text,user_notes)
      VALUES (?,?,?,?,?)
    `).run(
      row.id,
      decision,
      String(req.body?.decisionDate || '').trim() || null,
      String(req.body?.editorLetterText || '').trim() || null,
      String(req.body?.userNotes || '').trim() || null
    );

    if (nextStatus && nextStatus !== row.status) {
      db.prepare(`UPDATE orbit_publish_cases SET status=?,updated_at=datetime('now') WHERE id=?`)
        .run(nextStatus, row.id);
      db.prepare(`
        INSERT INTO orbit_publish_events(case_id,user_id,event_type,status_from,status_to,note)
        VALUES (?,?,?,?,?,?)
      `).run(row.id, req.user.id, 'decision_received', row.status, nextStatus, decision);
    }
    return r.lastInsertRowid;
  })();

  res.status(201).json({ ok: true, decisionId: info, status: nextStatus });
});

// ---------------------------------------------------------------------
// Admin: payments, cases, journal database
// ---------------------------------------------------------------------
router.get('/admin/access-requests', requireAdmin, (req, res) => {
  const status = ['pending','approved','rejected'].includes(String(req.query.status))
    ? String(req.query.status) : 'pending';
  const rows = db.prepare(`
    SELECT r.*,u.first_name,u.last_name,u.email,u.phone
    FROM orbit_publish_access_requests r
    JOIN users u ON u.id=r.user_id
    WHERE r.status=?
    ORDER BY r.id DESC
  `).all(status);
  res.json({ requests: rows });
});

router.post('/admin/access-requests/:id/approve', requireAdmin, (req, res) => {
  const request = db.prepare(`
    SELECT * FROM orbit_publish_access_requests WHERE id=?
  `).get(Number(req.params.id));
  if (!request) return res.status(404).json({ error: 'request_not_found' });
  if (request.status !== 'pending') return res.status(409).json({ error: 'already_reviewed' });

  const current = db.prepare(`SELECT * FROM orbit_publish_access WHERE user_id=?`).get(request.user_id);
  const now = new Date();
  const base = current && current.status === 'active' && new Date(current.expires_at).getTime() > now.getTime()
    ? new Date(current.expires_at) : now;
  const expires = new Date(base.getTime() + ACCESS_DAYS * 86400000).toISOString();

  db.transaction(() => {
    db.prepare(`
      UPDATE orbit_publish_access_requests
      SET status='approved',reviewed_by=?,reviewed_at=datetime('now'),updated_at=datetime('now')
      WHERE id=?
    `).run(req.user.id, request.id);

    db.prepare(`
      INSERT INTO orbit_publish_access(user_id,request_id,status,starts_at,expires_at)
      VALUES (?,?, 'active', datetime('now'), ?)
      ON CONFLICT(user_id) DO UPDATE SET
        request_id=excluded.request_id,
        status='active',
        starts_at=datetime('now'),
        expires_at=excluded.expires_at,
        updated_at=datetime('now')
    `).run(request.user_id, request.id, expires);
  })();

  logAction({
    actorId: req.user.id,
    action: 'orbit_publish_access_approved',
    targetType: 'orbit_publish_access_request',
    targetId: request.id,
    meta: { userId: request.user_id, expiresAt: expires }
  });

  res.json({ ok: true, expiresAt: expires });
});

router.post('/admin/access-requests/:id/reject', requireAdmin, (req, res) => {
  const reason = String(req.body?.reason || '').trim();
  const result = db.prepare(`
    UPDATE orbit_publish_access_requests
    SET status='rejected',rejection_reason=?,reviewed_by=?,reviewed_at=datetime('now'),updated_at=datetime('now')
    WHERE id=? AND status='pending'
  `).run(reason || null, req.user.id, Number(req.params.id));
  if (!result.changes) return res.status(404).json({ error: 'pending_request_not_found' });
  res.json({ ok: true });
});

router.get('/admin/cases', requireAdmin, (req, res) => {
  const paymentStatus = ['pending','approved','rejected'].includes(String(req.query.payment_status))
    ? String(req.query.payment_status) : null;
  const rows = paymentStatus
    ? db.prepare(`
        SELECT c.*,u.first_name,u.last_name,u.email AS account_email
        FROM orbit_publish_cases c JOIN users u ON u.id=c.user_id
        WHERE c.payment_status=?
        ORDER BY c.id DESC
      `).all(paymentStatus)
    : db.prepare(`
        SELECT c.*,u.first_name,u.last_name,u.email AS account_email
        FROM orbit_publish_cases c JOIN users u ON u.id=c.user_id
        ORDER BY c.id DESC LIMIT 300
      `).all();
  res.json({ cases: rows });
});

router.post('/admin/cases/:id/approve', requireAdmin, (req, res) => {
  const row = db.prepare('SELECT * FROM orbit_publish_cases WHERE id=?').get(Number(req.params.id));
  if (!row) return res.status(404).json({ error: 'case_not_found' });
  if (row.payment_status !== 'pending') return res.status(409).json({ error: 'already_reviewed' });

  db.transaction(() => {
    db.prepare(`
      UPDATE orbit_publish_cases
      SET payment_status='approved',status='preparing',reviewed_by=?,reviewed_at=datetime('now'),
          activated_at=datetime('now'),updated_at=datetime('now')
      WHERE id=?
    `).run(req.user.id, row.id);
    db.prepare(`
      INSERT INTO orbit_publish_events(case_id,user_id,event_type,status_from,status_to,note)
      VALUES (?,?,?,?,?,?)
    `).run(row.id, req.user.id, 'payment_approved', row.status, 'preparing', 'Publication support activated');
  })();
  res.json({ ok: true, status: 'preparing' });
});

router.post('/admin/cases/:id/reject', requireAdmin, (req, res) => {
  const reason = String(req.body?.reason || '').trim();
  const result = db.prepare(`
    UPDATE orbit_publish_cases
    SET payment_status='rejected',payment_rejection_reason=?,reviewed_by=?,reviewed_at=datetime('now'),
        updated_at=datetime('now')
    WHERE id=? AND payment_status='pending'
  `).run(reason || null, req.user.id, Number(req.params.id));
  if (!result.changes) return res.status(404).json({ error: 'pending_case_not_found' });
  res.json({ ok: true });
});

router.post('/admin/decisions/:id/review', requireAdmin, (req, res) => {
  const primaryReason = String(req.body?.primaryReason || '').trim() || null;
  const secondaryReasons = Array.isArray(req.body?.secondaryReasons) ? req.body.secondaryReasons : [];
  const orbitReview = req.body?.orbitReview && typeof req.body.orbitReview === 'object'
    ? req.body.orbitReview : null;

  const result = db.prepare(`
    UPDATE orbit_publish_decisions
    SET primary_reason=?,secondary_reasons_json=?,orbit_review_json=?,
        reviewed_by=?,reviewed_at=datetime('now'),updated_at=datetime('now')
    WHERE id=?
  `).run(
    primaryReason,
    JSON.stringify(secondaryReasons),
    orbitReview ? JSON.stringify(orbitReview) : null,
    req.user.id,
    Number(req.params.id)
  );
  if (!result.changes) return res.status(404).json({ error: 'decision_not_found' });
  res.json({ ok: true });
});


// =====================================================================
// ORBIT_PUBLISH_ADMIN_CONTROL_CENTER_V1
// Additional admin-only monitoring/control endpoints.
// Existing customer/publication routes remain unchanged.
// =====================================================================

router.get('/admin/dashboard', requireAdmin, (_req, res) => {
  const journals = db.prepare(`
    SELECT
      COUNT(*) total,
      SUM(CASE WHEN scopus_active=1 THEN 1 ELSE 0 END) scopus_active,
      SUM(CASE WHEN open_access=1 THEN 1 ELSE 0 END) open_access,
      SUM(CASE WHEN apc_usd=0 THEN 1 ELSE 0 END) no_apc,
      SUM(CASE WHEN apc_usd IS NULL THEN 1 ELSE 0 END) apc_unknown,
      SUM(CASE WHEN latest_quartile='Q1' THEN 1 ELSE 0 END) q1,
      SUM(CASE WHEN latest_quartile='Q2' THEN 1 ELSE 0 END) q2,
      SUM(CASE WHEN latest_quartile='Q3' THEN 1 ELSE 0 END) q3,
      SUM(CASE WHEN latest_quartile='Q4' THEN 1 ELSE 0 END) q4,
      SUM(CASE WHEN crossref_status='success' THEN 1 ELSE 0 END) crossref_success,
      SUM(CASE WHEN crossref_status='not_found' THEN 1 ELSE 0 END) crossref_not_found,
      SUM(CASE WHEN crossref_status NOT IN ('success','not_found')
                    AND crossref_status IS NOT NULL THEN 1 ELSE 0 END) crossref_other,
      MAX(crossref_checked_at) last_crossref_checked
    FROM orbit_publish_journals
  `).get();

  const access = db.prepare(`
    SELECT
      (SELECT COUNT(*) FROM orbit_publish_access_requests WHERE status='pending')
        pending_requests,
      (SELECT COUNT(*) FROM orbit_publish_access_requests WHERE status='approved')
        approved_requests,
      (SELECT COUNT(*) FROM orbit_publish_access_requests WHERE status='rejected')
        rejected_requests,
      (SELECT COUNT(*) FROM orbit_publish_access
        WHERE status='active'
        AND datetime(expires_at) > datetime('now'))
        active_access,
      (SELECT COUNT(*) FROM orbit_publish_access
        WHERE status='active'
        AND datetime(expires_at) <= datetime('now'))
        expired_access
  `).get();

  const cases = db.prepare(`
    SELECT
      COUNT(*) total,
      SUM(CASE WHEN payment_status='pending' THEN 1 ELSE 0 END) pending_payment,
      SUM(CASE WHEN payment_status='approved' THEN 1 ELSE 0 END) approved_payment,
      SUM(CASE WHEN payment_status='rejected' THEN 1 ELSE 0 END) rejected_payment,
      SUM(CASE WHEN status='under_review' THEN 1 ELSE 0 END) under_review,
      SUM(CASE WHEN status IN ('minor_revision','major_revision','resubmitted')
               THEN 1 ELSE 0 END) revisions,
      SUM(CASE WHEN status='accepted' THEN 1 ELSE 0 END) accepted,
      SUM(CASE WHEN status='published' THEN 1 ELSE 0 END) published
    FROM orbit_publish_cases
  `).get();

  const usage = db.prepare(`
    SELECT
      (SELECT COUNT(*) FROM orbit_publish_saved_journals) saved_journals,
      (SELECT COUNT(DISTINCT user_id) FROM orbit_publish_saved_journals) saving_users,
      (SELECT COUNT(*) FROM orbit_publish_decisions) decisions,
      (SELECT COUNT(*) FROM orbit_publish_decisions WHERE reviewed_at IS NULL)
        decisions_needing_review,
      (SELECT COUNT(*) FROM orbit_publish_events) events
  `).get();

  res.json({
    journals,
    access,
    cases,
    usage,
    generatedAt: new Date().toISOString()
  });
});


router.get('/admin/access', requireAdmin, (req, res) => {
  const state = String(req.query.state || 'active');

  let where = '';

  if (state === 'active') {
    where = `WHERE a.status='active'
             AND datetime(a.expires_at) > datetime('now')`;
  } else if (state === 'expired') {
    where = `WHERE a.status='active'
             AND datetime(a.expires_at) <= datetime('now')`;
  } else if (state === 'revoked') {
    where = `WHERE a.status='revoked'`;
  }

  const rows = db.prepare(`
    SELECT
      a.*,
      u.first_name,
      u.last_name,
      u.email,
      u.phone
    FROM orbit_publish_access a
    JOIN users u ON u.id=a.user_id
    ${where}
    ORDER BY a.updated_at DESC, a.user_id DESC
    LIMIT 500
  `).all();

  res.json({ access: rows });
});


router.post('/admin/access/:userId/revoke', requireAdmin, (req, res) => {
  const userId = Number(req.params.userId);

  const result = db.prepare(`
    UPDATE orbit_publish_access
    SET status='revoked',
        expires_at=datetime('now'),
        updated_at=datetime('now')
    WHERE user_id=?
  `).run(userId);

  if (!result.changes) {
    return res.status(404).json({ error: 'access_not_found' });
  }

  logAction({
    actorId: req.user.id,
    action: 'orbit_publish_access_revoked',
    targetType: 'user',
    targetId: userId
  });

  res.json({ ok: true });
});


router.post('/admin/access/:userId/extend', requireAdmin, (req, res) => {
  const userId = Number(req.params.userId);
  let days = Number(req.body?.days || ACCESS_DAYS);

  if (!Number.isInteger(days) || days < 1 || days > 365) {
    return res.status(400).json({ error: 'invalid_days' });
  }

  const row = db.prepare(`
    SELECT *
    FROM orbit_publish_access
    WHERE user_id=?
  `).get(userId);

  if (!row) {
    return res.status(404).json({ error: 'access_not_found' });
  }

  const now = new Date();

  let base = now;

  if (
    row.status === 'active' &&
    row.expires_at &&
    !Number.isNaN(new Date(row.expires_at).getTime()) &&
    new Date(row.expires_at).getTime() > now.getTime()
  ) {
    base = new Date(row.expires_at);
  }

  const expires = new Date(
    base.getTime() + days * 86400000
  ).toISOString();

  db.prepare(`
    UPDATE orbit_publish_access
    SET status='active',
        starts_at=CASE
          WHEN starts_at IS NULL THEN datetime('now')
          ELSE starts_at
        END,
        expires_at=?,
        updated_at=datetime('now')
    WHERE user_id=?
  `).run(expires, userId);

  logAction({
    actorId: req.user.id,
    action: 'orbit_publish_access_extended',
    targetType: 'user',
    targetId: userId,
    meta: { days, expiresAt: expires }
  });

  res.json({
    ok: true,
    expiresAt: expires
  });
});


router.get('/admin/cases/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);

  const row = db.prepare(`
    SELECT
      c.*,
      u.first_name,
      u.last_name,
      u.email AS account_email,
      u.phone AS account_phone
    FROM orbit_publish_cases c
    JOIN users u ON u.id=c.user_id
    WHERE c.id=?
  `).get(id);

  if (!row) {
    return res.status(404).json({ error: 'case_not_found' });
  }

  const decisions = db.prepare(`
    SELECT *
    FROM orbit_publish_decisions
    WHERE case_id=?
    ORDER BY id DESC
  `).all(id);

  const events = db.prepare(`
    SELECT *
    FROM orbit_publish_events
    WHERE case_id=?
    ORDER BY id DESC
  `).all(id);

  res.json({
    case: row,
    decisions,
    events
  });
});


router.post('/admin/cases/:id/status', requireAdmin, (req, res) => {
  const id = Number(req.params.id);

  const row = db.prepare(`
    SELECT *
    FROM orbit_publish_cases
    WHERE id=?
  `).get(id);

  if (!row) {
    return res.status(404).json({ error: 'case_not_found' });
  }

  const allowed = new Set([
    'preparing',
    'submitted',
    'with_editor',
    'under_review',
    'minor_revision',
    'major_revision',
    'resubmitted',
    'accepted',
    'rejected',
    'production',
    'published'
  ]);

  const status = String(req.body?.status || '').trim();
  const note = String(req.body?.note || '').trim() || null;

  if (!allowed.has(status)) {
    return res.status(400).json({ error: 'invalid_status' });
  }

  db.transaction(() => {
    db.prepare(`
      UPDATE orbit_publish_cases
      SET status=?,
          updated_at=datetime('now')
      WHERE id=?
    `).run(status, id);

    db.prepare(`
      INSERT INTO orbit_publish_events(
        case_id,user_id,event_type,status_from,status_to,note
      )
      VALUES (?,?,?,?,?,?)
    `).run(
      id,
      req.user.id,
      'admin_status_changed',
      row.status,
      status,
      note
    );
  })();

  logAction({
    actorId: req.user.id,
    action: 'orbit_publish_case_status_changed',
    targetType: 'orbit_publish_case',
    targetId: id,
    meta: {
      from: row.status,
      to: status,
      note
    }
  });

  res.json({
    ok: true,
    status
  });
});


router.get('/admin/journals', requireAdmin, (req, res) => {
  const q = String(req.query.q || '').trim();
  const quartile = String(req.query.quartile || '').trim();
  const crossref = String(req.query.crossref || '').trim();
  const scopus = String(req.query.scopus || '').trim();

  const limit = Math.min(
    Math.max(Number(req.query.limit) || 50, 1),
    100
  );

  const offset = Math.max(
    Number(req.query.offset) || 0,
    0
  );

  const where = [];
  const args = [];

  if (q) {
    const like = `%${q}%`;

    where.push(`(
      title LIKE ?
      OR alternative_title LIKE ?
      OR issn LIKE ?
      OR eissn LIKE ?
      OR publisher LIKE ?
      OR country LIKE ?
      OR scopus_source_id LIKE ?
      OR scopus_issn LIKE ?
      OR scopus_eissn LIKE ?
      OR crossref_title LIKE ?
      OR crossref_issn LIKE ?
    )`);

    args.push(
      like,like,like,like,like,like,
      like,like,like,like,like
    );
  }

  if (['Q1','Q2','Q3','Q4'].includes(quartile)) {
    where.push('latest_quartile=?');
    args.push(quartile);
  }

  if (crossref === 'success' || crossref === 'not_found') {
    where.push('crossref_status=?');
    args.push(crossref);
  }

  if (scopus === '1') {
    where.push('scopus_active=1');
  } else if (scopus === '0') {
    where.push('scopus_active=0');
  }

  const clause = where.length
    ? `WHERE ${where.join(' AND ')}`
    : '';

  const count = db.prepare(`
    SELECT COUNT(*) c
    FROM orbit_publish_journals
    ${clause}
  `).get(...args).c;

  const rows = db.prepare(`
    SELECT
      id,
      title,
      alternative_title,
      issn,
      eissn,
      publisher,
      country,
      open_access,
      apc_usd,
      scopus_active,
      latest_quartile,
      latest_year,
      scopus_status,
      scopus_source_id,
      scopus_coverage,
      crossref_status,
      crossref_checked_at,
      crossref_title,
      crossref_publisher,
      source_label,
      source_updated_at
    FROM orbit_publish_journals
    ${clause}
    ORDER BY
      CASE latest_quartile
        WHEN 'Q1' THEN 1
        WHEN 'Q2' THEN 2
        WHEN 'Q3' THEN 3
        WHEN 'Q4' THEN 4
        ELSE 9
      END,
      title COLLATE NOCASE
    LIMIT ? OFFSET ?
  `).all(...args, limit, offset);

  res.json({
    count,
    limit,
    offset,
    journals: rows
  });
});


router.get('/admin/journals/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);

  const journal = db.prepare(`
    SELECT *
    FROM orbit_publish_journals
    WHERE id=?
  `).get(id);

  if (!journal) {
    return res.status(404).json({ error: 'journal_not_found' });
  }

  const history = db.prepare(`
    SELECT *
    FROM orbit_publish_journal_history
    WHERE journal_id=?
    ORDER BY year DESC, category COLLATE NOCASE
  `).all(id);

  const saveStats = db.prepare(`
    SELECT COUNT(*) saves,
           COUNT(DISTINCT user_id) users
    FROM orbit_publish_saved_journals
    WHERE journal_id=?
  `).get(id);

  res.json({
    journal: normalizeJournal(journal),
    history,
    saveStats
  });
});


router.post('/admin/journals/import-json', requireAdmin, express.json({ limit: '8mb' }), (req, res) => {
  const journals = Array.isArray(req.body?.journals) ? req.body.journals : [];
  if (!journals.length) return res.status(400).json({ error: 'journals_required' });
  if (journals.length > 5000) return res.status(413).json({ error: 'batch_too_large' });

  const upsert = db.prepare(`
    INSERT INTO orbit_publish_journals(
      title,alternative_title,issn,eissn,publisher,country,scope,subjects,website,
      language,open_access,apc_usd,indexing_json,scopus_active,latest_quartile,
      latest_year,source_label,source_url,source_updated_at,updated_at
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,datetime('now'))
    ON CONFLICT(issn) DO UPDATE SET
      title=excluded.title,
      alternative_title=excluded.alternative_title,
      eissn=COALESCE(excluded.eissn,orbit_publish_journals.eissn),
      publisher=excluded.publisher,country=excluded.country,scope=excluded.scope,
      subjects=excluded.subjects,website=excluded.website,language=excluded.language,
      open_access=excluded.open_access,apc_usd=excluded.apc_usd,
      indexing_json=excluded.indexing_json,scopus_active=excluded.scopus_active,
      latest_quartile=excluded.latest_quartile,latest_year=excluded.latest_year,
      source_label=excluded.source_label,source_url=excluded.source_url,
      source_updated_at=excluded.source_updated_at,updated_at=datetime('now')
  `);

  let inserted = 0;
  db.transaction(() => {
    for (const j of journals) {
      if (!j || !String(j.title || '').trim()) continue;
      const issn = String(j.issn || '').trim() || null;
      // Journals without ISSN can still be stored; importer should prefer ISSN.
      if (!issn) {
        db.prepare(`
          INSERT INTO orbit_publish_journals(
            title,alternative_title,issn,eissn,publisher,country,scope,subjects,website,
            language,open_access,apc_usd,indexing_json,scopus_active,latest_quartile,
            latest_year,source_label,source_url,source_updated_at
          ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
        `).run(
          String(j.title).trim(), j.alternative_title || null, null, j.eissn || null,
          j.publisher || null, j.country || null, j.scope || null, j.subjects || null,
          j.website || null, j.language || null, j.open_access ? 1 : 0,
          j.apc_usd === '' || j.apc_usd == null ? null : Number(j.apc_usd),
          JSON.stringify(Array.isArray(j.indexing) ? j.indexing : []),
          j.scopus_active ? 1 : 0, validQuartile(j.latest_quartile),
          j.latest_year ? Number(j.latest_year) : null,
          j.source_label || null, j.source_url || null, j.source_updated_at || null
        );
      } else {
        upsert.run(
          String(j.title).trim(), j.alternative_title || null, issn, j.eissn || null,
          j.publisher || null, j.country || null, j.scope || null, j.subjects || null,
          j.website || null, j.language || null, j.open_access ? 1 : 0,
          j.apc_usd === '' || j.apc_usd == null ? null : Number(j.apc_usd),
          JSON.stringify(Array.isArray(j.indexing) ? j.indexing : []),
          j.scopus_active ? 1 : 0, validQuartile(j.latest_quartile),
          j.latest_year ? Number(j.latest_year) : null,
          j.source_label || null, j.source_url || null, j.source_updated_at || null
        );
      }
      inserted++;
    }
  })();

  res.json({ ok: true, processed: inserted });
});

router.post('/admin/journals/:id/history', requireAdmin, (req, res) => {
  const journalId = Number(req.params.id);
  if (!db.prepare('SELECT 1 FROM orbit_publish_journals WHERE id=?').get(journalId)) {
    return res.status(404).json({ error: 'journal_not_found' });
  }
  const year = Number(req.body?.year);
  if (!Number.isInteger(year) || year < 1900 || year > 2200) return res.status(400).json({ error: 'invalid_year' });
  const category = String(req.body?.category || '').trim() || '';
  const quartile = validQuartile(req.body?.quartile);

  db.prepare(`
    INSERT INTO orbit_publish_journal_history(
      journal_id,year,category,quartile,citescore,percentile,source_label,source_url
    ) VALUES (?,?,?,?,?,?,?,?)
    ON CONFLICT(journal_id,year,category) DO UPDATE SET
      quartile=excluded.quartile,citescore=excluded.citescore,
      percentile=excluded.percentile,source_label=excluded.source_label,
      source_url=excluded.source_url
  `).run(
    journalId, year, category, quartile,
    req.body?.citescore === '' || req.body?.citescore == null ? null : Number(req.body.citescore),
    req.body?.percentile === '' || req.body?.percentile == null ? null : Number(req.body.percentile),
    String(req.body?.sourceLabel || '').trim() || null,
    String(req.body?.sourceUrl || '').trim() || null
  );

  res.json({ ok: true });
});

module.exports = router;

// ORBIT_PUBLISH_SCOPUS_COLLISION_2_2_1
