'use strict';
const fs=require('fs');
const db=require('../src/db/connection');
const C=require('./orbit_publish_data_common');

const SOURCE='scopus_official';
const file=process.argv[2];
const YEAR=Number(process.argv[3]||0);
if(!file || !YEAR){
  console.error('Usage: node orbit_publish_import_scopus_official.js /path/to/permitted_scopus_export.csv YEAR');
  process.exit(2);
}

const runId=C.beginSync(db,SOURCE);
const stats={processed:0,inserted:0,updated:0,skipped:0};
try{
  const rows=C.parseCSV(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
  if(rows.length<2) throw new Error('scopus_csv_empty');
  const headers=rows[0];

  const insert=db.prepare(`
    INSERT INTO orbit_publish_journals(
      title,issn,eissn,publisher,country,subjects,indexing_json,scopus_active,
      latest_quartile,latest_year,source_label,source_updated_at
    ) VALUES (?,?,?,?,?,?,?,1,?,?, 'Scopus official/permitted export',datetime('now'))
  `);
  const update=db.prepare(`
    UPDATE orbit_publish_journals SET
      publisher=COALESCE(NULLIF(?,''),publisher),
      country=COALESCE(NULLIF(?,''),country),
      subjects=COALESCE(NULLIF(?,''),subjects),
      scopus_active=1,
      latest_quartile=COALESCE(?,latest_quartile),
      latest_year=?,
      indexing_json=?,
      source_label=CASE
        WHEN source_label IS NULL OR source_label='' THEN 'Scopus official/permitted export'
        WHEN LOWER(source_label) LIKE '%scopus official%' THEN source_label
        ELSE source_label || '; Scopus official'
      END,
      source_updated_at=datetime('now'),updated_at=datetime('now')
    WHERE id=?
  `);
  const hist=db.prepare(`
    INSERT INTO orbit_publish_journal_history(
      journal_id,year,category,quartile,citescore,percentile,source_label,source_url
    ) VALUES (?,?,?,?,?,?, 'Scopus official/permitted export',NULL)
    ON CONFLICT(journal_id,year,category) DO UPDATE SET
      quartile=excluded.quartile,citescore=excluded.citescore,percentile=excluded.percentile,
      source_label=excluded.source_label
  `);

  db.transaction(()=>{
    for(const r of rows.slice(1)){
      stats.processed++;
      const o=C.rowObject(headers,r);
      const title=C.pick(o,['Source Title','Title','Source title']);
      if(!title){stats.skipped++;continue;}
      const pissn=C.normalizeIssn(C.pick(o,['Print-ISSN','Print ISSN','ISSN']));
      const eissn=C.normalizeIssn(C.pick(o,['E-ISSN','EISSN','E-ISSN']));
      const publisher=C.pick(o,['Publisher']);
      const country=C.pick(o,['Country/Region','Country']);
      const category=C.pick(o,['ASJC Category','Subject area','Subject Area','Category']);
      const q=C.quartile(C.pick(o,['CiteScore Best Quartile','Best Quartile','Quartile']));
      const cs=Number(String(C.pick(o,['CiteScore '+YEAR,'CiteScore','CiteScoreTracker'])||'').replace(',','.'));
      const pct=Number(String(C.pick(o,['Highest percentile','Percentile'])||'').replace(/[^0-9.]/g,''));
      let j=C.findJournal(db,[pissn,eissn],title);
      if(j){
        update.run(publisher,country,category,q,YEAR,C.mergeIndexing(j.indexing_json,['Scopus']),j.id);
        stats.updated++;
      }else{
        const info=insert.run(title,pissn,eissn,publisher||null,country||null,category||null,JSON.stringify(['Scopus']),q,YEAR);
        j={id:info.lastInsertRowid};stats.inserted++;
      }
      hist.run(j.id,YEAR,category||'',q,Number.isFinite(cs)?cs:null,Number.isFinite(pct)?pct:null);
    }
  })();

  C.finishSync(db,runId,stats,`year=${YEAR}; source file=${file}`);
  C.markSourceSuccess(db,SOURCE);
  console.log(JSON.stringify({ok:true,source:SOURCE,year:YEAR,...stats},null,2));
}catch(err){
  C.failSync(db,runId,err);console.error(err);process.exit(1);
}
