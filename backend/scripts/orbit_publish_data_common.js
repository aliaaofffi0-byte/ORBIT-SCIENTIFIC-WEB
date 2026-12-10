'use strict';
const https = require('https');
const http = require('http');

function detectDelimiter(text) {
  const sample = String(text || '').split(/\r?\n/).find(line => line.trim()) || '';
  const counts = { ',': 0, ';': 0, '\t': 0 };
  let quoted = false;
  for (let i = 0; i < sample.length; i++) {
    const ch = sample[i];
    if (ch === '"') {
      if (quoted && sample[i+1] === '"') { i++; continue; }
      quoted = !quoted;
      continue;
    }
    if (!quoted && Object.prototype.hasOwnProperty.call(counts, ch)) counts[ch]++;
  }
  return Object.entries(counts).sort((a,b) => b[1]-a[1])[0][0] || ',';
}

function parseCSV(text, forcedDelimiter) {
  const delimiter = forcedDelimiter || detectDelimiter(text);
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i+1] === '"') { cell += '"'; i++; }
        else quoted = false;
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') quoted = true;
      else if (ch === delimiter) { row.push(cell); cell = ''; }
      else if (ch === '\n') {
        row.push(cell.replace(/\r$/, ''));
        rows.push(row);
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
  }
  if (cell.length || row.length) {
    row.push(cell.replace(/\r$/, ''));
    rows.push(row);
  }
  return rows.filter(r => r.some(v => String(v || '').trim()));
}

function normalizeHeader(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}]+/gu,' ')
    .trim();
}

function rowObject(headers, row) {
  const out = {};
  headers.forEach((h,i) => out[normalizeHeader(h)] = row[i] ?? '');
  return out;
}

function pick(obj, names) {
  for (const n of names) {
    const key = normalizeHeader(n);
    if (obj[key] !== undefined && String(obj[key]).trim() !== '') return String(obj[key]).trim();
  }
  return '';
}

function truthy(v) {
  return ['1','true','yes','y','نعم'].includes(String(v || '').trim().toLowerCase());
}

function quartile(v) {
  const m = String(v || '').toUpperCase().match(/\bQ[1-4]\b/);
  return m ? m[0] : null;
}

function normalizeIssn(v) {
  const x = String(v || '').toUpperCase().replace(/[^0-9X]/g,'');
  if (x.length !== 8) return null;
  return x.slice(0,4)+'-'+x.slice(4);
}

function splitIssns(v) {
  return String(v || '')
    .split(/[;,|]/)
    .map(normalizeIssn)
    .filter(Boolean);
}

function fetchBuffer(url, headers = {}, redirects = 0) {
  if (redirects > 8) return Promise.reject(new Error('too_many_redirects'));
  return new Promise((resolve,reject)=>{
    const u = new URL(url);
    const lib = u.protocol === 'http:' ? http : https;
    const req = lib.request({
      protocol:u.protocol,
      hostname:u.hostname,
      port:u.port || undefined,
      path:u.pathname + u.search,
      method:'GET',
      headers:{
        'User-Agent':'OrbitScientific-Publish/2.1',
        'Accept-Encoding':'identity',
        ...headers
      }
    }, res => {
      if ([301,302,303,307,308].includes(res.statusCode) && res.headers.location) {
        res.resume();
        return resolve(fetchBuffer(new URL(res.headers.location, url).toString(), headers, redirects+1));
      }
      const chunks=[];
      res.on('data',c=>chunks.push(c));
      res.on('end',()=>{
        const b=Buffer.concat(chunks);
        if (res.statusCode < 200 || res.statusCode >= 300) {
          return reject(new Error(`HTTP_${res.statusCode}: ${b.toString('utf8',0,300)}`));
        }
        resolve(b);
      });
    });
    req.setTimeout(60000,()=>req.destroy(new Error('timeout')));
    req.on('error',reject);
    req.end();
  });
}

function mergeIndexing(existing, additions) {
  let arr=[];
  try {
    arr=JSON.parse(existing || '[]');
    if(!Array.isArray(arr)) arr=[];
  } catch(_){ arr=[]; }
  const set = new Map();
  [...arr,...additions].filter(Boolean)
    .forEach(x=>set.set(String(x).toLowerCase(),String(x)));
  return JSON.stringify([...set.values()]);
}

function findJournal(db, issns, title) {
  for (const issn of issns.filter(Boolean)) {
    const r = db.prepare(`
      SELECT * FROM orbit_publish_journals
      WHERE REPLACE(UPPER(COALESCE(issn,'')),'-','')=REPLACE(UPPER(?),'-','')
         OR REPLACE(UPPER(COALESCE(eissn,'')),'-','')=REPLACE(UPPER(?),'-','')
      LIMIT 1
    `).get(issn,issn);
    if (r) return r;
  }
  if (title) {
    return db.prepare(`
      SELECT * FROM orbit_publish_journals
      WHERE LOWER(TRIM(title))=LOWER(TRIM(?))
      LIMIT 1
    `).get(title) || null;
  }
  return null;
}

function beginSync(db, sourceKey) {
  const r=db.prepare(`
    INSERT INTO orbit_publish_sync_runs(source_key,status)
    VALUES (?,'running')
  `).run(sourceKey);
  return r.lastInsertRowid;
}

function finishSync(db,id,stats,message='') {
  db.prepare(`
    UPDATE orbit_publish_sync_runs
    SET status='success',finished_at=datetime('now'),
        processed=?,inserted=?,updated=?,skipped=?,message=?
    WHERE id=?
  `).run(
    stats.processed||0, stats.inserted||0, stats.updated||0,
    stats.skipped||0, message||null, id
  );
}

function failSync(db,id,err) {
  db.prepare(`
    UPDATE orbit_publish_sync_runs
    SET status='failed',finished_at=datetime('now'),message=?
    WHERE id=?
  `).run(String(err && (err.stack||err.message) || err).slice(0,4000),id);
}

function markSourceSuccess(db,key) {
  db.prepare(`
    UPDATE orbit_publish_source_registry
    SET last_success_at=datetime('now'),updated_at=datetime('now')
    WHERE source_key=?
  `).run(key);
}

module.exports={
  detectDelimiter,parseCSV,normalizeHeader,rowObject,pick,truthy,quartile,
  normalizeIssn,splitIssns,fetchBuffer,mergeIndexing,findJournal,
  beginSync,finishSync,failSync,markSourceSuccess
};
