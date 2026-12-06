-- A fixed taxonomy of career fields. A course can map to more than one field
-- (e.g. the AI & Digital Marketing course spans 3), so this is a join table
-- rather than a single column on courses.
CREATE TABLE IF NOT EXISTS course_career_categories (
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (category IN (
    'histopathology','bioinformatics','ai','medical_research',
    'medical_labs','medical_sciences','digital_marketing','startup_development'
  )),
  PRIMARY KEY (course_id, category)
);

CREATE TABLE IF NOT EXISTS jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title_ar TEXT NOT NULL,
  title_en TEXT NOT NULL,
  company_name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN (
    'histopathology','bioinformatics','ai','medical_research',
    'medical_labs','medical_sciences','digital_marketing','startup_development'
  )),
  related_course_id INTEGER REFERENCES courses(id),
  location TEXT,
  employment_type TEXT NOT NULL DEFAULT 'full_time' CHECK (employment_type IN ('full_time','part_time','internship','remote')),
  description_ar TEXT,
  description_en TEXT,
  apply_url TEXT,
  status TEXT NOT NULL DEFAULT 'hidden' CHECK (status IN ('published','hidden')),
  featured INTEGER NOT NULL DEFAULT 0,
  published_at TEXT NOT NULL DEFAULT (datetime('now')),
  application_deadline TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_jobs_category ON jobs(category);
CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status);

CREATE TABLE IF NOT EXISTS job_applications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','reviewed','shortlisted','rejected')),
  applied_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(job_id, user_id)
);
