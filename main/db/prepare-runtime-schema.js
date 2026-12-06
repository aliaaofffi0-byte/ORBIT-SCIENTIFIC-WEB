'use strict';

const fs = require('fs');
const path = require('path');

if (process.env.ORBIT_ALLOW_SCHEMA_PREPARE !== 'YES') {
  console.error(
    'REFUSED: set ORBIT_ALLOW_SCHEMA_PREPARE=YES explicitly'
  );
  process.exit(10);
}

const DB_PATH =
  process.env.DB_PATH ||
  path.join(__dirname, '..', '..', 'data', 'orbit.db');

if (!fs.existsSync(DB_PATH)) {
  console.error(
    'REFUSED: database file does not exist'
  );
  process.exit(11);
}

const db = require('./connection');

const {
  assertRuntimeSchema,
  requiredUserColumns
} = require('./runtime-schema-contract');

const userColumnDefinitions = {
  username: 'TEXT',
  avatar_url: 'TEXT',
  notify_jobs: 'INTEGER NOT NULL DEFAULT 1',
  notify_courses: 'INTEGER NOT NULL DEFAULT 1',
  pending_delete_reason: 'TEXT',
  pending_delete_reason_other: 'TEXT'
};

function tableExists(name) {
  return Boolean(
    db.prepare(`
      SELECT 1
      FROM sqlite_master
      WHERE type='table' AND name=?
      LIMIT 1
    `).get(name)
  );
}

function columnsOf(table) {
  const safe = String(table).replace(/"/g, '""');

  return new Set(
    db.prepare(
      `PRAGMA table_info("${safe}")`
    ).all().map(row => row.name)
  );
}

function prepare() {
  if (!tableExists('users')) {
    throw new Error(
      'core table users is missing; run approved core migrations first'
    );
  }

  if (!tableExists('anas_messages')) {
    throw new Error(
      'core table anas_messages is missing; run approved core migrations first'
    );
  }

  const tx = db.transaction(() => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS password_reset_otps (
        user_id INTEGER PRIMARY KEY,
        code_hash TEXT NOT NULL,
        channel TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        sent_at TEXT NOT NULL,
        FOREIGN KEY(user_id)
          REFERENCES users(id)
          ON DELETE CASCADE
      )
    `);

    db.exec(`
      CREATE TABLE IF NOT EXISTS i18n_runtime_cache (
        source_text TEXT NOT NULL,
        source_lang TEXT NOT NULL,
        target_lang TEXT NOT NULL,
        translated_text TEXT NOT NULL,
        created_at TEXT NOT NULL
          DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL
          DEFAULT (datetime('now')),
        PRIMARY KEY (
          source_text,
          source_lang,
          target_lang
        )
      )
    `);

    const userCols = columnsOf('users');

    for (const col of requiredUserColumns) {
      if (!userCols.has(col)) {
        db.exec(
          `ALTER TABLE users ADD COLUMN ${col} ` +
          userColumnDefinitions[col]
        );
      }
    }

    const anasCols = columnsOf('anas_messages');

    if (!anasCols.has('client_message_id')) {
      db.exec(`
        ALTER TABLE anas_messages
        ADD COLUMN client_message_id TEXT
      `);
    }

    db.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS
      idx_anas_messages_client_message_id
      ON anas_messages(client_message_id)
      WHERE client_message_id IS NOT NULL
    `);

    const publishPath =
      path.join(__dirname, 'orbit_publish_schema.sql');

    db.exec(
      fs.readFileSync(publishPath, 'utf8')
    );
  });

  tx();

  assertRuntimeSchema();

  console.log('RUNTIME_SCHEMA_PREPARE: PASS');
}

if (require.main === module) {
  prepare();
}

module.exports = { prepare };
