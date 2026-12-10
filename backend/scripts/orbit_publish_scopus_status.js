'use strict';
const db=require('../src/db/connection');
function c(sql,...args){ return db.prepare(sql).get(...args).c; }

console.log('===== ORBIT PUBLISH SCOPUS STATUS 2.2.1 =====');
console.log('Total journals:', c(`SELECT COUNT(*) c FROM orbit_publish_journals`));
console.log('With Scopus source ID:', c(`SELECT COUNT(*) c FROM orbit_publish_journals WHERE scopus_source_id IS NOT NULL AND scopus_source_id<>''`));
console.log('Distinct Scopus source IDs:', c(`SELECT COUNT(DISTINCT scopus_source_id) c FROM orbit_publish_journals WHERE scopus_source_id IS NOT NULL AND scopus_source_id<>''`));
console.log('Scopus active:', c(`SELECT COUNT(*) c FROM orbit_publish_journals WHERE scopus_active=1`));
console.log('Scopus inactive:', c(`SELECT COUNT(*) c FROM orbit_publish_journals WHERE scopus_status='Inactive'`));
console.log('Discontinued marker:', c(`SELECT COUNT(*) c FROM orbit_publish_journals WHERE scopus_discontinued=1`));
console.log('With authoritative Scopus ISSN/eISSN:', c(`SELECT COUNT(*) c FROM orbit_publish_journals WHERE scopus_issn IS NOT NULL OR scopus_eissn IS NOT NULL`));
console.log('DOAJ + Scopus overlap:', c(`SELECT COUNT(*) c FROM orbit_publish_journals WHERE scopus_source_id IS NOT NULL AND LOWER(COALESCE(indexing_json,'')) LIKE '%doaj%'`));
console.log('Pending accepted titles:', c(`SELECT COUNT(*) c FROM orbit_publish_scopus_pending_titles`));
console.log('Discontinued-detail rows:', c(`SELECT COUNT(*) c FROM orbit_publish_scopus_discontinued`));
console.log('Quartile rows:', c(`SELECT COUNT(*) c FROM orbit_publish_journal_history WHERE quartile IN ('Q1','Q2','Q3','Q4')`));

const dup=db.prepare(`
  SELECT COUNT(*) c FROM (
    SELECT scopus_source_id
    FROM orbit_publish_journals
    WHERE scopus_source_id IS NOT NULL AND scopus_source_id<>''
    GROUP BY scopus_source_id
    HAVING COUNT(*)>1
  )
`).get().c;
console.log('Duplicate Scopus source IDs:', dup);

console.log('');
console.log('Expected from ext_list_Aug_2026.xlsx:');
console.log('Source IDs: 45393');
console.log('Active: 30200');
console.log('Inactive: 15193');
console.log('===== END =====');
