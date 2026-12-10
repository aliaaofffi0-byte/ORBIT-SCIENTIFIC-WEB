'use strict';
const fs=require('fs');
const db=require('../src/db/connection');
const C=require('./orbit_publish_data_common');

const SOURCE='iraq_local';
const file=process.argv[2];
if(!file){console.error('Usage: node orbit_publish_import_local.js /path/to/local-journals.csv');process.exit(2);}
const runId=C.beginSync(db,SOURCE);
const stats={processed:0,inserted:0,updated:0,skipped:0};
try{
  const rows=C.parseCSV(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
  if(rows.length<2) throw new Error('local_csv_empty');
  const headers=rows[0];

  db.transaction(()=>{
    for(const r of rows.slice(1)){
      stats.processed++;
      const o=C.rowObject(headers,r);
      const title=C.pick(o,['title','journal title']);
      if(!title){stats.skipped++;continue;}
      const issn=C.normalizeIssn(C.pick(o,['issn']));
      const eissn=C.normalizeIssn(C.pick(o,['eissn','e-issn']));
      const publisher=C.pick(o,['publisher','university','institution']);
      const country=C.pick(o,['country'])||'Iraq';
      const scope=C.pick(o,['scope']);
      const subjects=C.pick(o,['subjects','subject']);
      const website=C.pick(o,['website','url']);
      const sourceUrl=C.pick(o,['source url','source_url'])||website||'https://mohesr.gov.iq/';
      const indexing=C.pick(o,['indexing']).split(';').map(x=>x.trim()).filter(Boolean);
      const existing=C.findJournal(db,[issn,eissn],title);
      if(existing){
        db.prepare(`
          UPDATE orbit_publish_journals SET
            publisher=COALESCE(NULLIF(?,''),publisher),country=?,scope=COALESCE(NULLIF(?,''),scope),
            subjects=COALESCE(NULLIF(?,''),subjects),website=COALESCE(NULLIF(?,''),website),
            indexing_json=?,source_label=CASE
              WHEN source_label IS NULL OR source_label='' THEN 'Iraqi official/local directory'
              WHEN LOWER(source_label) LIKE '%iraq%' THEN source_label
              ELSE source_label || '; Iraqi local'
            END,
            source_url=?,source_updated_at=datetime('now'),updated_at=datetime('now')
          WHERE id=?
        `).run(publisher,country,scope,subjects,website,C.mergeIndexing(existing.indexing_json,indexing),sourceUrl,existing.id);
        stats.updated++;
      }else{
        db.prepare(`
          INSERT INTO orbit_publish_journals(
            title,issn,eissn,publisher,country,scope,subjects,website,indexing_json,
            source_label,source_url,source_updated_at
          ) VALUES (?,?,?,?,?,?,?,?,?,'Iraqi official/local directory',?,datetime('now'))
        `).run(title,issn,eissn,publisher||null,country,scope||null,subjects||null,website||null,JSON.stringify(indexing),sourceUrl);
        stats.inserted++;
      }
    }
  })();

  C.finishSync(db,runId,stats,`file=${file}`);
  C.markSourceSuccess(db,SOURCE);
  console.log(JSON.stringify({ok:true,source:SOURCE,...stats},null,2));
}catch(err){
  C.failSync(db,runId,err);console.error(err);process.exit(1);
}
