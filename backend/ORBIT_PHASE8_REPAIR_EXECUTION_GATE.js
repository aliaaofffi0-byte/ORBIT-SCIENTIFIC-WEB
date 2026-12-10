#!/usr/bin/env node
'use strict';

/**
 * ORBIT PHASE 8 — PAYMENT SAFETY REPAIR EXECUTION GATE
 * Version: 1.0.0
 *
 * PURPOSE
 * -------
 * This is a fail-closed staging preflight and implementation contract.
 * It is intentionally NOT a blind patcher: the supplied evidence does not
 * contain the current DDL for payment_tokens / recurring_memberships, the
 * active migration runner, or a verified ZainCash inquiry amount/currency
 * contract. Guessing any of these could corrupt staging or mis-reconcile money.
 *
 * SAFE USE
 * --------
 *   node ORBIT_PHASE8_REPAIR_EXECUTION_GATE.js --root /path/to/staging/backend
 *
 * Default mode is READ-ONLY. It does not modify source, database, migrations,
 * PM2, production, or call a payment provider.
 *
 * Exit codes:
 *   0 = preflight evidence complete enough to begin controlled implementation
 *   2 = blockers found; do not install or run migrations
 *   3 = unsafe target / source mismatch
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const EXPECTED = {
  'src/services/paymentV2.js': 'babb780f07774dd47551d587af2905b5fba4aa44441daf9e6dee7e5348b518ea',
  'src/services/recurringBillingV2.js': '129acfc6d32027ac9ce9a99020fa41e3733c49d6483dc68548fc52000544c6e7',
  'src/services/membershipBillingV2.js': '26079159416e0c855a61dc202b01d5c01ad81e1581255f3473b72df7611c32b3',
  'src/services/zaincashV2.js': 'eb2d5b1d8ee20350907771099a9cf691967c2c55bbe56679016072a00912e2f9',
  'src/routes/paymentsV2.js': '41f2090c0a2c087fcecc3504b6b389599860caa1563513a1a7644965816b19f7'
};

const REQUIRED = Object.keys(EXPECTED);
const args = process.argv.slice(2);
const rootArg = args.includes('--root') ? args[args.indexOf('--root') + 1] : null;
const root = path.resolve(rootArg || process.cwd());
const findings = [];
let failed = false;

function add(level, code, detail) {
  findings.push({ level, code, detail });
  if (level === 'BLOCKER' || level === 'FAIL') failed = true;
}
function sha(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}
function read(file) {
  return fs.readFileSync(path.join(root, file), 'utf8');
}
function exists(file) {
  return fs.existsSync(path.join(root, file));
}
function checkFileHash(rel) {
  const full = path.join(root, rel);
  if (!fs.existsSync(full)) {
    add('BLOCKER', 'SOURCE_MISSING', `${rel} is missing`);
    return;
  }
  const actual = sha(full);
  if (actual !== EXPECTED[rel]) {
    add('BLOCKER', 'SOURCE_HASH_MISMATCH',
      `${rel}: expected ${EXPECTED[rel]}, found ${actual}. Re-audit this exact source; do not apply an old patch.`);
  } else {
    add('PASS', 'SOURCE_HASH_OK', `${rel} matches the audited evidence snapshot`);
  }
}

function inspectSource() {
  for (const rel of REQUIRED) checkFileHash(rel);

  if (!exists('src/db/migrations')) {
    add('BLOCKER', 'MIGRATION_DIR_MISSING', 'src/db/migrations not found; active migration path is unknown.');
  } else {
    const files = fs.readdirSync(path.join(root, 'src/db/migrations')).filter(x => x.endsWith('.sql'));
    add('INFO', 'MIGRATION_INVENTORY', `Found ${files.length} SQL migration files in src/db/migrations.`);
    const payment = files.filter(x => /payment|recurring|token|fulfill/i.test(x));
    add('INFO', 'PAYMENT_MIGRATIONS', payment.length ? payment.join(', ') : 'No payment/recurring/fulfillment-named migrations found.');
  }

  const routes = exists('src/routes/paymentsV2.js') ? read('src/routes/paymentsV2.js') : '';
  const paymentSvc = exists('src/services/paymentV2.js') ? read('src/services/paymentV2.js') : '';
  const recurring = exists('src/services/recurringBillingV2.js') ? read('src/services/recurringBillingV2.js') : '';
  const zain = exists('src/services/zaincashV2.js') ? read('src/services/zaincashV2.js') : '';

  if (routes && /manual_proof_only/.test(routes) &&
      /automaticCharging:\s*false/.test(routes) &&
      /autoRenew:\s*false/.test(routes)) {
    add('PASS', 'MANUAL_ONLY_POLICY_PRESENT', 'Manual-proof-only policy indicators found; preserve them unchanged.');
  } else {
    add('BLOCKER', 'MANUAL_ONLY_POLICY_UNCONFIRMED',
      'Could not confirm manual-proof-only policy. Do not enable saved-card charging or recurring processing.');
  }

  if (paymentSvc && /status IN \('pending',\s*'requires_action',\s*'processing'\)/.test(paymentSvc) &&
      /result\.changes\s*!==\s*1/.test(paymentSvc)) {
    add('PASS', 'PAID_TRANSITION_GUARD_PRESENT', 'markPaid guarded update and affected-row check detected.');
  } else {
    add('BLOCKER', 'PAID_TRANSITION_GUARD_MISSING',
      'markPaid guarded transition was not confirmed in the target source.');
  }

  if (routes && /finalizeZaincashTransaction\s*\(/.test(routes) &&
      /fulfillPaidZaincashTransaction\s*\(/.test(routes)) {
    add('FAIL', 'ZAINCASH_FINALIZATION_REVIEW_REQUIRED',
      'Review the full async call chain: finalizer and fulfillment must be awaited; already-paid payments must retry unfinished fulfillment.');
  }
  if (routes && /processed\s*=\s*1/.test(routes)) {
    add('FAIL', 'WEBHOOK_ACK_REVIEW_REQUIRED',
      'Webhook processed=1 must only follow completed finalization/fulfillment, or a durable retry record under an explicitly approved acknowledgement policy.');
  }
  if (routes && /zaincash-success/.test(routes)) {
    add('FAIL', 'SUCCESS_REDIRECT_REVIEW_REQUIRED',
      'Success redirect must require local paid state and required fulfillment completion, not provider status alone.');
  }
  if (recurring && /chargeSavedToken/.test(recurring)) {
    add('INFO', 'RECURRING_CHARGE_CODE_PRESENT',
      'Recurring charge implementation exists. Keep it hard-disabled under manual-proof-only policy; do not run due-membership jobs.');
  }
  if (zain && /inquiry/.test(zain)) {
    add('BLOCKER', 'GATEWAY_CONTRACT_REQUIRED',
      'Obtain the provider-approved inquiry response contract (transaction reference, status, amount, currency, units) before implementing amount/currency reconciliation. Do not guess aliases or units.');
  }
}

function inspectDatabase() {
  const dbFiles = [
    'data/orbit.db', 'data/orbit.sqlite', 'orbit.db',
    'database/orbit.db', 'src/db/orbit.db'
  ];
  const found = dbFiles.filter(exists);
  if (!found.length) {
    add('BLOCKER', 'STAGING_DB_NOT_FOUND',
      'No known staging DB file found by conventional paths. Supply the exact staging DB path and inspect it read-only.');
    return;
  }
  add('INFO', 'STAGING_DB_CANDIDATE',
    `Candidate DB file(s): ${found.join(', ')}. This script does not open or modify databases.`);
  add('BLOCKER', 'LIVE_SCHEMA_ATTESTATION_REQUIRED',
    'Run read-only sqlite_master / PRAGMA table_info checks for payment_tokens, recurring_memberships, payment_transactions, payment_webhook_events, and relevant indexes. Current exact DDL was not present in supplied migration set.');
}

function report() {
  console.log('\nORBIT PHASE 8 — REPAIR PREFLIGHT');
  console.log(`Target: ${root}`);
  console.log('Mode: READ-ONLY; no source or database writes; no provider calls.\n');
  for (const f of findings) {
    console.log(`[${f.level}] ${f.code}: ${f.detail}`);
  }
  console.log('\nDECISION: ' + (failed ? 'BLOCKED — DO NOT INSTALL OR RUN MIGRATIONS' :
    'PREFLIGHT PASSED — controlled staging implementation may begin'));
  console.log('\nRequired repair acceptance criteria:');
  [
    '1. Preserve markPaid / markFailed legal state transitions; add regression and concurrency tests.',
    '2. Make ZainCash finalization and the entire fulfillment chain async and awaited.',
    '3. Add durable, atomic, idempotent fulfillment tracking with retry/lease semantics after schema review.',
    '4. Allow already-paid transactions to resume incomplete fulfillment without another charge.',
    '5. Mark webhook events processed only after a safe terminal result or a durable retry record.',
    '6. Redirect to success only after local paid status and required fulfillment completion.',
    '7. Reconcile provider-success/local-failure without charging the customer again.',
    '8. Keep recurring/saved-token charging disabled; add a service-level hard stop while manual-only policy remains.',
    '9. Normalize and test U-08 route guards across methods, casing, and trailing slashes.',
    '10. Run isolated SQLite tests only; no live ZainCash calls, real tokens, or real charges.'
  ].forEach(x => console.log('  ' + x));
  console.log('\nThis gate is not a claim that Phase 8 is complete. Phase 8 closes only after all tests pass on staging and a separate read-only post-deploy audit confirms the expected source/schema.');
}

if (root === path.parse(root).root || /(^|\/)(backend|production)$/i.test(root)) {
  add('BLOCKER', 'UNSAFE_TARGET', `Refusing ambiguous/root/production-like target: ${root}`);
} else {
  inspectSource();
  inspectDatabase();
}
report();
process.exit(failed ? 2 : 0);
