'use strict';

/**
 * Orbit Publish journal CSV importer.
 * Usage:
 *   cd /root/backend
 *   node /path/to/import_journals.js /path/to/journals.csv
 *
 * Expected headers:
 * title,alternative_title,issn,eissn,publisher,country,scope,subjects,website,language,
 * open_access,apc_usd,indexing,scopus_active,latest_quartile,latest_year,
 * source_label,source_url,source_updated_at
 *
 * `indexing` can be semicolon-separated: Scopus;Web of Science;DOAJ
 */
const fs = require('fs');
const path = require('path');

const backendRoot = process.cwd();
const db = require(path.join(backendRoot, 'src/db/connection'));

function parseCSV(text) {
  const rows = [];
  let row = [], cell = '', inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i+1] === '"') { cell += '"'; i++; }
        else inQuotes = false;
      } else cell += ch;
    } else {
      if (ch === '"') inQuotes = true;
      else if (ch === ',') { row.push(cell); cell = ''; }
      else if (ch === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
      else cell += ch;
    }
  }
  if (cell.length || row.length) { row.push(cell.replace(/\r$/, '')); rows.push(row); }
  return rows.filter(r => r.some(v => String(v).trim() !== ''));
}

function truthy(v) {
  return ['1','true','yes','y','نعم'].includes(String(v || '').trim().toLowerCase());
}
function q(v) {
  const x = String(v || '').trim().toUpperCase();
  return ['Q1','Q2','Q3','Q4'].includes(x) ? x : null;
}

const file = process.argv[2];
if (!file) {
  console.error('Usage: node import_journals.js /path/to/journals.csv');
  process.exit(2);
}
const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
const rows = parseCSV(text);
if (rows.length < 2) {
  console.error('CSV has no data rows');
  process.exit(2);
}
const headers = rows[0].map(h => h.trim());
const data = rows.slice(1).map(r => Object.fromEntries(headers.map((h, i) => [h, r[i] ?? ''])));

const stmtByIssn = db.prepare(`
  INSERT INTO orbit_publish_journals(
    title,alternative_title,issn,eissn,publisher,country,scope,subjects,website,
    language,open_access,apc_usd,indexing_json,scopus_active,latest_quartile,
    latest_year,source_label,source_url,source_updated_at,updated_at
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,datetime('now'))
  ON CONFLICT(issn) DO UPDATE SET
    title=excluded.title,alternative_title=excluded.alternative_title,
    eissn=COALESCE(excluded.eissn,orbit_publish_journals.eissn),
    publisher=excluded.publisher,country=excluded.country,scope=excluded.scope,
    subjects=excluded.subjects,website=excluded.website,language=excluded.language,
    open_access=excluded.open_access,apc_usd=excluded.apc_usd,
    indexing_json=excluded.indexing_json,scopus_active=excluded.scopus_active,
    latest_quartile=excluded.latest_quartile,latest_year=excluded.latest_year,
    source_label=excluded.source_label,source_url=excluded.source_url,
    source_updated_at=excluded.source_updated_at,updated_at=datetime('now')
`);

const insertNoIssn = db.prepare(`
  INSERT INTO orbit_publish_journals(
    title,alternative_title,issn,eissn,publisher,country,scope,subjects,website,
    language,open_access,apc_usd,indexing_json,scopus_active,latest_quartile,
    latest_year,source_label,source_url,source_updated_at
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
`);

let processed = 0, skipped = 0;
db.transaction(() => {
  for (const j of data) {
    const title = String(j.title || '').trim();
    if (!title) { skipped++; continue; }
    const indexing = String(j.indexing || '').split(';').map(x => x.trim()).filter(Boolean);
    const vals = [
      title,
      String(j.alternative_title || '').trim() || null,
      String(j.issn || '').trim() || null,
      String(j.eissn || '').trim() || null,
      String(j.publisher || '').trim() || null,
      String(j.country || '').trim() || null,
      String(j.scope || '').trim() || null,
      String(j.subjects || '').trim() || null,
      String(j.website || '').trim() || null,
      String(j.language || '').trim() || null,
      truthy(j.open_access) ? 1 : 0,
      String(j.apc_usd || '').trim() === '' ? null : Number(j.apc_usd),
      JSON.stringify(indexing),
      truthy(j.scopus_active) ? 1 : 0,
      q(j.latest_quartile),
      String(j.latest_year || '').trim() === '' ? null : Number(j.latest_year),
      String(j.source_label || '').trim() || null,
      String(j.source_url || '').trim() || null,
      String(j.source_updated_at || '').trim() || null
    ];
    if (vals[2]) stmtByIssn.run(...vals);
    else insertNoIssn.run(...vals);
    processed++;
  }
})();
console.log(JSON.stringify({ ok: true, processed, skipped }, null, 2));
