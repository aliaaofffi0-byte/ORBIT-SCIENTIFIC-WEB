'use strict';

const path = require('path');
require('dotenv').config({
  path: path.join(__dirname, '..', '.env')
});

const db = require('../src/db/connection');
const C = require('./orbit_publish_data_common');

const SOURCE='crossref';
const EMAIL=String(process.env.CROSSREF_MAILTO || process.env.ORBIT_SUPPORT_EMAIL || '').trim();
const LIMIT=Math.max(1,Math.min(Number(process.argv[2]||100),5000));

function sleep(ms){return new Promise(r=>setTimeout(r,ms));}
function isTransientCrossrefError(msg){
  return (
    /^HTTP_(408|425|429|500|502|503|504)\b/.test(msg)
    || /(ETIMEDOUT|ECONNRESET|EAI_AGAIN|ECONNREFUSED|socket hang up|timeout|timed out)/i.test(msg)
  );
}

async function fetchCrossrefWithRetry(issn,qs){
  const url=`https://api.crossref.org/journals/${encodeURIComponent(issn)}${qs}`;

  for(let attempt=1;attempt<=3;attempt++){
    try{
      return await C.fetchBuffer(
        url,
        {
          'Accept':'application/json',
          ...(EMAIL?{
            'User-Agent':`OrbitScientific-Publish/2.7.0 (mailto:${EMAIL})`
          }:{})
        }
      );
    }catch(e){
      const msg=String(
        e && e.message ? e.message : e
      ).slice(0,1000);

      if(/^HTTP_404\b/.test(msg)){
        throw e;
      }

      if(!isTransientCrossrefError(msg) || attempt>=3){
        throw e;
      }

      const waitMs=attempt===1 ? 2000 : 5000;

      console.error(
        `Crossref transient ${issn} attempt ${attempt}/3: ${msg}; retry in ${waitMs}ms`
      );

      await sleep(waitMs);
    }
  }

  throw new Error('crossref_retry_exhausted');
}


(async()=>{
  const runId=C.beginSync(db,SOURCE);
  const stats={processed:0,inserted:0,updated:0,skipped:0};
  let notFoundCount=0;
  let errorCount=0;

  try{
    const rows=db.prepare(`
      SELECT * FROM orbit_publish_journals
      WHERE
        (
          TRIM(COALESCE(issn,''))<>''
          OR TRIM(COALESCE(eissn,''))<>''
          OR TRIM(COALESCE(scopus_issn,''))<>''
          OR TRIM(COALESCE(scopus_eissn,''))<>''
        )
        AND (
          crossref_status IS NULL
          OR TRIM(COALESCE(crossref_status,''))=''
          OR (
            crossref_status='error'
            AND COALESCE(crossref_attempts,0)<3
          )
        )
      ORDER BY
        CASE WHEN crossref_status='error' THEN 1 ELSE 0 END,
        CASE WHEN source_label LIKE '%DOAJ%' THEN 0 ELSE 1 END,
        id
      LIMIT ?
    `).all(LIMIT);

    for(const j of rows){
      stats.processed++;

      const issns=[
        j.eissn,
        j.issn,
        j.scopus_eissn,
        j.scopus_issn
      ]
        .map(v=>C.normalizeIssn(v))
        .filter(Boolean)
        .filter((v,i,a)=>a.indexOf(v)===i);

      if(!issns.length){
        stats.skipped++;
        continue;
      }

      const qs=EMAIL?`?mailto=${encodeURIComponent(EMAIL)}`:'';
      let result=null;

      for(let i=0;i<issns.length;i++){
        const issn=issns[i];

        try{
            const b=await fetchCrossrefWithRetry(issn,qs);

          const obj=JSON.parse(b.toString('utf8'));
          const m=obj && obj.message || {};

          result={
            ok:true,
            issn,
            title:String(m.title||'').trim(),
            publisher:String(m.publisher||'').trim()
          };

          break;
        }catch(e){
          const msg=String(
            e && e.message ? e.message : e
          ).slice(0,1000);

          if(/^HTTP_404\b/.test(msg)){
            result={
              ok:false,
              status:'not_found',
              issn,
              error:msg
            };

            if(i<issns.length-1){
              await sleep(EMAIL?380:1100);
              continue;
            }

            break;
          }

          result={
            ok:false,
            status:'error',
            issn,
            error:msg
          };

          break;
        }
      }

      if(result && result.ok){
        db.prepare(`
          UPDATE orbit_publish_journals
          SET
            crossref_issn=?,
            crossref_title=?,
            crossref_publisher=?,
            crossref_status='success',
            crossref_checked_at=datetime('now'),
            crossref_last_error=NULL,
            crossref_attempts=COALESCE(crossref_attempts,0)+1
          WHERE id=?
        `).run(
          result.issn,
          result.title,
          result.publisher,
          j.id
        );

        stats.updated++;
      }else{
        const status=
          result && result.status
            ? result.status
            : 'error';

          if(status==='not_found'){
            notFoundCount++;
          }else{
            errorCount++;
          }

        const issn=
          result && result.issn
            ? result.issn
            : issns[0];

        const msg=
          result && result.error
            ? result.error
            : 'crossref_unknown_error';

        db.prepare(`
          UPDATE orbit_publish_journals
          SET
            crossref_issn=?,
            crossref_status=?,
            crossref_checked_at=datetime('now'),
            crossref_last_error=?,
            crossref_attempts=COALESCE(crossref_attempts,0)+1
          WHERE id=?
        `).run(
          issn,
          status,
          msg,
          j.id
        );

        stats.skipped++;

        console.error(
          `Crossref ${status} journal ${j.id} ${issn}: ${msg}`
        );
      }

      await sleep(EMAIL?380:1100);
    }

    C.finishSync(
      db,
      runId,
      stats,
      `v2.7.0-resumable-retry-safe; ${EMAIL?'polite pool requested':'public pool; set CROSSREF_MAILTO for production'}`
    );

      if(errorCount===0){
        C.markSourceSuccess(db,SOURCE);
      }else{
        console.error(
          `Crossref source success not marked: ${errorCount} error row(s) in this batch.`
        );
      }

    console.log(JSON.stringify({
      ok:true,
        version:'2.7.0',
      source:SOURCE,
      ...stats,
        notFound:notFoundCount,
        errors:errorCount,
        retrySafe:true,
        mailtoConfigured:!!EMAIL
    },null,2));
  }catch(err){
    C.failSync(db,runId,err);
    console.error(err);
    process.exit(1);
  }
})();
