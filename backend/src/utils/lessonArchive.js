'use strict';
// ORBIT_LESSON_ARCHIVE_V1 (review H7)
// Deleting a lesson: first save the lesson and every row that points to it through a
// declared foreign key (and their own children, two levels) into orbit_deleted_records,
// then delete the lesson and let SQLite apply each foreign key's own rule
// (CASCADE deletes, SET NULL keeps the row). Nothing is deleted just because a column
// happens to be called lecture_id.
const db = require('../db/connection');

function q(name) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new Error('unsafe_sql_identifier');
  return `"${name}"`;
}
function referencing(table) {
  const out = [];
  for (const { name } of db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all()) {
    for (const fk of db.prepare(`PRAGMA foreign_key_list(${q(name)})`).all()) {
      if (fk.table === table) out.push({ table: name, column: fk.from, to: fk.to || 'id', onDelete: fk.on_delete });
    }
  }
  return out;
}
function snapshot(table, column, values, depth) {
  const rows = {};
  if (!values.length || depth > 2) return rows;
  for (const ref of referencing(table)) {
    const ph = values.map(() => '?').join(',');
    const found = db.prepare(`SELECT * FROM ${q(ref.table)} WHERE ${q(ref.column)} IN (${ph})`).all(...values);
    if (!found.length) continue;
    const key = `${ref.table}.${ref.column} (${ref.onDelete})`;
    rows[key] = found;
    if (ref.onDelete === 'CASCADE' && found[0] && 'id' in found[0]) Object.assign(rows, snapshot(ref.table, 'id', found.map((r) => r.id), depth + 1));
  }
  return rows;
}

// Returns { ok, related } or throws { code: 'not_found' | 'blocked', tables }.
function archiveAndDeleteLesson(id, actorId) {
  return db.transaction(() => {
    const lesson = db.prepare('SELECT * FROM lectures WHERE id = ?').get(id);
    if (!lesson) { const e = new Error('not_found'); e.code = 'not_found'; throw e; }
    const related = snapshot('lectures', 'id', [id], 0);
    db.prepare('INSERT INTO orbit_deleted_records (entity, entity_id, data, deleted_by) VALUES (?, ?, ?, ?)')
      .run('lecture', id, JSON.stringify({ lecture: lesson, related }), actorId || null);
    try {
      db.prepare('DELETE FROM lectures WHERE id = ?').run(id);
    } catch (err) {
      if (/FOREIGN KEY/i.test(err.message)) {
        const e = new Error('blocked'); e.code = 'blocked';
        e.tables = referencing('lectures').filter((r) => !['CASCADE', 'SET NULL', 'SET DEFAULT'].includes(r.onDelete)).map((r) => r.table);
        throw e;
      }
      throw err;
    }
    const count = Object.values(related).reduce((n, rows) => n + rows.length, 0);
    return { ok: true, lesson, related: count };
  })();
}

module.exports = { archiveAndDeleteLesson };
