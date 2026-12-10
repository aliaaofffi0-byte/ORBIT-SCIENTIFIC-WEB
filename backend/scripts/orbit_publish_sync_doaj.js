'use strict';
const fs = require('fs');
const path = require('path');
const db = require('../src/db/connection');
const C = require('./orbit_publish_data_common');

const SOURCE='doaj';
const URL='https://doaj.org/csv';

function noFeeFromRow(o) {
  const apc = C.pick(o,['APC','Article processing charges (APCs)','Has APC','Publication fees']);
  const low=apc.toLowerCase();
  if (['no','none','0','false'].includes(low)) return true;
  return false;
}

(async()=>{
  const runId=C.beginSync(db,SOURCE);
  const stats={processed:0,inserted:0,updated:0,skipped:0};
  try{
    console.log('Downloading DOAJ journal CSV...');
    const buf=await C.fetchBuffer(URL, {'Accept':'text/csv,*/*;q=0.8'});
    const text=buf.toString('utf8').replace(/^\uFEFF/,'');
    const rows=C.parseCSV(text);
    if(rows.length<2) throw new Error('doaj_csv_empty');
    const headers=rows[0];

    const insert=db.prepare(`
      INSERT INTO orbit_publish_journals(
        title,alternative_title,issn,eissn,publisher,country,scope,subjects,website,
        language,open_access,apc_usd,indexing_json,scopus_active,latest_quartile,
        latest_year,source_label,source_url,source_updated_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,0,NULL,NULL,'DOAJ',?,datetime('now'))
    `);
    const update=db.prepare(`
      UPDATE orbit_publish_journals SET
        alternative_title=COALESCE(NULLIF(?,''),alternative_title),
        issn=COALESCE(?,issn),
        eissn=COALESCE(?,eissn),
        publisher=COALESCE(NULLIF(?,''),publisher),
        country=COALESCE(NULLIF(?,''),country),
        subjects=COALESCE(NULLIF(?,''),subjects),
        website=COALESCE(NULLIF(?,''),website),
        language=COALESCE(NULLIF(?,''),language),
        open_access=1,
        apc_usd=COALESCE(?,apc_usd),
        indexing_json=?,
        source_label=CASE
          WHEN source_label IS NULL OR source_label='' THEN 'DOAJ'
          WHEN LOWER(source_label) LIKE '%doaj%' THEN source_label
          ELSE source_label || '; DOAJ'
        END,
        source_updated_at=datetime('now'),
        updated_at=datetime('now')
      WHERE id=?
    `);

    const tx=db.transaction((data)=>{
      for(const r of data){
        stats.processed++;
        const o=C.rowObject(headers,r);
        const title=C.pick(o,['Journal title','Title']);
        if(!title){stats.skipped++;continue;}
        const pissn=C.normalizeIssn(C.pick(o,['Journal ISSN (print version)','ISSN (print)','pISSN','Print ISSN']));
        const eissn=C.normalizeIssn(C.pick(o,['Journal EISSN (online version)','ISSN (online)','eISSN','Online ISSN']));
        const alt=C.pick(o,['Alternative title','Alternative Title']);
        const publisher=C.pick(o,['Publisher','Publisher name']);
        const country=C.pick(o,['Country of publisher','Country']);
        const website=C.pick(o,['Journal URL','URL','Journal website']);
        const language=C.pick(o,['Languages in which the journal accepts manuscripts','Language','Languages']);
        const keywords=C.pick(o,['Keywords','Subjects','Subject']);
        const apcFlag=C.pick(o,['APC','Article processing charges (APCs)','Has APC']);
        const apcAmount=C.pick(o,['APC amount','Article processing charge amount','APC Amount']);
        const apcCurrency=C.pick(o,['Currency','APC currency']);
        let apcUsd=null;
        if (/^(no|none|0|false)$/i.test(apcFlag)) apcUsd=0;
        else if (apcAmount && /^USD$/i.test(apcCurrency)) {
          const n=Number(String(apcAmount).replace(/[^0-9.]/g,''));
          if(Number.isFinite(n)) apcUsd=n;
        }
        const existing=C.findJournal(db,[pissn,eissn],title);
        if(existing){
          update.run(
            alt,pissn,eissn,publisher,country,keywords,website,language,apcUsd,
            C.mergeIndexing(existing.indexing_json,['DOAJ']),
            existing.id
          );
          stats.updated++;
        } else {
          insert.run(
            title,alt||null,pissn,eissn,publisher||null,country||null,null,
            keywords||null,website||null,language||null,1,apcUsd,
            JSON.stringify(['DOAJ']),website||'https://doaj.org/'
          );
          stats.inserted++;
        }
      }
    });
    tx(rows.slice(1));
    C.finishSync(db,runId,stats,`DOAJ CSV bytes=${buf.length}`);
    C.markSourceSuccess(db,SOURCE);
    console.log(JSON.stringify({ok:true,source:SOURCE,...stats},null,2));
  }catch(err){
    C.failSync(db,runId,err);
    console.error(err);
    process.exit(1);
  }
})();
