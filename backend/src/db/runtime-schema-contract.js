'use strict';

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const DB_PATH =
  process.env.DB_PATH ||
  path.join(__dirname, '..', '..', 'data', 'orbit.db');

const PUBLISH_SCHEMA =
  path.join(__dirname, 'orbit_publish_schema.sql');

const requiredUserColumns = [
  'username',
  'avatar_url',
  'notify_jobs',
  'notify_courses',
  'pending_delete_reason',
  'pending_delete_reason_other'
];

const requiredInstructorColumns = ['id', 'name', 'name_en'];

const requiredInstructorUserLinkColumns = [
  'id',
  'user_id',
  'instructor_id',
  'status',
  'created_at',
  'updated_at'
];

function sqlObjectsFromPublishSchema() {
  const sql = fs.readFileSync(PUBLISH_SCHEMA, 'utf8');

  const tables = [
    ...sql.matchAll(
      /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+["`]?([A-Za-z0-9_]+)["`]?/gi
    )
  ].map(x => x[1]);

  const indexes = [
    ...sql.matchAll(
      /CREATE\s+(?:UNIQUE\s+)?INDEX\s+IF\s+NOT\s+EXISTS\s+["`]?([A-Za-z0-9_]+)["`]?/gi
    )
  ].map(x => x[1]);

  return {
    tables: [...new Set(tables)],
    indexes: [...new Set(indexes)]
  };
}

function hasObject(db, type, name) {
  return Boolean(
    db.prepare(`
      SELECT 1
      FROM sqlite_master
      WHERE type = ? AND name = ?
      LIMIT 1
    `).get(type, name)
  );
}

function columnsOf(db, table) {
  const safe = String(table).replace(/"/g, '""');

  return new Set(
    db.prepare(
      `PRAGMA table_info("${safe}")`
    ).all().map(row => row.name)
  );
}

function hasUniqueIndexOn(db, table, column) {
  const safeTable = String(table).replace(/"/g, '""');
  const indexes = db.prepare(
    `PRAGMA index_list("${safeTable}")`
  ).all();

  for (const index of indexes) {
    if (Number(index.unique) !== 1) continue;

    const safeIndex = String(index.name).replace(/"/g, '""');
    const columns = db.prepare(
      `PRAGMA index_info("${safeIndex}")`
    ).all();

    if (columns.length === 1 && columns[0].name === column) {
      return true;
    }
  }

  return false;
}

function collectRuntimeSchemaGaps() {
  if (!fs.existsSync(DB_PATH)) {
    return ['database_file'];
  }

  const db = new Database(
    DB_PATH,
    {
      readonly: true,
      fileMustExist: true
    }
  );

  try {
    const missing = [];

    for (const table of [
      'users',
      'instructors',
      'instructor_user_links',
      'password_reset_otps',
      'i18n_runtime_cache',
      'anas_messages',
      // C5: tables the code needs that used to exist only on production
      'user_login_emails',
      'totp_recovery_codes',
      'payment_methods',
      'payment_proof_hashes',
      'orbit_login_attempts',
      'orbit_deleted_records',
      'totp_backup_codes',
      'course_reviews',
      'instructor_profiles',
      'instructor_articles',
      'magazine_issues',
      'magazine_articles',
      'expert_conversations',
      'expert_conversation_messages',
      'expert_conversation_attachments',
      'research_experts',
      'research_expert_services',
      'research_marketplace_settings',
      'lms_upgrade_history'
    ]) {
      if (!hasObject(db, 'table', table)) {
        missing.push(`table:${table}`);
      }
    }

    if (hasObject(db, 'table', 'users')) {
      const cols = columnsOf(db, 'users');

      for (const col of requiredUserColumns) {
        if (!cols.has(col)) {
          missing.push(`column:users.${col}`);
        }
      }
    }

    if (hasObject(db, 'table', 'instructors')) {
      const cols = columnsOf(db, 'instructors');
      for (const col of requiredInstructorColumns) {
        if (!cols.has(col)) {
          missing.push(`column:instructors.${col}`);
        }
      }
    }

    if (hasObject(db, 'table', 'instructor_user_links')) {
      const cols = columnsOf(db, 'instructor_user_links');

      for (const col of requiredInstructorUserLinkColumns) {
        if (!cols.has(col)) {
          missing.push(`column:instructor_user_links.${col}`);
        }
      }

      for (const col of ['user_id', 'instructor_id']) {
        if (!hasUniqueIndexOn(db, 'instructor_user_links', col)) {
          missing.push(`unique_index:instructor_user_links.${col}`);
        }
      }
    }

    if (hasObject(db, 'table', 'anas_messages')) {
      const cols = columnsOf(db, 'anas_messages');

      if (!cols.has('client_message_id')) {
        missing.push(
          'column:anas_messages.client_message_id'
        );
      }

      if (
        !hasObject(
          db,
          'index',
          'idx_anas_messages_client_message_id'
        )
      ) {
        missing.push(
          'index:idx_anas_messages_client_message_id'
        );
      }
    }


    if (!hasObject(db, 'table', 'totp_used_steps')) {
      missing.push('table:totp_used_steps');
    } else {
      const indexes = db.prepare(
        'PRAGMA index_list("totp_used_steps")'
      ).all();
      const valid = indexes.some(index => {
        if (Number(index.unique) !== 1) return false;
        const cols = db.prepare(
          `PRAGMA index_info("${String(index.name).replace(/"/g, '""')}")`
        ).all().map(row => row.name);
        return cols.length === 3 &&
          cols[0] === 'user_id' &&
          cols[1] === 'secret_fingerprint' &&
          cols[2] === 'time_step';
      });
      if (!valid) missing.push('unique_index:totp_used_steps.user_secret_step');
    }

    const publish = sqlObjectsFromPublishSchema();

    for (const table of publish.tables) {
      if (!hasObject(db, 'table', table)) {
        missing.push(`table:${table}`);
      }
    }

    for (const index of publish.indexes) {
      if (!hasObject(db, 'index', index)) {
        missing.push(`index:${index}`);
      }
    }

    return missing;
  } finally {
    db.close();
  }
}

function assertRuntimeSchema() {
  const missing = collectRuntimeSchemaGaps();

  if (missing.length) {
    const err = new Error(
      '[runtime-schema] database schema is not ready: ' +
      missing.join(', ')
    );

    err.code = 'runtime_schema_not_ready';
    err.missing = missing;

    throw err;
  }

  return true;
}

if (require.main === module) {
  try {
    assertRuntimeSchema();
    console.log('RUNTIME_SCHEMA_CONTRACT: PASS');
  } catch (err) {
    console.error(
      err && err.message
        ? err.message
        : 'runtime schema check failed'
    );

    process.exitCode = 1;
  }
}

module.exports = {
  DB_PATH,
  requiredUserColumns,
  collectRuntimeSchemaGaps,
  assertRuntimeSchema
};
