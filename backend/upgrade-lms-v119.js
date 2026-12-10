const db = require('./src/db/connection');
function hasColumn(table,column){return db.prepare(`PRAGMA table_info(${table})`).all().some(x=>x.name===column)}
const tx=db.transaction(()=>{
  db.exec(`CREATE TABLE IF NOT EXISTS course_modules(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    title_ar TEXT NOT NULL,title_en TEXT NOT NULL,
    description_ar TEXT,description_en TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,published INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  ); CREATE INDEX IF NOT EXISTS idx_course_modules_course ON course_modules(course_id,sort_order);`);
  if(!hasColumn('lectures','module_id')) db.exec('ALTER TABLE lectures ADD COLUMN module_id INTEGER REFERENCES course_modules(id) ON DELETE SET NULL');
  const courses=db.prepare('SELECT id FROM courses').all();
  for(const c of courses){
    let m=db.prepare('SELECT id FROM course_modules WHERE course_id=? ORDER BY sort_order,id LIMIT 1').get(c.id);
    if(!m){const i=db.prepare(`INSERT INTO course_modules(course_id,title_ar,title_en,sort_order) VALUES(?,?,?,10)`).run(c.id,'محتوى الكورس','Course Content');m={id:i.lastInsertRowid};}
    db.prepare('UPDATE lectures SET module_id=? WHERE course_id=? AND module_id IS NULL').run(m.id,c.id);
  }
});
tx(); console.log('Orbit LMS v1.19 schema ready'); db.close();
