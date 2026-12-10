'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const db = require('../src/db/connection');
const C = require('./orbit_publish_data_common');

const SOURCE = 'scopus_official';
const OFFICIAL_URL = 'https://www.elsevier.com/products/scopus/content';
const xlsx = process.argv[2];

if (!xlsx) {
  console.error('Usage: node orbit_publish_import_scopus_xlsx.js /root/ext_list_Aug_2026.xlsx');
  process.exit(2);
}

function fileSha256(file) {
  const h = crypto.createHash('sha256');
  h.update(fs.readFileSync(file));
  return h.digest('hex');
}

function readJsonLines(file) {
  const txt = fs.readFileSync(file, 'utf8');
  return txt.split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
}

function sourceLabel(existing) {
  const marker = 'Scopus official source list';
  if (!existing) return marker;
  if (String(existing).toLowerCase().includes('scopus official')) return existing;
  return existing + '; ' + marker;
}

function findExisting(rec) {
  if (rec.source_id) {
    const byId = db.prepare(`
      SELECT * FROM orbit_publish_journals
      WHERE scopus_source_id=?
      LIMIT 1
    `).get(String(rec.source_id));
    if (byId) return byId;
  }

  const candidate = C.findJournal(db, [rec.issn, rec.eissn], rec.title);
  if (!candidate) return null;

  // Never overwrite a different official Scopus Source ID.
  // One journal-like row in DOAJ can collide with multiple historical/current
  // Scopus source identities. A different Source ID must become its own record.
  if (
    candidate.scopus_source_id &&
    String(candidate.scopus_source_id) !== String(rec.source_id || '')
  ) {
    return null;
  }

  return candidate;
}

function mergeIndexingForStatus(existingJson, status) {
  let arr = [];
  try {
    arr = JSON.parse(existingJson || '[]');
    if (!Array.isArray(arr)) arr = [];
  } catch (_) { arr = []; }

  arr = arr.filter(x => !/^Scopus(?:\s*\(inactive\))?$/i.test(String(x)));
  arr.push(status === 'Active' ? 'Scopus' : 'Scopus (inactive)');
  const seen = new Map();
  arr.filter(Boolean).forEach(x => seen.set(String(x).toLowerCase(), String(x)));
  return JSON.stringify([...seen.values()]);
}

function backupDatabase() {
  fs.mkdirSync('/root/orbit-backups', { recursive: true });
  const stamp = new Date().toISOString().replace(/[-:]/g,'').replace(/\..+$/,'').replace('T','-');
  const out = `/root/orbit-backups/orbit-before-scopus-${stamp}.sqlite`;
  db.exec(`VACUUM INTO '${out.replace(/'/g,"''")}'`);
  return out;
}

function ensureTablesAndColumns() {
  const columns = {
    scopus_source_id: 'TEXT',
    scopus_issn: 'TEXT',
    scopus_eissn: 'TEXT',
    scopus_status: 'TEXT',
    scopus_coverage: 'TEXT',
    scopus_discontinued: 'INTEGER NOT NULL DEFAULT 0',
    scopus_languages: 'TEXT',
    scopus_medline_source: 'INTEGER NOT NULL DEFAULT 0',
    scopus_open_access_status: 'TEXT',
    scopus_articles_in_press: 'INTEGER NOT NULL DEFAULT 0',
    scopus_source_type: 'TEXT',
    scopus_title_history_note: 'TEXT',
    scopus_related_titles_json: 'TEXT',
    scopus_main_publisher: 'TEXT',
    scopus_asjc_codes: 'TEXT',
    scopus_top_level_json: 'TEXT',
    scopus_subject_areas_json: 'TEXT',
    scopus_snapshot_date: 'TEXT',
    scopus_final_coverage_year: 'INTEGER',
    scopus_final_coverage_volume: 'TEXT',
    scopus_final_coverage_issue: 'TEXT',
    scopus_final_coverage_pages: 'TEXT'
  };
  const present = new Set(db.prepare(`PRAGMA table_info(orbit_publish_journals)`).all().map(r=>r.name));
  for (const [name, def] of Object.entries(columns)) {
    if (!present.has(name)) db.exec(`ALTER TABLE orbit_publish_journals ADD COLUMN ${name} ${def}`);
  }
  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_publish_scopus_source_id
      ON orbit_publish_journals(scopus_source_id);

    CREATE TABLE IF NOT EXISTS orbit_publish_scopus_pending_titles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      issn TEXT,
      eissn TEXT,
      acceptance_date TEXT,
      publisher TEXT,
      snapshot_date TEXT NOT NULL,
      source_url TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(title,issn,eissn,snapshot_date)
    );

    CREATE INDEX IF NOT EXISTS idx_publish_scopus_pending_title
      ON orbit_publish_scopus_pending_titles(title);

    CREATE TABLE IF NOT EXISTS orbit_publish_scopus_discontinued (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      scopus_source_id TEXT,
      title TEXT NOT NULL,
      issn TEXT,
      eissn TEXT,
      publisher TEXT,
      change_type TEXT,
      final_year INTEGER,
      final_volume TEXT,
      final_issue TEXT,
      final_pages TEXT,
      snapshot_date TEXT NOT NULL,
      source_url TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(scopus_source_id,snapshot_date)
    );

    CREATE INDEX IF NOT EXISTS idx_publish_scopus_discontinued_title
      ON orbit_publish_scopus_discontinued(title);
  `);
}

function safeIssnForInsert(v) {
  if (!v) return null;
  const found = db.prepare(`
    SELECT id FROM orbit_publish_journals
    WHERE issn=? OR eissn=? LIMIT 1
  `).get(v,v);
  return found ? null : v;
}

ensureTablesAndColumns();

const st = fs.statSync(xlsx);
if (!st.isFile() || st.size < 1024 * 1024) {
  console.error('STOP: XLSX file is missing or unexpectedly small');
  process.exit(3);
}

const extractor = path.join(__dirname, 'orbit_publish_extract_scopus_xlsx.py');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-scopus-'));

try {
  console.log('===== SCOPUS XLSX PREFLIGHT =====');
  console.log('FILE:', xlsx);
  console.log('SIZE_BYTES:', st.size);
  console.log('SHA256:', fileSha256(xlsx));

  const py = spawnSync('python3', [extractor, xlsx, tmp], {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024
  });
  if (py.status !== 0) {
    process.stderr.write(py.stderr || '');
    console.error('STOP: XLSX extraction failed');
    process.exit(py.status || 4);
  }
  process.stdout.write(py.stdout || '');

  const meta = JSON.parse(fs.readFileSync(path.join(tmp,'meta.json'),'utf8'));
  if (meta.journal_rows < 40000) throw new Error(`unexpected_journal_count:${meta.journal_rows}`);
  if (meta.active_journals < 25000) throw new Error(`unexpected_active_count:${meta.active_journals}`);
  if (meta.accepted_rows < 500) throw new Error(`unexpected_accepted_count:${meta.accepted_rows}`);
  if (meta.discontinued_rows < 500) throw new Error(`unexpected_discontinued_count:${meta.discontinued_rows}`);

  const sources = readJsonLines(path.join(tmp,'sources.ndjson'));
  const accepted = readJsonLines(path.join(tmp,'accepted.ndjson'));
  const discontinued = readJsonLines(path.join(tmp,'discontinued.ndjson'));

  const backup = backupDatabase();
  console.log('DATABASE_BACKUP:', backup);

  const runId = C.beginSync(db, SOURCE);
  const stats = {
    processed:0, inserted:0, updated:0, skipped:0,
    active:0, inactive:0, pending:0, discontinuedRows:0
  };

  const update = db.prepare(`
    UPDATE orbit_publish_journals SET
      title=COALESCE(NULLIF(?,''),title),
      publisher=COALESCE(NULLIF(?,''),publisher),
      language=COALESCE(NULLIF(?,''),language),
      open_access=CASE WHEN ?=1 THEN 1 ELSE open_access END,
      indexing_json=?,
      scopus_active=?,
      scopus_source_id=?,
      scopus_issn=?,
      scopus_eissn=?,
      scopus_status=?,
      scopus_coverage=?,
      scopus_discontinued=?,
      scopus_languages=?,
      scopus_medline_source=?,
      scopus_open_access_status=?,
      scopus_articles_in_press=?,
      scopus_source_type=?,
      scopus_title_history_note=?,
      scopus_related_titles_json=?,
      scopus_main_publisher=?,
      scopus_asjc_codes=?,
      scopus_top_level_json=?,
      scopus_subject_areas_json=?,
      scopus_snapshot_date=?,
      source_label=?,
      source_url=?,
      source_updated_at=datetime('now'),
      updated_at=datetime('now')
    WHERE id=?
  `);

  const insert = db.prepare(`
    INSERT INTO orbit_publish_journals(
      title,issn,eissn,publisher,subjects,language,open_access,indexing_json,
      scopus_active,scopus_source_id,scopus_issn,scopus_eissn,scopus_status,scopus_coverage,scopus_discontinued,
      scopus_languages,scopus_medline_source,scopus_open_access_status,
      scopus_articles_in_press,scopus_source_type,scopus_title_history_note,
      scopus_related_titles_json,scopus_main_publisher,scopus_asjc_codes,
      scopus_top_level_json,scopus_subject_areas_json,scopus_snapshot_date,
      source_label,source_url,source_updated_at
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,datetime('now'))
  `);

  const pendingStmt = db.prepare(`
    INSERT INTO orbit_publish_scopus_pending_titles(
      title,issn,eissn,acceptance_date,publisher,snapshot_date,source_url
    ) VALUES (?,?,?,?,?,?,?)
    ON CONFLICT(title,issn,eissn,snapshot_date) DO UPDATE SET
      acceptance_date=excluded.acceptance_date,
      publisher=excluded.publisher,
      source_url=excluded.source_url,
      updated_at=datetime('now')
  `);

  const discStmt = db.prepare(`
    INSERT INTO orbit_publish_scopus_discontinued(
      scopus_source_id,title,issn,eissn,publisher,change_type,
      final_year,final_volume,final_issue,final_pages,snapshot_date,source_url
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(scopus_source_id,snapshot_date) DO UPDATE SET
      title=excluded.title,issn=excluded.issn,eissn=excluded.eissn,
      publisher=excluded.publisher,change_type=excluded.change_type,
      final_year=excluded.final_year,final_volume=excluded.final_volume,
      final_issue=excluded.final_issue,final_pages=excluded.final_pages,
      source_url=excluded.source_url,updated_at=datetime('now')
  `);

  const tx = db.transaction(() => {
    db.prepare(`
      UPDATE orbit_publish_journals
      SET scopus_active=0
      WHERE scopus_source_id IS NOT NULL AND scopus_source_id<>''
    `).run();

    for (const rec of sources) {
      stats.processed++;
      if (!rec.title || rec.source_type !== 'Journal') {
        stats.skipped++;
        continue;
      }
      const isActive = rec.status === 'Active' ? 1 : 0;
      if (isActive) stats.active++; else stats.inactive++;

      const existing = findExisting(rec);
      const oa = rec.open_access_status ? 1 : 0;
      const subjectText = (rec.subject_areas || []).join('; ');
      if (existing) {
        update.run(
          rec.title,
          rec.publisher || '',
          rec.languages || '',
          oa,
          mergeIndexingForStatus(existing.indexing_json, rec.status),
          isActive,
          rec.source_id || null,
          rec.issn || null,
          rec.eissn || null,
          rec.status || null,
          rec.coverage || null,
          rec.discontinued_by_scopus ? 1 : 0,
          rec.languages || null,
          rec.medline_sourced ? 1 : 0,
          rec.open_access_status || null,
          rec.articles_in_press ? 1 : 0,
          rec.source_type || null,
          rec.title_history_note || null,
          JSON.stringify(rec.related_titles || []),
          rec.main_publisher || null,
          rec.asjc_codes || null,
          JSON.stringify(rec.top_level || []),
          JSON.stringify(rec.subject_areas || []),
          meta.snapshot,
          sourceLabel(existing.source_label),
          OFFICIAL_URL,
          existing.id
        );
        if (!existing.subjects && subjectText) {
          db.prepare(`UPDATE orbit_publish_journals SET subjects=? WHERE id=?`).run(subjectText, existing.id);
        }
        stats.updated++;
      } else {
        const pIssn = safeIssnForInsert(rec.issn);
        const eIssn = safeIssnForInsert(rec.eissn);
        insert.run(
          rec.title,
          pIssn,
          eIssn,
          rec.publisher || null,
          subjectText || null,
          rec.languages || null,
          oa,
          JSON.stringify([isActive ? 'Scopus' : 'Scopus (inactive)']),
          isActive,
          rec.source_id || null,
          rec.issn || null,
          rec.eissn || null,
          rec.status || null,
          rec.coverage || null,
          rec.discontinued_by_scopus ? 1 : 0,
          rec.languages || null,
          rec.medline_sourced ? 1 : 0,
          rec.open_access_status || null,
          rec.articles_in_press ? 1 : 0,
          rec.source_type || null,
          rec.title_history_note || null,
          JSON.stringify(rec.related_titles || []),
          rec.main_publisher || null,
          rec.asjc_codes || null,
          JSON.stringify(rec.top_level || []),
          JSON.stringify(rec.subject_areas || []),
          meta.snapshot,
          'Scopus official source list',
          OFFICIAL_URL
        );
        stats.inserted++;
      }
    }

    db.prepare(`DELETE FROM orbit_publish_scopus_pending_titles WHERE snapshot_date=?`).run(meta.snapshot);
    for (const rec of accepted) {
      pendingStmt.run(
        rec.title,rec.issn,rec.eissn,rec.acceptance_date||null,
        rec.publisher||null,meta.snapshot,OFFICIAL_URL
      );
      stats.pending++;
    }

    db.prepare(`DELETE FROM orbit_publish_scopus_discontinued WHERE snapshot_date=?`).run(meta.snapshot);
    for (const rec of discontinued) {
      discStmt.run(
        rec.source_id||null,rec.title,rec.issn,rec.eissn,rec.publisher||null,
        rec.change_type||null,
        Number.isInteger(rec.final_year) ? rec.final_year : null,
        rec.final_volume||null,rec.final_issue||null,rec.final_pages||null,
        meta.snapshot,OFFICIAL_URL
      );
      stats.discontinuedRows++;

      let j = null;
      if (rec.source_id) {
        j = db.prepare(`SELECT * FROM orbit_publish_journals WHERE scopus_source_id=? LIMIT 1`).get(rec.source_id);
      }
      if (j) {
        db.prepare(`
          UPDATE orbit_publish_journals SET
            scopus_discontinued=1,
            scopus_final_coverage_year=COALESCE(?,scopus_final_coverage_year),
            scopus_final_coverage_volume=COALESCE(NULLIF(?,''),scopus_final_coverage_volume),
            scopus_final_coverage_issue=COALESCE(NULLIF(?,''),scopus_final_coverage_issue),
            scopus_final_coverage_pages=COALESCE(NULLIF(?,''),scopus_final_coverage_pages),
            updated_at=datetime('now')
          WHERE id=?
        `).run(
          Number.isInteger(rec.final_year) ? rec.final_year : null,
          rec.final_volume||'',rec.final_issue||'',rec.final_pages||'',j.id
        );
      }
    }
  });

  try {
    tx();
    C.finishSync(
      db,runId,stats,
      `snapshot=${meta.snapshot}; sha256=${fileSha256(xlsx)}; official source title list; quartiles not contained in this file`
    );
    C.markSourceSuccess(db,SOURCE);
  } catch (err) {
    C.failSync(db,runId,err);
    throw err;
  }

  const verify = {
    sourceIds: db.prepare(`SELECT COUNT(*) c FROM orbit_publish_journals WHERE scopus_source_id IS NOT NULL AND scopus_source_id<>''`).get().c,
    distinctSourceIds: db.prepare(`SELECT COUNT(DISTINCT scopus_source_id) c FROM orbit_publish_journals WHERE scopus_source_id IS NOT NULL AND scopus_source_id<>''`).get().c,
    active: db.prepare(`SELECT COUNT(*) c FROM orbit_publish_journals WHERE scopus_active=1`).get().c,
    inactive: db.prepare(`SELECT COUNT(*) c FROM orbit_publish_journals WHERE scopus_status='Inactive'`).get().c
  };

  if (verify.sourceIds !== meta.journal_rows) {
    throw new Error(`VERIFY_source_ids_expected_${meta.journal_rows}_got_${verify.sourceIds}`);
  }
  if (verify.distinctSourceIds !== meta.journal_rows) {
    throw new Error(`VERIFY_distinct_source_ids_expected_${meta.journal_rows}_got_${verify.distinctSourceIds}`);
  }
  if (verify.active !== meta.active_journals) {
    throw new Error(`VERIFY_active_expected_${meta.active_journals}_got_${verify.active}`);
  }
  if (verify.inactive !== meta.inactive_journals) {
    throw new Error(`VERIFY_inactive_expected_${meta.inactive_journals}_got_${verify.inactive}`);
  }

  const summary = {
    ok:true,
    source:SOURCE,
    snapshot:meta.snapshot,
    workbook:meta,
    import:stats,
    verify,
    database:{
      totalJournals:db.prepare(`SELECT COUNT(*) c FROM orbit_publish_journals`).get().c,
      scopusActive:db.prepare(`SELECT COUNT(*) c FROM orbit_publish_journals WHERE scopus_active=1`).get().c,
      scopusInactive:db.prepare(`SELECT COUNT(*) c FROM orbit_publish_journals WHERE scopus_status='Inactive'`).get().c,
      scopusDiscontinued:db.prepare(`SELECT COUNT(*) c FROM orbit_publish_journals WHERE scopus_discontinued=1`).get().c,
      pendingAccepted:db.prepare(`SELECT COUNT(*) c FROM orbit_publish_scopus_pending_titles WHERE snapshot_date=?`).get(meta.snapshot).c
    },
    backup
  };
  console.log('===== SCOPUS OFFICIAL IMPORT COMPLETE =====');
  console.log(JSON.stringify(summary,null,2));

} finally {
  try { fs.rmSync(tmp,{recursive:true,force:true}); } catch(_) {}
}
