'use strict';

const RUNTIME_TABLE_DDL = ["CREATE TABLE IF NOT EXISTS password_reset_otps (\n        user_id INTEGER PRIMARY KEY,\n        code_hash TEXT NOT NULL,\n        channel TEXT NOT NULL,\n        expires_at TEXT NOT NULL,\n        attempts INTEGER NOT NULL DEFAULT 0,\n        sent_at TEXT NOT NULL,\n        FOREIGN KEY(user_id)\n          REFERENCES users(id)\n          ON DELETE CASCADE\n      )", "CREATE TABLE IF NOT EXISTS i18n_runtime_cache (\n        source_text TEXT NOT NULL,\n        source_lang TEXT NOT NULL,\n        target_lang TEXT NOT NULL,\n        translated_text TEXT NOT NULL,\n        created_at TEXT NOT NULL\n          DEFAULT (datetime('now')),\n        updated_at TEXT NOT NULL\n          DEFAULT (datetime('now')),\n        PRIMARY KEY (\n          source_text,\n          source_lang,\n          target_lang\n        )\n      )"];

function tableExists(db, table) {
  return Boolean(db.prepare(
    "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?"
  ).get(table));
}

function columnsOf(db, table) {
  return new Set(db.prepare(`PRAGMA table_info("${table}")`)
    .all().map(row => row.name));
}

function hasUniqueSingleColumn(db, table, column) {
  const indexes = db.prepare(`PRAGMA index_list("${table}")`).all();
  for (const index of indexes) {
    if (Number(index.unique) !== 1) continue;
    const cols = db.prepare(`PRAGMA index_info("${index.name}")`).all();
    if (cols.length === 1 && cols[0].name === column) return true;
  }
  return false;
}

function ensureUnique(db, table, column, indexName) {
  if (hasUniqueSingleColumn(db, table, column)) return;

  const duplicate = db.prepare(
    `SELECT "${column}" AS value, COUNT(*) AS n
       FROM "${table}"
      GROUP BY "${column}"
     HAVING COUNT(*) > 1
      LIMIT 1`
  ).get();

  if (duplicate) {
    throw new Error(
      `UNIQUE_INDEX_BLOCKED: ${table}.${column} duplicate=${duplicate.value} count=${duplicate.n}; no rows deleted`
    );
  }

  db.exec(
    `CREATE UNIQUE INDEX IF NOT EXISTS "${indexName}" ON "${table}"("${column}")`
  );

  if (!hasUniqueSingleColumn(db, table, column)) {
    throw new Error(`UNIQUE_INDEX_CREATION_FAILED: ${table}.${column}`);
  }
}

function addColumn(db, table, column, definition) {
  const cols = columnsOf(db, table);
  if (!cols.has(column)) {
    db.exec(`ALTER TABLE "${table}" ADD COLUMN "${column}" ${definition}`);
  }
}

function up(db) {
  for (const table of [
    'users',
    'instructors',
    'instructor_user_links',
    'anas_messages'
  ]) {
    if (!tableExists(db, table)) {
      throw new Error(
        `RUNTIME_BASELINE_MISSING: ${table}; core migrations must run first`
      );
    }
  }

  const userColumns = {
    username: 'TEXT',
    avatar_url: 'TEXT',
    notify_jobs: 'INTEGER NOT NULL DEFAULT 1',
    notify_courses: 'INTEGER NOT NULL DEFAULT 1',
    pending_delete_reason: 'TEXT',
    pending_delete_reason_other: 'TEXT'
  };

  for (const [column, definition] of Object.entries(userColumns)) {
    addColumn(db, 'users', column, definition);
  }

  for (const ddl of RUNTIME_TABLE_DDL) db.exec(ddl);

  addColumn(db, 'anas_messages', 'client_message_id', 'TEXT');

  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS
    idx_anas_messages_client_message_id
    ON anas_messages(client_message_id)
    WHERE client_message_id IS NOT NULL
  `);

  const instructorCols = columnsOf(db, 'instructors');
  for (const col of ['id', 'name', 'name_en']) {
    if (!instructorCols.has(col)) {
      throw new Error(`RUNTIME_COLUMN_MISSING: instructors.${col}`);
    }
  }

  const linkCols = columnsOf(db, 'instructor_user_links');
  for (const col of [
    'id', 'user_id', 'instructor_id', 'status', 'created_at', 'updated_at'
  ]) {
    if (!linkCols.has(col)) {
      throw new Error(`RUNTIME_COLUMN_MISSING: instructor_user_links.${col}`);
    }
  }

  ensureUnique(
    db, 'instructor_user_links', 'user_id',
    'idx_blocker5_runtime_links_user_id'
  );
  ensureUnique(
    db, 'instructor_user_links', 'instructor_id',
    'idx_blocker5_runtime_links_instructor_id'
  );
}

module.exports = { up };
