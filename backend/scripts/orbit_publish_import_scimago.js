'use strict';

const fs=require('fs');
const db=require('../src/db/connection');
const C=require('./orbit_publish_data_common');

const SOURCE='scimago_sjr';
const file=process.argv[2];
const YEAR=Number(process.argv[3]||0);

if(!file || !YEAR){
  console.error('Usage: node orbit_publish_import_scimago.js /path/to/scimagojr.csv YEAR');
  process.exit(2);
}

function categoriesWithQuartiles(v,bestQ){
  const parts=String(v||'').split(';').map(x=>x.trim()).filter(Boolean);
  const out=[];
  for(const p of parts){
    const q=C.quartile(p)||bestQ||null;
    const cat=p.replace(/\s*\(Q[1-4]\)\s*/ig,'').trim();
    if(cat) out.push({category:cat,quartile:q});
  }
  if(!out.length) out.push({category:'',quartile:bestQ||null});
  return out;
}

const runId=C.beginSync(db,SOURCE);
const stats={processed:0,inserted:0,updated:0,skipped:0};

try{
  const text=fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'');
  const delimiter=C.detectDelimiter(text);
  const rows=C.parseCSV(text,delimiter);

  if(rows.length<2) throw new Error('scimago_csv_empty');

  const headers=rows[0];

  console.log('SCIMAGO_DELIMITER:', delimiter === '\t' ? 'TAB' : delimiter);
  console.log('SCIMAGO_COLUMNS:', headers.length);
  console.log('SCIMAGO_HEADER_PREVIEW:', headers.slice(0,12).join(' | '));

  const insert=db.prepare(`
    INSERT INTO orbit_publish_journals(
      title,issn,eissn,publisher,country,subjects,indexing_json,scopus_active,
      latest_quartile,latest_year,source_label,source_url,source_updated_at
    ) VALUES (
      ?,?,?,?,?,?,?,0,?,?,
      'SCImago SJR (based on Scopus data)',
      'https://www.scimagojr.com/',
      datetime('now')
    )
  `);

  const update=db.prepare(`
    UPDATE orbit_publish_journals SET
      publisher=COALESCE(NULLIF(?,''),publisher),
      country=COALESCE(NULLIF(?,''),country),
      subjects=COALESCE(NULLIF(?,''),subjects),
      latest_quartile=COALESCE(?,latest_quartile),
      latest_year=CASE
        WHEN latest_year IS NULL OR ? >= latest_year THEN ?
        ELSE latest_year
      END,
      indexing_json=?,
      source_label=CASE
        WHEN source_label IS NULL OR source_label=''
          THEN 'SCImago SJR (based on Scopus data)'
        WHEN LOWER(source_label) LIKE '%scimago%'
          THEN source_label
        ELSE source_label || '; SCImago SJR'
      END,
      source_url='https://www.scimagojr.com/',
      source_updated_at=datetime('now'),
      updated_at=datetime('now')
    WHERE id=?
  `);

  const hist=db.prepare(`
    INSERT INTO orbit_publish_journal_history(
      journal_id,year,category,quartile,citescore,percentile,source_label,source_url
    ) VALUES (
      ?,?,?,?,NULL,NULL,'SCImago SJR','https://www.scimagojr.com/'
    )
    ON CONFLICT(journal_id,year,category) DO UPDATE SET
      quartile=excluded.quartile,
      source_label=excluded.source_label,
      source_url=excluded.source_url
  `);

  db.transaction(()=>{
    for(const r of rows.slice(1)){
      stats.processed++;
      const o=C.rowObject(headers,r);

      const type=C.pick(o,['Type','Source Type']).toLowerCase();
      if(type && type !== 'journal'){
        stats.skipped++;
        continue;
      }

      const title=C.pick(o,['Title','Source title','Source Title']);
      if(!title){
        stats.skipped++;
        continue;
      }

      const issnRaw=C.pick(o,['Issn','ISSN']);
      const issns=C.splitIssns(issnRaw);
      const pissn=issns[0]||null;
      const eissn=issns[1]||null;

      const publisher=C.pick(o,['Publisher']);
      const country=C.pick(o,['Country']);
      const categories=C.pick(o,['Categories','Category']);
      const areas=C.pick(o,['Areas','Subject Area','Subject Areas']);

      const bestQ=C.quartile(
        C.pick(o,[
          'SJR Best Quartile',
          'SJR Quartile',
          'Best Quartile',
          'Quartile'
        ])
      );

      let j=C.findJournal(db,issns,title);

      if(j){
        update.run(
          publisher,
          country,
          areas||categories,
          bestQ,
          YEAR,
          YEAR,
          C.mergeIndexing(j.indexing_json,['SCImago SJR']),
          j.id
        );
        stats.updated++;
      }else{
        const info=insert.run(
          title,
          pissn,
          eissn,
          publisher||null,
          country||null,
          areas||categories||null,
          JSON.stringify(['SCImago SJR']),
          bestQ,
          YEAR
        );
        j={id:info.lastInsertRowid};
        stats.inserted++;
      }

      for(const c of categoriesWithQuartiles(categories,bestQ)){
        hist.run(j.id,YEAR,c.category,c.quartile);
      }
    }
  })();

  C.finishSync(
    db,runId,stats,
    `year=${YEAR}; delimiter=${delimiter === '\t' ? 'TAB' : delimiter}; ` +
    `SJR quartiles labeled as SCImago, not official Scopus CiteScore quartiles`
  );
  C.markSourceSuccess(db,SOURCE);

  console.log(JSON.stringify({
    ok:true,
    source:SOURCE,
    year:YEAR,
    delimiter: delimiter === '\t' ? 'TAB' : delimiter,
    ...stats
  },null,2));

}catch(err){
  C.failSync(db,runId,err);
  console.error(err);
  process.exit(1);
}
