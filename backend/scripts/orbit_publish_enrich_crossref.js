'use strict';
const db = require('../src/db/connection');
const C = require('./orbit_publish_data_common');

const SOURCE='crossref';
const EMAIL=String(process.env.CROSSREF_MAILTO || process.env.ORBIT_SUPPORT_EMAIL || '').trim();
const LIMIT=Math.max(1,Math.min(Number(process.argv[2]||500),5000));

function sleep(ms){return new Promise(r=>setTimeout(r,ms));}

(async()=>{
  const runId=C.beginSync(db,SOURCE);
  const stats={processed:0,inserted:0,updated:0,skipped:0};
  try{
    const rows=db.prepare(`
      SELECT * FROM orbit_publish_journals
      WHERE (issn IS NOT NULL AND issn<>'') OR (eissn IS NOT NULL AND eissn<>'')
      ORDER BY CASE WHEN source_label LIKE '%DOAJ%' THEN 0 ELSE 1 END,id
      LIMIT ?
    `).all(LIMIT);

    for(const j of rows){
      stats.processed++;
      const issn=C.normalizeIssn(j.eissn)||C.normalizeIssn(j.issn);
      if(!issn){stats.skipped++;continue;}
      const qs=EMAIL?`?mailto=${encodeURIComponent(EMAIL)}`:'';
      try{
        const b=await C.fetchBuffer(`https://api.crossref.org/journals/${encodeURIComponent(issn)}${qs}`,{
          'Accept':'application/json',
          ...(EMAIL?{'User-Agent':`OrbitScientific-Publish/2.0 (mailto:${EMAIL})`}:{})
        });
        const obj=JSON.parse(b.toString('utf8'));
        const m=obj && obj.message || {};
        const publisher=String(m.publisher||'').trim();
        const title=String(m.title||'').trim();
        const indexing=C.mergeIndexing(j.indexing_json,['Crossref']);
        db.prepare(`
          UPDATE orbit_publish_journals SET
            publisher=COALESCE(NULLIF(?,''),publisher),
            title=CASE WHEN title IS NULL OR title='' THEN COALESCE(NULLIF(?,''),title) ELSE title END,
            indexing_json=?,
            source_label=CASE
              WHEN source_label IS NULL OR source_label='' THEN 'Crossref'
              WHEN LOWER(source_label) LIKE '%crossref%' THEN source_label
              ELSE source_label || '; Crossref'
            END,
            source_updated_at=datetime('now'),updated_at=datetime('now')
          WHERE id=?
        `).run(publisher,title,indexing,j.id);
        stats.updated++;
      }catch(e){
        stats.skipped++;
        console.error(`Crossref skip journal ${j.id} ${issn}: ${e.message}`);
      }
      await sleep(EMAIL?380:1100);
    }

    C.finishSync(db,runId,stats,EMAIL?'polite pool requested':'public pool; set CROSSREF_MAILTO for production');
    C.markSourceSuccess(db,SOURCE);
    console.log(JSON.stringify({ok:true,source:SOURCE,...stats,mailtoConfigured:!!EMAIL},null,2));
  }catch(err){
    C.failSync(db,runId,err); console.error(err); process.exit(1);
  }
})();
