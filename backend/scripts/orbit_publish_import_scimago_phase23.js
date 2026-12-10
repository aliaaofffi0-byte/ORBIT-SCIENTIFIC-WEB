'use strict';

/**
 * Orbit Publish — Phase 2.3 SCImago 2025 importer
 *
 * SAFETY MODEL
 * ------------
 * - Matches ONLY by official Orbit `scopus_source_id`.
 * - Never matches by title or ISSN.
 * - Never inserts a journal into orbit_publish_journals.
 * - Never changes scopus_source_id / scopus_status / scopus_active / official Scopus metadata.
 * - The 16 SCImago-only/unmatched 2025 rows are skipped, not guessed.
 * - SCImago provenance is stored separately.
 * - Generic latest_quartile/latest_year are populated so the existing Journal Explorer can filter/sort.
 * - Category history is labeled "SCImago SJR" with source URL.
 *
 * Usage:
 *   node scripts/orbit_publish_import_scimago_phase23.js \
 *     /root/SCIMAGO-2025-ALL/scimagojr-2025-canonical.csv 2025 --dry-run
 *
 *   node scripts/orbit_publish_import_scimago_phase23.js \
 *     /root/SCIMAGO-2025-ALL/scimagojr-2025-canonical.csv 2025
 */

const fs = require('fs');
const path = require('path');
const db = require('../src/db/connection');
const C = require('./orbit_publish_data_common');

const SOURCE_KEY = 'scimago_sjr';
const SOURCE_LABEL = 'SCImago SJR';
const SOURCE_URL = 'https://www.scimagojr.com/';

const file = process.argv[2];
const YEAR = Number(process.argv[3] || 0);
const DRY_RUN = process.argv.includes('--dry-run');

if (!file || !Number.isInteger(YEAR) || YEAR < 1900 || YEAR > 2200) {
  console.error(
    'Usage: node scripts/orbit_publish_import_scimago_phase23.js ' +
    '/path/to/scimagojr-canonical.csv YEAR [--dry-run]'
  );
  process.exit(2);
}

if (!fs.existsSync(file)) {
  console.error(`INPUT_NOT_FOUND: ${file}`);
  process.exit(2);
}

const STRICT_2025 = {
  inputUnique: 30412,
  matched: 30396,
  unmatched: 16,
  officialScopusRows: 45393,
  officialScopusDistinct: 45393,
  officialScopusActive: 30200,
  officialScopusInactive: 15193
};

function q(v) {
  const m = String(v || '').toUpperCase().match(/\bQ[1-4]\b/);
  return m ? m[0] : null;
}

function parseDecimalComma(v) {
  let s = String(v ?? '').trim();
  if (!s || s === '-' || /^n\/a$/i.test(s)) return null;

  // SCImago files use decimal comma, e.g. 19,713 => 19.713.
  if (/^-?\d+,\d+$/.test(s) && !s.includes('.')) {
    s = s.replace(',', '.');
  } else if (s.includes(',') && s.includes('.')) {
    // Defensive fallback for values that may contain grouping commas.
    s = s.replace(/,/g, '');
  }

  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function parseInteger(v) {
  const s = String(v ?? '').trim().replace(/,/g, '');
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

function normalizeTitle(v) {
  return String(v || '')
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function parseJsonObject(v) {
  try {
    const x = JSON.parse(String(v || '{}'));
    return x && typeof x === 'object' && !Array.isArray(x) ? x : {};
  } catch (_) {
    return {};
  }
}

function splitSemi(v) {
  return String(v || '')
    .split(';')
    .map(x => x.trim())
    .filter(Boolean);
}

function categoryQuartilesFromRow(o) {
  const fromCanonical = parseJsonObject(
    C.pick(o, ['Orbit Category Quartiles JSON'])
  );
  const out = {};

  for (const [cat, quartile] of Object.entries(fromCanonical)) {
    const name = String(cat || '').trim();
    const qq = q(quartile);
    if (name && qq) out[name] = qq;
  }

  if (Object.keys(out).length) return out;

  // Defensive fallback only; the canonical file should already contain JSON.
  const raw = C.pick(o, ['Categories', 'Category']);
  for (const part of splitSemi(raw)) {
    const m = part.match(/^(.*)\s+\((Q[1-4])\)\s*$/i);
    if (!m) continue;
    const name = m[1].trim();
    const qq = q(m[2]);
    if (name && qq) out[name] = qq;
  }
  return out;
}

function officialScopusCounts() {
  return db.prepare(`
    SELECT
      COUNT(scopus_source_id) AS rows_count,
      COUNT(DISTINCT scopus_source_id) AS distinct_count,
      SUM(CASE WHEN scopus_source_id IS NOT NULL AND scopus_active=1
               THEN 1 ELSE 0 END) AS active_count,
      SUM(CASE WHEN scopus_source_id IS NOT NULL AND scopus_active=0
               THEN 1 ELSE 0 END) AS inactive_count
    FROM orbit_publish_journals
  `).get();
}

function assertOfficialScopusSnapshot(c, where) {
  if (YEAR !== 2025) return;

  const expected = STRICT_2025;
  const failures = [];

  if (Number(c.rows_count) !== expected.officialScopusRows)
    failures.push(`rows=${c.rows_count} expected=${expected.officialScopusRows}`);

  if (Number(c.distinct_count) !== expected.officialScopusDistinct)
    failures.push(`distinct=${c.distinct_count} expected=${expected.officialScopusDistinct}`);

  if (Number(c.active_count) !== expected.officialScopusActive)
    failures.push(`active=${c.active_count} expected=${expected.officialScopusActive}`);

  if (Number(c.inactive_count) !== expected.officialScopusInactive)
    failures.push(`inactive=${c.inactive_count} expected=${expected.officialScopusInactive}`);

  if (failures.length) {
    throw new Error(
      `OFFICIAL_SCOPUS_SNAPSHOT_MISMATCH_${where}: ` + failures.join('; ')
    );
  }
}

function sqlQuotePath(p) {
  return String(p).replace(/'/g, "''");
}

function createBackup() {
  const dir = '/root/orbit-backups';
  fs.mkdirSync(dir, { recursive: true });

  const d = new Date();
  const stamp =
    d.getFullYear().toString() +
    String(d.getMonth() + 1).padStart(2, '0') +
    String(d.getDate()).padStart(2, '0') + '-' +
    String(d.getHours()).padStart(2, '0') +
    String(d.getMinutes()).padStart(2, '0') +
    String(d.getSeconds()).padStart(2, '0');

  const out = path.join(
    dir,
    `orbit-before-scimago-phase2-3-${stamp}.sqlite`
  );

  db.exec(`VACUUM INTO '${sqlQuotePath(out)}'`);
  return out;
}

function ensurePhase23Schema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS orbit_publish_scimago_metrics (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      journal_id INTEGER NOT NULL,
      scimago_source_id TEXT NOT NULL,
      year INTEGER NOT NULL,
      sjr REAL,
      h_index INTEGER,
      best_quartile TEXT,
      coverage TEXT,
      categories_json TEXT,
      areas_json TEXT,
      area_quartiles_json TEXT,
      category_quartiles_json TEXT,
      source_label TEXT NOT NULL DEFAULT 'SCImago SJR',
      source_url TEXT NOT NULL DEFAULT 'https://www.scimagojr.com/',
      imported_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(journal_id, year),
      UNIQUE(scimago_source_id, year),
      FOREIGN KEY(journal_id)
        REFERENCES orbit_publish_journals(id)
        ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_publish_scimago_metrics_year
      ON orbit_publish_scimago_metrics(year);

    CREATE INDEX IF NOT EXISTS idx_publish_scimago_metrics_quartile
      ON orbit_publish_scimago_metrics(best_quartile);

    CREATE INDEX IF NOT EXISTS idx_publish_scimago_metrics_sourceid
      ON orbit_publish_scimago_metrics(scimago_source_id);
  `);
}

const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
const delimiter = C.detectDelimiter(text);
const rows = C.parseCSV(text, delimiter);

if (rows.length < 2) {
  console.error('SCIMAGO_CANONICAL_EMPTY');
  process.exit(2);
}

const headers = rows[0];

const requiredHeaders = [
  'Sourceid',
  'Title',
  'Type',
  'SJR',
  'H index',
  'Coverage',
  'Categories',
  'Areas',
  'Orbit Overall Best Quartile',
  'Orbit Area Quartiles JSON',
  'Orbit Category Quartiles JSON'
];

const normalizedHeaders = new Set(headers.map(C.normalizeHeader));
const missingHeaders = requiredHeaders.filter(
  h => !normalizedHeaders.has(C.normalizeHeader(h))
);

if (missingHeaders.length) {
  console.error('MISSING_REQUIRED_HEADERS:', missingHeaders.join(', '));
  process.exit(2);
}

const parsed = [];
const seen = new Set();
let duplicates = 0;
let nonJournal = 0;
let missingSourceId = 0;
let firstAreaVsOverallDifferences = 0;

const quartileCounts = {
  Q1: 0, Q2: 0, Q3: 0, Q4: 0, UNRANKED: 0
};

for (const row of rows.slice(1)) {
  const o = C.rowObject(headers, row);

  const type = C.pick(o, ['Type', 'Source Type']).toLowerCase();
  if (type && type !== 'journal') {
    nonJournal++;
    continue;
  }

  const sourceId = C.pick(o, ['Sourceid', 'Source ID']).trim();
  if (!sourceId) {
    missingSourceId++;
    continue;
  }

  if (seen.has(sourceId)) {
    duplicates++;
    continue;
  }
  seen.add(sourceId);

  const title = C.pick(o, ['Title', 'Source title', 'Source Title']).trim();
  const firstAreaQ = q(C.pick(o, ['SJR Best Quartile']));
  const overallQ =
    q(C.pick(o, ['Orbit Overall Best Quartile'])) ||
    firstAreaQ;

  if (firstAreaQ && overallQ && firstAreaQ !== overallQ) {
    firstAreaVsOverallDifferences++;
  }

  quartileCounts[overallQ || 'UNRANKED']++;

  const categoryMap = categoryQuartilesFromRow(o);
  const areaMap = parseJsonObject(
    C.pick(o, ['Orbit Area Quartiles JSON'])
  );

  parsed.push({
    sourceId,
    title,
    sjr: parseDecimalComma(C.pick(o, ['SJR'])),
    hIndex: parseInteger(C.pick(o, ['H index', 'H Index'])),
    coverage: C.pick(o, ['Coverage']) || null,
    categories: splitSemi(C.pick(o, ['Categories', 'Category'])),
    areas: splitSemi(C.pick(o, ['Areas', 'Subject Areas', 'Subject Area'])),
    overallQ,
    categoryMap,
    areaMap
  });
}

const officialBefore = officialScopusCounts();
assertOfficialScopusSnapshot(officialBefore, 'BEFORE');

const findBySourceId = db.prepare(`
  SELECT
    id,title,scopus_source_id,scopus_active,scopus_status,
    latest_quartile,latest_year
  FROM orbit_publish_journals
  WHERE scopus_source_id=?
  LIMIT 1
`);

const matched = [];
const unmatched = [];
let matchedActive = 0;
let matchedInactive = 0;
let titleMismatches = 0;
let plannedHistoryRows = 0;
let matchedRanked = 0;
let matchedUnranked = 0;

for (const r of parsed) {
  const j = findBySourceId.get(r.sourceId);

  if (!j) {
    unmatched.push({
      sourceId: r.sourceId,
      title: r.title
    });
    continue;
  }

  if (Number(j.scopus_active) === 1) matchedActive++;
  else matchedInactive++;

  if (
    normalizeTitle(j.title) &&
    normalizeTitle(r.title) &&
    normalizeTitle(j.title) !== normalizeTitle(r.title)
  ) {
    titleMismatches++;
  }

  if (r.overallQ) matchedRanked++;
  else matchedUnranked++;

  plannedHistoryRows += Object.keys(r.categoryMap).length;
  matched.push({ journal: j, data: r });
}

const strictFailures = [];

if (duplicates !== 0) {
  strictFailures.push(`duplicate_source_ids=${duplicates}`);
}

if (YEAR === 2025) {
  if (parsed.length !== STRICT_2025.inputUnique) {
    strictFailures.push(
      `input_unique=${parsed.length} expected=${STRICT_2025.inputUnique}`
    );
  }
  if (matched.length !== STRICT_2025.matched) {
    strictFailures.push(
      `matched=${matched.length} expected=${STRICT_2025.matched}`
    );
  }
  if (unmatched.length !== STRICT_2025.unmatched) {
    strictFailures.push(
      `unmatched=${unmatched.length} expected=${STRICT_2025.unmatched}`
    );
  }
}

const summary = {
  ok: strictFailures.length === 0,
  mode: DRY_RUN ? 'dry-run' : 'import',
  source: SOURCE_KEY,
  year: YEAR,
  delimiter: delimiter === '\t' ? 'TAB' : delimiter,
  input_rows_after_header: rows.length - 1,
  unique_journal_source_ids: parsed.length,
  duplicate_source_ids: duplicates,
  non_journal_rows_skipped: nonJournal,
  missing_source_id_rows_skipped: missingSourceId,
  matched_by_scopus_source_id: matched.length,
  matched_active_scopus: matchedActive,
  matched_inactive_scopus: matchedInactive,
  unmatched_skipped: unmatched.length,
  matched_ranked: matchedRanked,
  matched_unranked: matchedUnranked,
  planned_category_history_rows: plannedHistoryRows,
  first_area_vs_overall_quartile_differences: firstAreaVsOverallDifferences,
  title_mismatches_informational_only: titleMismatches,
  quartile_distribution_input: quartileCounts,
  official_scopus_snapshot_before: officialBefore,
  unmatched_sample: unmatched.slice(0, 20),
  strict_failures: strictFailures
};

console.log('===== ORBIT PUBLISH PHASE 2.3 SCIMAGO PREFLIGHT =====');
console.log(JSON.stringify(summary, null, 2));

if (strictFailures.length) {
  console.error(
    '\nSTRICT_PREFLIGHT_FAILED — DATABASE NOT CHANGED\n' +
    strictFailures.join('\n')
  );
  process.exit(1);
}

if (DRY_RUN) {
  console.log('\nDRY_RUN_OK — DATABASE NOT CHANGED');
  process.exit(0);
}

// Protect the generic history table from silently overwriting another source.
const foreignHistory = db.prepare(`
  SELECT COUNT(*) AS c
  FROM orbit_publish_journal_history
  WHERE year=?
    AND (
      source_label IS NULL OR
      LOWER(source_label) NOT LIKE '%scimago%'
    )
`).get(YEAR).c;

if (Number(foreignHistory) > 0) {
  console.error(
    `ABORT_NON_SCIMAGO_HISTORY_EXISTS_FOR_${YEAR}: ${foreignHistory}`
  );
  process.exit(1);
}

const backupPath = createBackup();
console.log('DATABASE_BACKUP:', backupPath);

ensurePhase23Schema();

const runId = C.beginSync(db, SOURCE_KEY);

const updateLatest = db.prepare(`
  UPDATE orbit_publish_journals
  SET
    latest_quartile=?,
    latest_year=?,
    updated_at=datetime('now')
  WHERE id=?
    AND (latest_year IS NULL OR latest_year <= ?)
`);

const upsertMetric = db.prepare(`
  INSERT INTO orbit_publish_scimago_metrics(
    journal_id,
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
    imported_at,
    updated_at
  ) VALUES (
    ?,?,?,?,?,?,?,?,?,?,?,
    'SCImago SJR',
    'https://www.scimagojr.com/',
    datetime('now'),
    datetime('now')
  )
  ON CONFLICT(journal_id,year) DO UPDATE SET
    scimago_source_id=excluded.scimago_source_id,
    sjr=excluded.sjr,
    h_index=excluded.h_index,
    best_quartile=excluded.best_quartile,
    coverage=excluded.coverage,
    categories_json=excluded.categories_json,
    areas_json=excluded.areas_json,
    area_quartiles_json=excluded.area_quartiles_json,
    category_quartiles_json=excluded.category_quartiles_json,
    source_label=excluded.source_label,
    source_url=excluded.source_url,
    updated_at=datetime('now')
`);

const insertHistory = db.prepare(`
  INSERT INTO orbit_publish_journal_history(
    journal_id,
    year,
    category,
    quartile,
    citescore,
    percentile,
    source_label,
    source_url
  ) VALUES (
    ?,?,?,?,NULL,NULL,'SCImago SJR','https://www.scimagojr.com/'
  )
  ON CONFLICT(journal_id,year,category) DO UPDATE SET
    quartile=excluded.quartile,
    citescore=NULL,
    percentile=NULL,
    source_label=excluded.source_label,
    source_url=excluded.source_url
`);

const deleteOldHistory = db.prepare(`
  DELETE FROM orbit_publish_journal_history
  WHERE year=?
    AND LOWER(COALESCE(source_label,'')) LIKE '%scimago%'
`);

const deleteOldMetrics = db.prepare(`
  DELETE FROM orbit_publish_scimago_metrics
  WHERE year=?
`);

const stats = {
  processed: parsed.length,
  inserted: 0,
  updated: 0,
  skipped: unmatched.length
};

try {
  const tx = db.transaction(() => {
    deleteOldHistory.run(YEAR);
    deleteOldMetrics.run(YEAR);

    for (const item of matched) {
      const j = item.journal;
      const r = item.data;

      upsertMetric.run(
        j.id,
        r.sourceId,
        YEAR,
        r.sjr,
        r.hIndex,
        r.overallQ,
        r.coverage,
        JSON.stringify(r.categories),
        JSON.stringify(r.areas),
        JSON.stringify(r.areaMap),
        JSON.stringify(r.categoryMap)
      );

      updateLatest.run(
        r.overallQ,
        YEAR,
        j.id,
        YEAR
      );

      for (const [category, quartile] of Object.entries(r.categoryMap)) {
        if (!category || !q(quartile)) continue;
        insertHistory.run(
          j.id,
          YEAR,
          category,
          q(quartile)
        );
      }

      stats.updated++;
    }

    const metricCount = db.prepare(`
      SELECT COUNT(*) AS c
      FROM orbit_publish_scimago_metrics
      WHERE year=?
    `).get(YEAR).c;

    if (Number(metricCount) !== matched.length) {
      throw new Error(
        `METRIC_COUNT_MISMATCH: ${metricCount} expected=${matched.length}`
      );
    }

    const historyCount = db.prepare(`
      SELECT COUNT(*) AS c
      FROM orbit_publish_journal_history
      WHERE year=?
        AND LOWER(COALESCE(source_label,'')) LIKE '%scimago%'
    `).get(YEAR).c;

    if (Number(historyCount) !== plannedHistoryRows) {
      throw new Error(
        `HISTORY_COUNT_MISMATCH: ${historyCount} expected=${plannedHistoryRows}`
      );
    }

    const officialAfterInside = officialScopusCounts();
    assertOfficialScopusSnapshot(officialAfterInside, 'INSIDE_TRANSACTION');

    if (
      Number(officialAfterInside.rows_count) !== Number(officialBefore.rows_count) ||
      Number(officialAfterInside.distinct_count) !== Number(officialBefore.distinct_count) ||
      Number(officialAfterInside.active_count) !== Number(officialBefore.active_count) ||
      Number(officialAfterInside.inactive_count) !== Number(officialBefore.inactive_count)
    ) {
      throw new Error('OFFICIAL_SCOPUS_COUNTS_CHANGED');
    }
  });

  tx();

  C.finishSync(
    db,
    runId,
    stats,
    [
      `year=${YEAR}`,
      `matched_by_scopus_source_id=${matched.length}`,
      `unmatched_skipped=${unmatched.length}`,
      `SCImago SJR Best Quartile; not official Scopus CiteScore quartile`
    ].join('; ')
  );

  C.markSourceSuccess(db, SOURCE_KEY);

  const officialAfter = officialScopusCounts();
  assertOfficialScopusSnapshot(officialAfter, 'AFTER');

  const final = {
    ok: true,
    source: SOURCE_KEY,
    year: YEAR,
    backup: backupPath,
    processed: stats.processed,
    updated_existing_journals: stats.updated,
    inserted_new_journals: 0,
    unmatched_skipped: stats.skipped,
    matched_ranked: matchedRanked,
    matched_unranked: matchedUnranked,
    category_history_rows: plannedHistoryRows,
    official_scopus_snapshot_after: officialAfter,
    label:
      'SCImago SJR Best Quartile ' + YEAR +
      ' — not official Scopus CiteScore quartile'
  };

  console.log('\n===== PHASE 2.3 IMPORT COMPLETE =====');
  console.log(JSON.stringify(final, null, 2));

} catch (err) {
  try {
    C.failSync(db, runId, err);
  } catch (_) {}

  console.error('\nPHASE_2_3_IMPORT_FAILED');
  console.error(err && (err.stack || err.message) || err);
  process.exit(1);
}
