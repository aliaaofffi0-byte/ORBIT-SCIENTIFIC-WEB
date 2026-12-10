'use strict';
const db=require('../src/db/connection');
const count=t=>db.prepare(`SELECT COUNT(*) c FROM ${t}`).get().c;
console.log('===== ORBIT PUBLISH DATA STATUS =====');
console.log('journals:',count('orbit_publish_journals'));
console.log('history:',count('orbit_publish_journal_history'));
console.log('');
console.log('Quartiles:');
for(const r of db.prepare(`
  SELECT COALESCE(latest_quartile,'UNRANKED') q,COUNT(*) c
  FROM orbit_publish_journals GROUP BY q ORDER BY q
`).all()) console.log(`${r.q}: ${r.c}`);
console.log('');
console.log('Countries:', db.prepare(`SELECT COUNT(DISTINCT country) c FROM orbit_publish_journals WHERE country IS NOT NULL AND country<>''`).get().c);
console.log('Scopus official-active flag:', db.prepare(`SELECT COUNT(*) c FROM orbit_publish_journals WHERE scopus_active=1`).get().c);
console.log('DOAJ:', db.prepare(`SELECT COUNT(*) c FROM orbit_publish_journals WHERE LOWER(indexing_json) LIKE '%doaj%'`).get().c);
console.log('');
console.log('Last sync runs:');
for(const r of db.prepare(`SELECT * FROM orbit_publish_sync_runs ORDER BY id DESC LIMIT 10`).all()) console.log(r);
console.log('===== END =====');
