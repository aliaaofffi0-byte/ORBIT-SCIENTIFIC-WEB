#!/usr/bin/env node
'use strict';

/*
 ORBIT Phase 8 — REAL SERVICE INTEGRATION TESTS v1
 - Executes the actual paymentV2.js and recurringBillingV2.js modules.
 - Uses a disposable SQLite database via DB_PATH.
 - Stubs only external/provider and membership-fulfilment boundaries.
 - Never loads .env, never calls a real provider, never starts Express/PM2,
   never runs migrations, and never opens the production database.
 - This is service-level integration, NOT a ZainCash HTTP/webhook route test.
*/

const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');

const ROOT = process.env.ORBIT_BACKEND_ROOT || process.cwd();
const dbFile = path.join(os.tmpdir(), `orbit-phase8-real-${process.pid}-${Date.now()}.sqlite`);

if (!fs.existsSync(path.join(ROOT, 'src', 'services', 'paymentV2.js')) ||
    !fs.existsSync(path.join(ROOT, 'src', 'services', 'recurringBillingV2.js')) ||
    !fs.existsSync(path.join(ROOT, 'src', 'db', 'connection.js'))) {
  console.error('FATAL: Run from /root/backend, or set ORBIT_BACKEND_ROOT=/root/backend');
  process.exit(2);
}

if (process.env.DB_PATH && path.resolve(process.env.DB_PATH) === path.resolve('/root/backend/data/orbit.db')) {
  console.error('FATAL: Refusing to run with production DB_PATH');
  process.exit(2);
}
process.env.DB_PATH = dbFile;
process.env.NODE_ENV = 'test';

let db;
let passed = 0;
let failed = 0;
const results = [];

function test(name, fn) {
  try {
    fn();
    passed++;
    results.push({ name, status: 'PASS' });
    console.log(`PASS ${name}`);
  } catch (e) {
    failed++;
    results.push({ name, status: 'FAIL', error: e && e.stack ? e.stack : String(e) });
    console.error(`FAIL ${name}\n${e && e.stack ? e.stack : e}`);
  }
}

async function testAsync(name, fn) {
  try {
    await fn();
    passed++;
    results.push({ name, status: 'PASS' });
    console.log(`PASS ${name}`);
  } catch (e) {
    failed++;
    results.push({ name, status: 'FAIL', error: e && e.stack ? e.stack : String(e) });
    console.error(`FAIL ${name}\n${e && e.stack ? e.stack : e}`);
  }
}

function createSchema() {
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE payment_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      purpose_type TEXT NOT NULL,
      purpose_id INTEGER,
      provider TEXT NOT NULL,
      payment_method TEXT NOT NULL,
      external_reference TEXT NOT NULL UNIQUE,
      gateway_transaction_id TEXT,
      amount_cents INTEGER NOT NULL,
      currency TEXT NOT NULL,
      status TEXT NOT NULL,
      metadata_json TEXT,
      paid_at TEXT,
      failed_at TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE payment_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      provider TEXT NOT NULL,
      token_reference TEXT NOT NULL,
      brand TEXT,
      last4 TEXT,
      expiry_month INTEGER,
      expiry_year INTEGER,
      active INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT DEFAULT (datetime('now')),
      UNIQUE(provider, token_reference)
    );

    CREATE TABLE recurring_memberships (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      membership_plan_id INTEGER NOT NULL,
      payment_token_id INTEGER,
      provider TEXT NOT NULL,
      status TEXT NOT NULL,
      auto_renew INTEGER NOT NULL DEFAULT 1,
      billing_cycle TEXT NOT NULL DEFAULT 'monthly',
      cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
      current_period_start TEXT,
      current_period_end TEXT,
      next_charge_at TEXT,
      last_payment_transaction_id INTEGER,
      updated_at TEXT DEFAULT (datetime('now'))
    );
  `);
}

function resetTables() {
  db.exec(`
    DELETE FROM payment_transactions;
    DELETE FROM payment_tokens;
    DELETE FROM recurring_memberships;
    DELETE FROM sqlite_sequence WHERE name IN
      ('payment_transactions','payment_tokens','recurring_memberships');
  `);
}

function insertTx(status = 'pending', overrides = {}) {
  const x = Object.assign({
    user_id: 7, purpose_type: 'course', purpose_id: 12,
    provider: 'test-provider', payment_method: 'test',
    external_reference: `test-${Date.now()}-${Math.random()}`,
    amount_cents: 2500, currency: 'IQD', status
  }, overrides);
  const info = db.prepare(`
    INSERT INTO payment_transactions
      (user_id,purpose_type,purpose_id,provider,payment_method,external_reference,
       amount_cents,currency,status)
    VALUES (@user_id,@purpose_type,@purpose_id,@provider,@payment_method,
            @external_reference,@amount_cents,@currency,@status)
  `).run(x);
  return db.prepare('SELECT * FROM payment_transactions WHERE id=?').get(info.lastInsertRowid);
}

function loadActualPaymentService() {
  return require(path.join(ROOT, 'src/services/paymentV2.js'));
}

async function main() {
  try {
    // The app's actual connection module resolves DB_PATH before opening SQLite.
    db = require(path.join(ROOT, 'src/db/connection.js'));
    createSchema();

    const payment = loadActualPaymentService();

    test('paymentV2.createTransaction inserts into isolated SQLite DB', () => {
      resetTables();
      const tx = payment.createTransaction({
        userId: 7, purposeType: 'course', purposeId: 12,
        provider: 'test-provider', paymentMethod: 'test',
        amountCents: 2500, currency: 'IQD',
        metadata: { testRun: true }
      });
      assert(tx && tx.id > 0);
      assert.strictEqual(tx.status, 'pending');
      assert.strictEqual(tx.amount_cents, 2500);
      assert.strictEqual(tx.currency, 'IQD');
      assert.strictEqual(JSON.parse(tx.metadata_json).testRun, true);
    });

    test('paymentV2.markPaid transitions pending to paid in DB', () => {
      resetTables();
      const tx = insertTx('pending');
      const paid = payment.markPaid({ transactionId: tx.id, gatewayTransactionId: 'gw-100' });
      assert.strictEqual(paid.status, 'paid');
      assert.strictEqual(paid.gateway_transaction_id, 'gw-100');
      assert(db.prepare('SELECT paid_at FROM payment_transactions WHERE id=?').get(tx.id).paid_at);
    });

    test('paymentV2.markPaid is idempotent for same paid transaction', () => {
      resetTables();
      const tx = insertTx('pending');
      payment.markPaid({ transactionId: tx.id, gatewayTransactionId: 'gw-101' });
      const again = payment.markPaid({ transactionId: tx.id, gatewayTransactionId: 'gw-101' });
      assert.strictEqual(again.status, 'paid');
      assert.strictEqual(db.prepare('SELECT COUNT(*) n FROM payment_transactions').get().n, 1);
    });

    test('paymentV2.markPaid rejects conflicting gateway ID on paid transaction', () => {
      resetTables();
      const tx = insertTx('pending');
      payment.markPaid({ transactionId: tx.id, gatewayTransactionId: 'gw-original' });
      assert.throws(
        () => payment.markPaid({ transactionId: tx.id, gatewayTransactionId: 'gw-other' }),
        e => e && e.code === 'PAID_TRANSACTION_GATEWAY_ID_CONFLICT'
      );
    });

    test('paymentV2.markPaid rejects failed transaction', () => {
      resetTables();
      const tx = insertTx('failed');
      assert.throws(
        () => payment.markPaid({ transactionId: tx.id }),
        e => e && e.code === 'INVALID_PAYMENT_STATE_TRANSITION'
      );
      assert.strictEqual(db.prepare('SELECT status FROM payment_transactions WHERE id=?').get(tx.id).status, 'failed');
    });

    test('paymentV2.markFailed does not downgrade paid transaction', () => {
      resetTables();
      const tx = insertTx('pending');
      payment.markPaid({ transactionId: tx.id });
      payment.markFailed(tx.id);
      assert.strictEqual(db.prepare('SELECT status FROM payment_transactions WHERE id=?').get(tx.id).status, 'paid');
    });

    // Inject deterministic fake provider + membership service BEFORE requiring
    // the actual recurring service. The recurring service and payment service
    // themselves remain the real application modules.
    const cardPath = require.resolve(path.join(ROOT, 'src/services/cardGatewayV2.js'));
    const membershipPath = require.resolve(path.join(ROOT, 'src/services/membershipBillingV2.js'));
    let providerMode = 'success';
    const cardModule = { id: cardPath, filename: cardPath, loaded: true, exports: {
      chargeSavedToken: async () => {
        if (providerMode === 'declined') {
          throw Object.assign(new Error('FAKE_PROVIDER_DECLINED'), { code: 'FAKE_PROVIDER_DECLINED' });
        }
        return { transactionId: 'fake-charge-1' };
      }
    }};
    let fulfilmentMode = 'success';
    const membershipModule = { id: membershipPath, filename: membershipPath, loaded: true, exports: {
      getTierPrice: () => ({ amountCents: 5000, currency: 'IQD', billingCycle: 'monthly' }),
      extendUserMembership: () => {
        if (fulfilmentMode === 'throw') throw Object.assign(new Error('TEST_FULFILMENT_FAILURE'), { code: 'TEST_FULFILMENT_FAILURE' });
        return { expires_at: '2030-01-01 00:00:00' };
      }
    }};
    require.cache[cardPath] = cardModule;
    require.cache[membershipPath] = membershipModule;

    const recurringPath = require.resolve(path.join(ROOT, 'src/services/recurringBillingV2.js'));
    delete require.cache[recurringPath];
    const recurring = require(recurringPath);

    function seedRecurring() {
      resetTables();
      const tokenInfo = db.prepare(`
        INSERT INTO payment_tokens (user_id,provider,token_reference,active)
        VALUES (7,'test-provider','fake-token',1)
      `).run();
      const membershipInfo = db.prepare(`
        INSERT INTO recurring_memberships
          (user_id,membership_plan_id,payment_token_id,provider,status,auto_renew,
           billing_cycle,cancel_at_period_end,current_period_start,current_period_end,next_charge_at)
        VALUES (7,3,?,'test-provider','active',1,'monthly',0,
                '2026-01-01','2026-02-01','2026-01-01')
      `).run(tokenInfo.lastInsertRowid);
      return db.prepare('SELECT * FROM recurring_memberships WHERE id=?').get(membershipInfo.lastInsertRowid);
    }

    await testAsync('recurringBillingV2.processMembershipRenewal calls actual payment service and extends membership', async () => {
      fulfilmentMode = 'success';
      const membership = seedRecurring();
      const result = await recurring.processMembershipRenewal(membership);
      assert.strictEqual(result.ok, true);
      const tx = db.prepare('SELECT * FROM payment_transactions WHERE id=?').get(result.transactionId);
      assert.strictEqual(tx.status, 'paid');
      assert.strictEqual(tx.gateway_transaction_id, 'fake-charge-1');
      const freshMembership = db.prepare('SELECT * FROM recurring_memberships WHERE id=?').get(membership.id);
      assert.strictEqual(freshMembership.status, 'active');
      assert.strictEqual(freshMembership.last_payment_transaction_id, tx.id);
    });

    await testAsync('recurringBillingV2 preserves paid transaction if local fulfilment throws', async () => {
      fulfilmentMode = 'throw';
      const membership = seedRecurring();
      const result = await recurring.processMembershipRenewal(membership);
      assert.strictEqual(result.ok, false);
      const tx = db.prepare('SELECT * FROM payment_transactions WHERE id=?').get(result.transactionId);
      assert.strictEqual(tx.status, 'paid', 'a successful provider charge must not be rewritten to failed');
      const freshMembership = db.prepare('SELECT * FROM recurring_memberships WHERE id=?').get(membership.id);
      assert.strictEqual(freshMembership.status, 'past_due');
      assert.strictEqual(freshMembership.last_payment_transaction_id, tx.id);
    });

    await testAsync('recurringBillingV2 marks transaction failed when fake provider charge fails', async () => {
      providerMode = 'declined';
      fulfilmentMode = 'success';
      const membership = seedRecurring();
      const result = await recurring.processMembershipRenewal(membership);
      assert.strictEqual(result.ok, false);
      const tx = db.prepare('SELECT * FROM payment_transactions WHERE id=?').get(result.transactionId);
      assert.strictEqual(tx.status, 'failed');
      providerMode = 'success';
    });

    await testAsync('recurringBillingV2 handles missing saved token without creating a payment', async () => {
      resetTables();
      const membershipInfo = db.prepare(`
        INSERT INTO recurring_memberships
          (user_id,membership_plan_id,payment_token_id,provider,status,auto_renew,billing_cycle)
        VALUES (7,3,999,'test-provider','active',1,'monthly')
      `).run();
      const membership = db.prepare('SELECT * FROM recurring_memberships WHERE id=?').get(membershipInfo.lastInsertRowid);
      const result = await recurring.processMembershipRenewal(membership);
      assert.strictEqual(result.ok, false);
      assert.strictEqual(result.reason, 'payment_token_missing');
      assert.strictEqual(db.prepare('SELECT COUNT(*) n FROM payment_transactions').get().n, 0);
      assert.strictEqual(db.prepare('SELECT status FROM recurring_memberships WHERE id=?').get(membership.id).status, 'past_due');
    });

  } catch (fatal) {
    console.error('FATAL_TEST_HARNESS_ERROR');
    console.error(fatal && fatal.stack ? fatal.stack : fatal);
    process.exitCode = 2;
  } finally {
    try { if (db && db.open) db.close(); } catch (_) {}
    try { if (fs.existsSync(dbFile)) fs.unlinkSync(dbFile); } catch (_) {}
    try { if (fs.existsSync(dbFile + '-wal')) fs.unlinkSync(dbFile + '-wal'); } catch (_) {}
    try { if (fs.existsSync(dbFile + '-shm')) fs.unlinkSync(dbFile + '-shm'); } catch (_) {}
  }

  console.log('\n===== ORBIT PHASE 8 REAL SERVICE TEST SUMMARY =====');
  console.log(`PASSED=${passed}`);
  console.log(`FAILED=${failed}`);
  console.log('DB_USED=DISPOSABLE_TEMP_SQLITE');
  console.log('REAL_MODULES=paymentV2.js,recurringBillingV2.js');
  console.log('EXTERNAL_PROVIDER=FAKE_STUB');
  console.log('PRODUCTION_DB=NOT_OPENED');
  console.log('MIGRATIONS=NOT_RUN');
  console.log('PM2=NOT_TOUCHED');
  console.log('WEBHOOK_HTTP_ROUTE=NOT_TESTED_IN_THIS_VERSION');
  console.log(`RESULT=${failed === 0 && passed > 0 ? 'SERVICE_TESTS_COMPLETED' : 'TEST_FAILURES_OR_SETUP_ERROR'}`);
  if (failed > 0) process.exitCode = 1;
}

main();
