'use strict';

const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');

// review H9/H12: no hardcoded /root path; the app folder is found from this file.
const PROD_ROOT = process.env.ORBIT_APP_ROOT || path.resolve(__dirname, '..', '..');
const PROD_DB = path.join(PROD_ROOT, 'data', 'orbit.db');

function assertSafeRuntime() {
  const enabled = process.env.ORBIT_NOTIFICATIONS_ENABLED === '1';
  const realEmail = process.env.ORBIT_NOTIFICATIONS_REAL_EMAIL === '1';
  const fake = process.env.NOTIFICATIONS_FAKE_MAILER === '1';
  const requested = process.env.DB_PATH || '';

  if (!enabled) throw new Error('NOTIFICATIONS_DISABLED');
  if (!requested) throw new Error('DB_PATH_REQUIRED');
  if (realEmail && fake) throw new Error('CONFLICTING_MAILER_MODES');

  const dbPath = path.resolve(requested);

  if (fake && !realEmail) {
    const name = path.basename(dbPath);
    if (path.dirname(dbPath) !== '/tmp' ||
        !/^orbit-notifications-[A-Za-z0-9._-]+\.db$/.test(name)) {
      throw new Error('TEST_DATABASE_PATH_NOT_ALLOWED');
    }
  } else if (realEmail && !fake) {
    if (dbPath !== PROD_DB) throw new Error('PRODUCTION_DATABASE_PATH_REQUIRED');
  } else {
    throw new Error('MAILER_MODE_NOT_EXPLICIT');
  }

  const stat = fs.lstatSync(dbPath);
  if (!stat.isFile() || stat.isSymbolicLink()) {
    throw new Error('DATABASE_FILE_NOT_SAFE');
  }

  const realPath = fs.realpathSync(dbPath);
  if (realPath !== dbPath) throw new Error('DATABASE_PATH_NOT_CANONICAL');

  if (realEmail) {
    const envPath = path.join(PROD_ROOT, '.env');
    const envStat = fs.lstatSync(envPath);
    if (!envStat.isFile() || envStat.isSymbolicLink()) {
      throw new Error('ENV_FILE_NOT_SAFE');
    }
  }

  return { dbPath, realEmail };
}

async function main() {
  const { dbPath, realEmail } = assertSafeRuntime();

  const dotenv = require('dotenv');
  if (realEmail) {
    const envPath = path.join(PROD_ROOT, '.env');
    const envStat = fs.lstatSync(envPath);
    if (!envStat.isFile() || envStat.isSymbolicLink()) {
      throw new Error('ENV_FILE_NOT_SAFE');
    }
    dotenv.config({ path: envPath, override: false });
  }

  const db = new Database(dbPath);
  db.pragma('foreign_keys = ON');

  try {
    const requiredTables = [
      'users',
      'user_memberships',
      'notification_outbox',
      'operational_service_monitors'
    ];

    for (const table of requiredTables) {
      const exists = db.prepare(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?"
      ).get(table);
      if (!exists) throw new Error(`REQUIRED_TABLE_MISSING:${table}`);
    }

    const thresholdColumn = db.prepare(
      'PRAGMA table_info(operational_service_monitors)'
    ).all().some(c => c.name === 'threshold_alert_active');

    if (!thresholdColumn) {
      throw new Error('REQUIRED_COLUMN_MISSING:threshold_alert_active');
    }

    const { createMembershipExpiryNotifications } =
      require('../services/membershipExpiryNotifications');

    const { createAdminOperationalNotifications } =
      require('../services/adminOperationalNotifications');

    const sendMail = realEmail
      ? require(path.join(PROD_ROOT, 'src/utils/mailer')).sendMail
      : async ({ to, subject }) => {
          console.log('[FAKE_MAILER]', { to, subject });
        };

    const membership = createMembershipExpiryNotifications({ db, sendMail });
    const admin = createAdminOperationalNotifications({ db, sendMail });

    const queued = {
      membership: membership.enqueueUpcoming(),
      serviceExpiry: admin.enqueueServiceReminders(),
      usageThreshold: admin.enqueueUsageThresholds()
    };

    const delivered = {
      membership: await membership.processOutbox({ limit: 20 }),
      admin: await admin.processOutbox({ limit: 40 })
    };

    const hasFailures =
      delivered.membership.failed > 0 || delivered.admin.failed > 0;

    console.log(JSON.stringify({
      result: hasFailures ? 'FAIL' : 'PASS',
      mode: realEmail ? 'REAL_EMAIL' : 'FAKE_MAILER',
      queued,
      delivered
    }, null, 2));
    if (hasFailures) process.exitCode = 1;
  } finally {
    db.close();
  }
}

main().catch(error => {
  console.error('NOTIFICATION_WORKER=FAIL');
  console.error(error.message);
  process.exitCode = 1;
});
