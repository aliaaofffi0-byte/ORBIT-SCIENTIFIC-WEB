#!/usr/bin/env node
'use strict';

/*
 ORBIT PHASE 8 — ONE-FILE COMBINED READ-ONLY TEST RUNNER
 Run from backend: node ORBIT_PHASE8_COMBINED_TESTS_v1.js

 No production DB access, migrations, real provider calls, app startup or PM2.
 Static source checks are separated from executable service-harness results.
 Missing/unverified features are never counted as PASS.
*/
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = process.cwd();
const ROUTE = path.join(ROOT, 'src/routes/paymentsV2.js');
const SERVER = path.join(ROOT, 'server.js');
const HARNESS = process.env.ORBIT_PHASE8_SERVICE_HARNESS ||
  path.join(ROOT, 'ORBIT_PHASE8_REAL_SERVICE_INTEGRATION_TESTS_v1.js');

const pass = [], fail = [], missing = [], untested = [];
const read = (p, name) => {
  if (!fs.existsSync(p)) { fail.push(`${name}: file missing (${p})`); return ''; }
  return fs.readFileSync(p, 'utf8');
};
const add = (a, s) => a.push(s);
function routeBlock(src) {
  const re = /router\.(?:post|get)\s*\(\s*['"`][^'"`]*zaincash[^'"`]*(?:webhook|callback)[^'"`]*['"`]/i;
  const m = re.exec(src);
  return m ? src.slice(m.index, m.index + 18000) : '';
}
function webhookAudit() {
  console.log('\n===== A. ZAINCASH WEBHOOK =====');
  const src = read(ROUTE, 'paymentsV2.js');
  if (!src) return;
  const w = routeBlock(src);
  if (!w) {
    add(missing, 'Webhook route: no zaincash webhook/callback route declaration detected.');
    add(untested, 'Webhook HTTP integration: route could not be identified from source.');
    return;
  }
  add(pass, 'Webhook route declaration exists.');
  const checks = [
    ['Webhook signature/JWT verification', /verifyJWT|verifySignature|verifyWebhook|jwt\.verify|signature/i],
    ['Durable event ID/deduplication reference', /\beventId\b|\bevent_id\b|notificationId|notification_id/i],
    ['Persisted webhook event record reference', /webhook_events|zaincash_webhook_events|event_id|eventId/i],
    ['Duplicate/replay branch', /duplicate|already\s*processed|processed_at|completed/i],
    ['Retry/reprocess branch', /retry|attempt|processed_at\s*=\s*NULL|pending|incomplete|reprocess/i],
    ['Gateway transaction ID lookup', /gateway_transaction_id|gatewayTransactionId|transactionId|transaction_id/i],
    ['Provider amount compared to local amount', /amount\s*(?:!==|!=|===|==)|amountCents/i],
    ['Provider currency compared to local currency', /currency\s*(?:!==|!=|===|==)/i],
    ['Unknown status safely rejected/left retryable', /unknown|unsupported|default|else\s*\{/i]
  ];
  checks.forEach(([name, re], i) => {
    const found = re.test(w);
    // Presence-only checks are not represented as full behavioral proof.
    if (found && i < 6) add(pass, `${name}: source reference detected (not runtime proof).`);
    else if (found && i >= 6) add(untested, `${name}: matching code token found, but semantic comparison/behavior needs runtime assertion.`);
    else add(missing, `${name}: not detected in webhook handler source.`);
  });
  add(untested, 'Webhook HTTP execution with disposable DB/fake provider: not run by this source-audit runner.');
}
function u08Audit() {
  console.log('\n===== B. U-08 ROUTE NORMALIZATION / REQUEST ID =====');
  const s = read(SERVER, 'server.js');
  if (!s) return;
  const reqId = /req\.requestId\s*=|req\.id\s*=|x-request-id|requestIdMiddleware/i.test(s);
  const normalizer = /normalizePath|normalizeRoute|trailing.?slash|canonicalize.*path/i.test(s);
  if (reqId) add(pass, 'Request ID implementation reference found in server.js.');
  else add(missing, 'U-08 request ID middleware/assignment: not found in server.js.');
  if (normalizer) add(pass, 'Path normalization implementation reference found in server.js.');
  else add(missing, 'U-08 route/path normalization middleware: not found in server.js.');
  if (/ORBIT_API_REQUEST_INTEGRITY_V1/.test(s) &&
      /cross_site_request_blocked/.test(s) && /untrusted_origin/.test(s))
    add(pass, 'Existing API request-integrity middleware (Origin / Fetch-Site) is present.');
  else add(fail, 'Expected API request-integrity middleware markers not found.');
  if (/app\.use\s*\(\s*['"`]\/api['"`]\s*,\s*orbitApiLimiter\s*\)/.test(s))
    add(pass, 'Global /api rate limiter is mounted.');
  else add(fail, 'Global /api rate limiter mount not confirmed.');
  add(untested, 'U-08 live route behavior (slash/no-slash, query, encoded paths): not exercised.');
}
function runServiceHarness() {
  console.log('\n===== C. EXISTING ISOLATED SERVICE TESTS =====');
  if (!fs.existsSync(HARNESS)) {
    add(untested, `Prior isolated service harness not found: ${HARNESS}`);
    return;
  }
  const r = spawnSync(process.execPath, [HARNESS], {
    cwd: ROOT, encoding: 'utf8', timeout: 120000,
    maxBuffer: 8 * 1024 * 1024,
    env: { ...process.env, NODE_ENV: 'test', ORBIT_TEST_MODE: '1' }
  });
  const out = `${r.stdout || ''}\n${r.stderr || ''}`;
  console.log(out.trim());
  const p = out.match(/PASSED\s*=\s*(\d+)/i);
  const f = out.match(/FAILED\s*=\s*(\d+)/i);
  if (r.error) add(fail, `Service harness execution error: ${r.error.message}`);
  else if (r.status === 0 && p && f && Number(f[1]) === 0)
    add(pass, `Existing service harness executed: ${p[1]} PASS, 0 FAIL.`);
  else add(fail, `Existing service harness failed/unclear: exit=${r.status}, passed=${p?.[1] ?? '?'}, failed=${f?.[1] ?? '?'}.`);
  if (/PRODUCTION_DB\s*=\s*NOT_OPENED/i.test(out) &&
      /MIGRATIONS\s*=\s*NOT_RUN/i.test(out) &&
      /PM2\s*=\s*NOT_TOUCHED/i.test(out))
    add(pass, 'Service harness reports production DB untouched, migrations not run, PM2 untouched.');
  else add(untested, 'Service harness safety markers were not all present in its output.');
  if (/WEBHOOK_HTTP_ROUTE\s*=\s*NOT_TESTED/i.test(out))
    add(untested, 'Prior service harness explicitly does not test the webhook HTTP route.');
}
function list(label, arr) {
  console.log(`\n${label} (${arr.length})`);
  if (!arr.length) console.log('  - none');
  arr.forEach((x, i) => console.log(`  ${i + 1}. ${x}`));
}
console.log('ORBIT PHASE 8 — COMBINED READ-ONLY TEST RUNNER');
console.log(`ROOT=${ROOT}`);
console.log(`TIME=${new Date().toISOString()}`);
console.log('PRODUCTION_DB=NOT_OPENED_BY_THIS_RUNNER');
console.log('MIGRATIONS=NOT_RUN');
console.log('REAL_PROVIDER_CALLS=NO');
console.log('PM2=NOT_TOUCHED');
webhookAudit();
u08Audit();
runServiceHarness();
console.log('\n===== D. UNIFIED SUMMARY =====');
list('PASS — executed or positively confirmed', pass);
list('FAIL — confirmed test failures', fail);
list('NOT IMPLEMENTED / NOT FOUND', missing);
list('NOT TESTED — runtime proof still required', untested);
console.log('\n===== FINAL =====');
console.log(`PASSED=${pass.length}`);
console.log(`FAILED=${fail.length}`);
console.log(`NOT_IMPLEMENTED=${missing.length}`);
console.log(`NOT_TESTED=${untested.length}`);
console.log('PRODUCTION_DB=NOT_OPENED_BY_THIS_RUNNER');
console.log('MIGRATIONS=NOT_RUN');
console.log('REAL_PROVIDER_CALLS=NO');
console.log('PM2=NOT_TOUCHED');
console.log(`RESULT=${fail.length ? 'FAIL' : (missing.length || untested.length) ? 'PARTIAL_WITH_GAPS' : 'PASS'}`);
