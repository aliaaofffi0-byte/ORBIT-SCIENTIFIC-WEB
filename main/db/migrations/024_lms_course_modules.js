'use strict';

module.exports.up = function up(db) {
  const hasColumn = (table, column) =>
    db.prepare(`PRAGMA table_info(${table})`).all().some(row => row.name === column);

  const hasTable = name => !!db.prepare(
    "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?"
  ).get(name);

  if (!hasTable('courses') || !hasTable('lectures')) {
    throw new Error('024 requires courses and lectures');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS course_modules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      title_ar TEXT,
      title_en TEXT,
      description_ar TEXT,
      description_en TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      published INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_course_modules_course
      ON course_modules(course_id, sort_order);
  `);

  if (!hasColumn('lectures', 'module_id')) {
    db.exec('ALTER TABLE lectures ADD COLUMN module_id INTEGER REFERENCES course_modules(id) ON DELETE SET NULL');
  }

  const courses = db.prepare('SELECT id FROM courses ORDER BY id').all();
  const lectures = db.prepare(`
    SELECT id, course_id, module_title_ar, module_title_en, sort_order
    FROM lectures
    WHERE module_id IS NULL
    ORDER BY course_id, sort_order, id
  `);

  const rows = lectures.all();
  const findModule = db.prepare(`
    SELECT id FROM course_modules
    WHERE course_id = ? AND title_ar IS ? AND title_en IS ?
    ORDER BY id LIMIT 1
  `);
  const insertModule = db.prepare(`
    INSERT INTO course_modules(course_id,title_ar,title_en,sort_order)
    VALUES(?,?,?,?)
  `);
  const assign = db.prepare(
    'UPDATE lectures SET module_id=? WHERE id=? AND module_id IS NULL'
  );

  for (const course of courses) {
    const pending = rows.filter(row => Number(row.course_id) === Number(course.id));
    const groups = new Map();

    for (const row of pending) {
      const ar = row.module_title_ar || null;
      const en = row.module_title_en || null;
      const key = JSON.stringify([ar, en]);
      if (!groups.has(key)) groups.set(key, { ar, en, rows: [] });
      groups.get(key).rows.push(row);
    }

    for (const group of groups.values()) {
      let module = findModule.get(course.id, group.ar, group.en);

      if (!module) {
        const ar = group.ar || (!group.en ? 'محتوى الكورس' : null);
        const en = group.en || (!group.ar ? 'Course Content' : null);
        const minOrder = Math.min(...group.rows.map(r => Number(r.sort_order || 0)));
        const result = insertModule.run(course.id, ar, en, minOrder);
        module = { id: result.lastInsertRowid };
      }

      for (const row of group.rows) assign.run(module.id, row.id);
    }
  }
};
