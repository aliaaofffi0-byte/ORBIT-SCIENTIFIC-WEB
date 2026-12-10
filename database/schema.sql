-- Orbit database schema (structure only, no data)
-- SQLite, generated 2026-12-10 10:53 from the live database: 134 tables

CREATE TABLE anas_conversations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tracking_code TEXT NOT NULL UNIQUE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  guest_name TEXT,
  guest_phone TEXT,
  guest_email TEXT,
  page_url TEXT,
  locale TEXT NOT NULL DEFAULT 'ar',
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','escalated','in_progress','answered','closed')),
  assigned_to INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
, customer_token TEXT, telegram_notified_at TEXT, guest_token_hash TEXT, last_customer_message_at TEXT, last_staff_message_at TEXT, closed_at TEXT, title TEXT, archived INTEGER NOT NULL DEFAULT 0, model_name TEXT, last_response_id TEXT);

CREATE TABLE anas_feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  message_id INTEGER NOT NULL REFERENCES anas_messages(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  rating INTEGER NOT NULL CHECK(rating IN (-1,1)),
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(message_id, user_id)
);

CREATE TABLE anas_knowledge (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  keywords TEXT NOT NULL,
  answer_ar TEXT NOT NULL,
  answer_en TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE anas_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id INTEGER NOT NULL REFERENCES anas_conversations(id) ON DELETE CASCADE,
  sender TEXT NOT NULL CHECK(sender IN ('customer','anas','staff')),
  message TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
, client_message_id TEXT);

CREATE TABLE anas_usage (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  conversation_id INTEGER REFERENCES anas_conversations(id) ON DELETE SET NULL,
  model TEXT,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  used_web INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE anas_user_memory (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  memory_key TEXT NOT NULL,
  memory_value TEXT NOT NULL,
  confidence REAL NOT NULL DEFAULT 1,
  source_conversation_id INTEGER REFERENCES anas_conversations(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, memory_key)
);

CREATE TABLE anas_v3_conversations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  public_id TEXT NOT NULL UNIQUE,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  guest_token_hash TEXT,
  title TEXT NOT NULL DEFAULT 'محادثة جديدة',
  locale TEXT NOT NULL DEFAULT 'ar' CHECK(locale IN ('ar','en')),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','archived')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE anas_v3_feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  message_id INTEGER NOT NULL REFERENCES anas_v3_messages(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  rating INTEGER NOT NULL CHECK(rating IN (-1,1)),
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(message_id, user_id)
);

CREATE TABLE anas_v3_memory (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  memory_key TEXT NOT NULL,
  memory_value TEXT NOT NULL,
  confidence REAL NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, memory_key)
);

CREATE TABLE anas_v3_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id INTEGER NOT NULL REFERENCES anas_v3_conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK(role IN ('user','assistant','system')),
  content TEXT NOT NULL,
  sources_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE anas_v3_usage (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  conversation_id INTEGER REFERENCES anas_v3_conversations(id) ON DELETE SET NULL,
  model TEXT,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  used_web INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE apple_iap_transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,

  transaction_id TEXT NOT NULL UNIQUE,
  original_transaction_id TEXT,

  user_id INTEGER NOT NULL
    REFERENCES users(id) ON DELETE CASCADE,

  course_id INTEGER NOT NULL
    REFERENCES courses(id) ON DELETE CASCADE,

  product_id TEXT NOT NULL,

  environment TEXT,

  purchased_at TEXT,
  verified_at TEXT NOT NULL DEFAULT (datetime('now')),

  raw_jws TEXT NOT NULL,

  status TEXT NOT NULL DEFAULT 'verified'
    CHECK (status IN ('verified','revoked','refunded'))
);

CREATE TABLE apple_membership_transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,

    transaction_id TEXT NOT NULL UNIQUE,
    original_transaction_id TEXT,

    user_id INTEGER NOT NULL,
    tier_id INTEGER NOT NULL,

    tier_code TEXT NOT NULL,
    billing_cycle TEXT NOT NULL,

    product_id TEXT NOT NULL,
    environment TEXT,

    purchased_at TEXT,
    expires_at TEXT,

    raw_jws TEXT NOT NULL,

    status TEXT NOT NULL DEFAULT 'verified',

    verified_at TEXT NOT NULL DEFAULT (datetime('now')),

    FOREIGN KEY (user_id)
        REFERENCES users(id),

    FOREIGN KEY (tier_id)
        REFERENCES membership_tiers(id)
);

CREATE TABLE articles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  category TEXT,
  summary TEXT,
  source TEXT,
  publish_year INTEGER,
  external_link TEXT,
  created_by INTEGER REFERENCES users(id),
  published_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id INTEGER REFERENCES users(id),
  action TEXT NOT NULL,
  target_type TEXT,
  target_id INTEGER,
  meta_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE certificate_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  certificate_id INTEGER NOT NULL UNIQUE REFERENCES certificates(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  name_ar TEXT,
  name_en TEXT,
  status TEXT NOT NULL DEFAULT 'approved' CHECK(status IN ('pending','approved','rejected','issued')),
  requested_at TEXT NOT NULL DEFAULT (datetime('now')),
  reviewed_at TEXT,
  reviewed_by INTEGER REFERENCES users(id),
  notes TEXT
);

CREATE TABLE certificates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  exam_attempt_id INTEGER REFERENCES exam_attempts(id),
  certificate_code TEXT NOT NULL UNIQUE,
  issued_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, course_id)
);

CREATE TABLE competition_answers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  attempt_id INTEGER NOT NULL REFERENCES competition_attempts(id) ON DELETE CASCADE,
  question_id INTEGER NOT NULL REFERENCES competition_questions(id),
  selected_index INTEGER NOT NULL,
  is_correct INTEGER NOT NULL,
  answered_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE competition_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  competition_id INTEGER NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress','completed','disqualified')),
  score INTEGER NOT NULL DEFAULT 0,
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  finished_at TEXT,
  disqualify_reason TEXT,
  UNIQUE(competition_id, user_id)
);

CREATE TABLE competition_questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  competition_id INTEGER NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  question_text_ar TEXT NOT NULL,
  question_text_en TEXT NOT NULL,
  choices_json TEXT NOT NULL,
  correct_index INTEGER NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE competitions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  trigger_subscription_count INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  time_limit_seconds INTEGER NOT NULL DEFAULT 600,
  winner_user_id INTEGER REFERENCES users(id),
  prize_course_id INTEGER REFERENCES courses(id),
  opened_at TEXT NOT NULL DEFAULT (datetime('now')),
  closed_at TEXT
);

CREATE TABLE consultations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  topic TEXT NOT NULL,
  message TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','scheduled','completed','cancelled')),
  scheduled_at TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE course_announcements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  title_ar TEXT NOT NULL,
  title_en TEXT NOT NULL,
  body_ar TEXT NOT NULL,
  body_en TEXT NOT NULL,
  published INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE course_career_categories (
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (category IN (
    'histopathology','bioinformatics','ai','medical_research',
    'medical_labs','medical_sciences','digital_marketing','startup_development'
  )),
  PRIMARY KEY (course_id, category)
);

CREATE TABLE course_modules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL,
      title_ar TEXT,
      title_en TEXT,
      description_ar TEXT,
      description_en TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      published INTEGER NOT NULL DEFAULT 1 CHECK (published IN (0,1)),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY(course_id) REFERENCES courses(id) ON DELETE CASCADE
    );

CREATE TABLE course_reviews(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
  review_text TEXT,
  status TEXT NOT NULL DEFAULT 'approved' CHECK(status IN('approved','hidden')),
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  updated_at TEXT NOT NULL DEFAULT(datetime('now')),
  UNIQUE(user_id,course_id)
);

CREATE TABLE courses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title_ar TEXT NOT NULL,
  title_en TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description_ar TEXT,
  description_en TEXT,
  price_cents INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'USD',
  free_seconds INTEGER NOT NULL DEFAULT 600,
  instructor_id INTEGER REFERENCES instructors(id),
  category TEXT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','archived')),
  cover_image_url TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
, apple_product_id TEXT);

CREATE TABLE exam_answers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  attempt_id INTEGER NOT NULL REFERENCES exam_attempts(id) ON DELETE CASCADE,
  question_id INTEGER NOT NULL REFERENCES exam_questions(id),
  selected_index INTEGER NOT NULL,
  is_correct INTEGER NOT NULL,
  answered_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE exam_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  exam_id INTEGER NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress','completed')),
  score INTEGER NOT NULL DEFAULT 0,
  total_questions INTEGER NOT NULL DEFAULT 0,
  passed INTEGER NOT NULL DEFAULT 0,
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  finished_at TEXT
);

CREATE TABLE exam_questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  exam_id INTEGER NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  question_text_ar TEXT NOT NULL,
  question_text_en TEXT NOT NULL,
  choices_json TEXT NOT NULL,
  correct_index INTEGER NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE exams (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  course_id INTEGER NOT NULL UNIQUE REFERENCES courses(id) ON DELETE CASCADE,
  title_ar TEXT NOT NULL,
  title_en TEXT NOT NULL,
  passing_score_percent INTEGER NOT NULL DEFAULT 70,
  time_limit_seconds INTEGER NOT NULL DEFAULT 1800,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE expert_conversation_attachments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,

  conversation_id INTEGER NOT NULL,
  message_id INTEGER,
  uploader_user_id INTEGER NOT NULL,

  original_name TEXT NOT NULL,
  stored_name TEXT NOT NULL,
  file_path TEXT NOT NULL,
  mime_type TEXT,
  file_size INTEGER NOT NULL DEFAULT 0,

  created_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY(conversation_id)
    REFERENCES expert_conversations(id)
    ON DELETE CASCADE,

  FOREIGN KEY(message_id)
    REFERENCES expert_conversation_messages(id)
    ON DELETE CASCADE,

  FOREIGN KEY(uploader_user_id)
    REFERENCES users(id)
    ON DELETE CASCADE
);

CREATE TABLE expert_conversation_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,

  conversation_id INTEGER NOT NULL,
  sender_user_id INTEGER NOT NULL,

  body TEXT,

  created_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY(conversation_id)
    REFERENCES expert_conversations(id)
    ON DELETE CASCADE,

  FOREIGN KEY(sender_user_id)
    REFERENCES users(id)
    ON DELETE CASCADE
);

CREATE TABLE expert_conversations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,

  client_user_id INTEGER NOT NULL,
  expert_user_id INTEGER NOT NULL,
  service_id INTEGER,

  subject TEXT,
  status TEXT NOT NULL DEFAULT 'open',

  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY(client_user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY(expert_user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE google_play_product_map (
  id INTEGER PRIMARY KEY AUTOINCREMENT,

  product_id TEXT NOT NULL UNIQUE,

  product_type TEXT NOT NULL
    CHECK (
      product_type IN (
        'inapp',
        'subs'
      )
    ),

  entitlement_type TEXT NOT NULL
    CHECK (
      entitlement_type IN (
        'course',
        'membership'
      )
    ),

  course_id INTEGER
    REFERENCES courses(id),

  tier_id INTEGER
    REFERENCES membership_tiers(id),

  tier_code TEXT,

  billing_cycle TEXT
    CHECK (
      billing_cycle IS NULL OR
      billing_cycle IN (
        'monthly',
        'annual'
      )
    ),

  active INTEGER NOT NULL DEFAULT 1
    CHECK (active IN (0,1)),

  created_at TEXT NOT NULL DEFAULT
    (datetime('now')),

  updated_at TEXT NOT NULL DEFAULT
    (datetime('now')),

  CHECK (
    (
      entitlement_type = 'course'
      AND product_type = 'inapp'
      AND course_id IS NOT NULL
      AND tier_id IS NULL
      AND tier_code IS NULL
      AND billing_cycle IS NULL
    )
    OR
    (
      entitlement_type = 'membership'
      AND product_type = 'subs'
      AND course_id IS NULL
      AND tier_id IS NOT NULL
      AND tier_code IS NOT NULL
      AND billing_cycle IS NOT NULL
    )
  )
);

CREATE TABLE google_play_subscription_plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,

  product_id TEXT NOT NULL,

  base_plan_id TEXT NOT NULL,

  tier_id INTEGER NOT NULL
    REFERENCES membership_tiers(id),

  tier_code TEXT NOT NULL,

  billing_cycle TEXT NOT NULL
    CHECK (
      billing_cycle IN (
        'monthly',
        'annual'
      )
    ),

  active INTEGER NOT NULL DEFAULT 1
    CHECK (active IN (0,1)),

  created_at TEXT NOT NULL DEFAULT
    (datetime('now')),

  updated_at TEXT NOT NULL DEFAULT
    (datetime('now')),

  UNIQUE(product_id, base_plan_id)
);

CREATE TABLE google_play_transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,

  purchase_token TEXT NOT NULL UNIQUE,

  order_id TEXT,

  user_id INTEGER NOT NULL
    REFERENCES users(id) ON DELETE CASCADE,

  product_id TEXT NOT NULL,

  product_type TEXT NOT NULL
    CHECK (
      product_type IN (
        'inapp',
        'subs'
      )
    ),

  entitlement_type TEXT NOT NULL
    CHECK (
      entitlement_type IN (
        'course',
        'membership'
      )
    ),

  course_id INTEGER
    REFERENCES courses(id),

  tier_id INTEGER
    REFERENCES membership_tiers(id),

  tier_code TEXT,

  billing_cycle TEXT
    CHECK (
      billing_cycle IS NULL OR
      billing_cycle IN (
        'monthly',
        'annual'
      )
    ),

  package_name TEXT NOT NULL DEFAULT
    'com.orbitiraq.orbitscientific',

  purchase_state TEXT NOT NULL DEFAULT
    'verified'
    CHECK (
      purchase_state IN (
        'pending',
        'verified',
        'cancelled',
        'refunded',
        'revoked'
      )
    ),

  acknowledgement_state TEXT NOT NULL DEFAULT
    'pending'
    CHECK (
      acknowledgement_state IN (
        'pending',
        'acknowledged',
        'not_required',
        'failed'
      )
    ),

  purchase_time TEXT,

  expiry_time TEXT,

  google_order_id TEXT,

  raw_response_json TEXT,

  verified_at TEXT NOT NULL DEFAULT
    (datetime('now')),

  acknowledged_at TEXT,

  created_at TEXT NOT NULL DEFAULT
    (datetime('now')),

  updated_at TEXT NOT NULL DEFAULT
    (datetime('now')), base_plan_id TEXT,

  CHECK (
    (
      entitlement_type = 'course'
      AND course_id IS NOT NULL
      AND tier_id IS NULL
      AND tier_code IS NULL
      AND billing_cycle IS NULL
    )
    OR
    (
      entitlement_type = 'membership'
      AND course_id IS NULL
      AND tier_id IS NOT NULL
      AND tier_code IS NOT NULL
      AND billing_cycle IS NOT NULL
    )
  )
);

CREATE TABLE i18n_runtime_cache (
    source_text TEXT NOT NULL,
    source_lang TEXT NOT NULL,
    target_lang TEXT NOT NULL,
    translated_text TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (source_text, source_lang, target_lang)
  );

CREATE TABLE instructor_articles(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  instructor_id INTEGER NOT NULL REFERENCES instructors(id) ON DELETE CASCADE,
  title_ar TEXT NOT NULL,title_en TEXT NOT NULL,
  excerpt_ar TEXT,excerpt_en TEXT,
  external_link TEXT,cover_image_url TEXT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN('draft','published')),
  published_at TEXT,
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  updated_at TEXT NOT NULL DEFAULT(datetime('now'))
);

CREATE TABLE instructor_profiles(
  instructor_id INTEGER PRIMARY KEY REFERENCES instructors(id) ON DELETE CASCADE,
  profile_slug TEXT UNIQUE,
  bio_ar TEXT,bio_en TEXT,
  specialty_ar TEXT,specialty_en TEXT,
  academic_title_ar TEXT,academic_title_en TEXT,
  credentials_ar TEXT,credentials_en TEXT,
  featured_quote_ar TEXT,featured_quote_en TEXT,
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  updated_at TEXT NOT NULL DEFAULT(datetime('now'))
);

CREATE TABLE instructor_user_links (id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER NOT NULL UNIQUE,instructor_id INTEGER NOT NULL UNIQUE,status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','disabled')),created_at TEXT NOT NULL DEFAULT (datetime('now')),updated_at TEXT NOT NULL DEFAULT (datetime('now')),FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,FOREIGN KEY(instructor_id) REFERENCES instructors(id) ON DELETE CASCADE);

CREATE TABLE instructors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  bio TEXT,
  photo_url TEXT,
  specialty_tag TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
, name_en TEXT);

CREATE TABLE invites (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL DEFAULT 'user',
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE job_applications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','reviewed','shortlisted','rejected')),
  applied_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(job_id, user_id)
);

CREATE TABLE jobs (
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

CREATE TABLE lecture_progress (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lecture_id INTEGER NOT NULL REFERENCES lectures(id) ON DELETE CASCADE,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  completed_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, lecture_id)
);

CREATE TABLE lectures (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  title_ar TEXT NOT NULL,
  title_en TEXT NOT NULL,
  video_url TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  duration_seconds INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
, preview_video_url TEXT, module_title_ar TEXT, module_title_en TEXT, is_free_preview INTEGER NOT NULL DEFAULT 0, required_watch_percent INTEGER NOT NULL DEFAULT 85, quiz_required INTEGER NOT NULL DEFAULT 1, published INTEGER NOT NULL DEFAULT 1, updated_at TEXT, module_id INTEGER REFERENCES course_modules(id) ON DELETE SET NULL);

CREATE TABLE lesson_bookmarks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lecture_id INTEGER NOT NULL REFERENCES lectures(id) ON DELETE CASCADE,
  position_seconds INTEGER NOT NULL DEFAULT 0,
  label TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE lesson_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lecture_id INTEGER NOT NULL REFERENCES lectures(id) ON DELETE CASCADE,
  position_seconds INTEGER NOT NULL DEFAULT 0,
  note_text TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE lesson_quiz_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  quiz_id INTEGER NOT NULL REFERENCES lesson_quizzes(id) ON DELETE CASCADE,
  lecture_id INTEGER NOT NULL REFERENCES lectures(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  question_ids_json TEXT NOT NULL,
  answers_json TEXT NOT NULL DEFAULT '{}',
  score_percent INTEGER,
  passed INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK(status IN ('in_progress','completed','expired')),
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  finished_at TEXT
);

CREATE TABLE lesson_quiz_questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  quiz_id INTEGER NOT NULL REFERENCES lesson_quizzes(id) ON DELETE CASCADE,
  question_ar TEXT NOT NULL,
  question_en TEXT NOT NULL,
  choices_json TEXT NOT NULL,
  correct_index INTEGER NOT NULL,
  explanation_ar TEXT,
  explanation_en TEXT,
  difficulty TEXT NOT NULL DEFAULT 'medium' CHECK(difficulty IN ('easy','medium','hard')),
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE lesson_quizzes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lecture_id INTEGER NOT NULL UNIQUE REFERENCES lectures(id) ON DELETE CASCADE,
  title_ar TEXT NOT NULL DEFAULT 'اختبار الحلقة',
  title_en TEXT NOT NULL DEFAULT 'Lesson Quiz',
  passing_percent INTEGER NOT NULL DEFAULT 70,
  questions_per_attempt INTEGER NOT NULL DEFAULT 5,
  max_attempts INTEGER,
  cooldown_minutes INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE lms_security_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  lecture_id INTEGER REFERENCES lectures(id) ON DELETE SET NULL,
  ip_address TEXT,
  user_agent TEXT,
  metadata_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE lms_upgrade_history (
    version TEXT PRIMARY KEY,
    installed_at TEXT NOT NULL DEFAULT (datetime('now')),
    details TEXT
  );

CREATE TABLE magazine_articles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,

  issue_id INTEGER NOT NULL
    REFERENCES magazine_issues(id)
    ON DELETE CASCADE,

  sort_order INTEGER NOT NULL DEFAULT 0,

  title_ar TEXT NOT NULL,
  title_en TEXT,

  author_ar TEXT,
  author_en TEXT,

  summary_ar TEXT,
  summary_en TEXT,

  category_ar TEXT,
  category_en TEXT,

  page_from INTEGER,
  page_to INTEGER,

  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE magazine_issues (
  id INTEGER PRIMARY KEY AUTOINCREMENT,

  issue_number INTEGER NOT NULL,
  year INTEGER NOT NULL,

  slug TEXT NOT NULL UNIQUE,

  title_ar TEXT NOT NULL,
  title_en TEXT,

  subtitle_ar TEXT,
  subtitle_en TEXT,

  description_ar TEXT,
  description_en TEXT,

  editor_note_ar TEXT,
  editor_note_en TEXT,

  category_ar TEXT,
  category_en TEXT,

  tags TEXT,

  cover_file TEXT,
  pdf_file TEXT,

  pages_count INTEGER,

  publish_date TEXT,

  status TEXT NOT NULL DEFAULT 'draft'
    CHECK(status IN (
      'draft',
      'published',
      'archived',
      'deleted'
    )),

  featured INTEGER NOT NULL DEFAULT 0
    CHECK(featured IN (0,1)),

  allow_download INTEGER NOT NULL DEFAULT 1
    CHECK(allow_download IN (0,1)),

  require_login INTEGER NOT NULL DEFAULT 0
    CHECK(require_login IN (0,1)),

  views_count INTEGER NOT NULL DEFAULT 0,
  downloads_count INTEGER NOT NULL DEFAULT 0,

  created_by INTEGER REFERENCES users(id),
  updated_by INTEGER REFERENCES users(id),

  published_at TEXT,
  archived_at TEXT,

  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  UNIQUE(year,issue_number)
);

CREATE TABLE membership_tiers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE CHECK (code IN ('bronze','gold','diamond')),
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  monthly_price_cents INTEGER NOT NULL,
  annual_price_cents INTEGER,
  discount_percent INTEGER NOT NULL DEFAULT 0,
  open_access_level TEXT NOT NULL DEFAULT 'none' CHECK (open_access_level IN ('none','basic','full')),
  includes_consultations INTEGER NOT NULL DEFAULT 0,
  includes_trips INTEGER NOT NULL DEFAULT 0,
  trip_tier TEXT,
  all_courses_open INTEGER NOT NULL DEFAULT 0,
  referral_enabled INTEGER NOT NULL DEFAULT 0,
  referral_percent INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE notification_outbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  notification_type TEXT NOT NULL
    CHECK (notification_type IN (
      'membership_expiry',
      'admin_service_expiry',
      'admin_usage_threshold'
    )),
  recipient TEXT NOT NULL,
  subject TEXT NOT NULL,
  html_body TEXT NOT NULL,
  dedupe_key TEXT NOT NULL UNIQUE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  membership_id INTEGER REFERENCES user_memberships(id) ON DELETE SET NULL,
  service_id INTEGER REFERENCES operational_service_monitors(id)
    ON DELETE SET NULL,
  expiry_snapshot TEXT,
  days_before INTEGER,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN (
      'pending','sending','sent','failed','cancelled'
    )),
  attempt_count INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  next_attempt_at TEXT,
  locked_until TEXT,
  last_error TEXT,
  sent_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  sent_by INTEGER REFERENCES users(id),
  read_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE open_access_resources (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title_ar TEXT NOT NULL,
  title_en TEXT NOT NULL,
  description_ar TEXT,
  description_en TEXT,
  external_link TEXT,
  file_url TEXT,
  tier_required TEXT NOT NULL DEFAULT 'bronze' CHECK (tier_required IN ('bronze','gold','diamond')),
  category TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE operational_service_monitors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  service_key TEXT NOT NULL UNIQUE,
  service_name TEXT NOT NULL,
  provider TEXT,
  monitor_type TEXT NOT NULL
    CHECK (monitor_type IN ('fixed_expiry','usage_threshold')),
  expires_at TEXT,
  threshold_value REAL,
  current_value REAL,
  threshold_operator TEXT
    CHECK (threshold_operator IN ('gte','lte')),
  metric_unit TEXT,
  billing_url TEXT,
  source_mode TEXT NOT NULL DEFAULT 'manual'
    CHECK (source_mode IN ('manual','api')),
  verified_at TEXT,
  enabled INTEGER NOT NULL DEFAULT 1
    CHECK (enabled IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')), threshold_alert_active INTEGER NOT NULL DEFAULT 0
CHECK (threshold_alert_active IN (0, 1)),
  CHECK (
    (monitor_type = 'fixed_expiry' AND expires_at IS NOT NULL)
    OR
    (monitor_type = 'usage_threshold'
      AND threshold_value IS NOT NULL
      AND threshold_operator IS NOT NULL)
  )
);

CREATE TABLE orbit_exchange_rates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    iqd_per_usd REAL NOT NULL,
    set_by INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

CREATE TABLE orbit_issue_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT, issue_id INTEGER NOT NULL REFERENCES orbit_issues(id) ON DELETE CASCADE,
      user_key TEXT, role TEXT, page TEXT, net_type TEXT, online INTEGER, rtt INTEGER, device TEXT, browser TEXT, duration_ms INTEGER, detail_json TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')));

CREATE TABLE orbit_issues (
      id INTEGER PRIMARY KEY AUTOINCREMENT, fingerprint TEXT NOT NULL UNIQUE, kind TEXT NOT NULL, title TEXT NOT NULL, page TEXT,
      count INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'new', note TEXT,
      first_seen TEXT NOT NULL DEFAULT (datetime('now')), last_seen TEXT NOT NULL DEFAULT (datetime('now')), resolved_at TEXT, reopened INTEGER NOT NULL DEFAULT 0);

CREATE TABLE orbit_publish_access (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  request_id INTEGER,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active','revoked','expired')),
  starts_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (request_id) REFERENCES orbit_publish_access_requests(id) ON DELETE SET NULL
);

CREATE TABLE orbit_publish_access_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  payment_method TEXT NOT NULL,
  proof_image_url TEXT NOT NULL,
  price_usd_cents INTEGER NOT NULL DEFAULT 500,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','approved','rejected')),
  rejection_reason TEXT,
  reviewed_by INTEGER,
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE orbit_publish_cases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_code TEXT NOT NULL UNIQUE,
  user_id INTEGER NOT NULL,

  researcher_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  country TEXT,
  university TEXT,
  college TEXT,
  department TEXT,
  academic_degree TEXT,
  orcid TEXT,

  manuscript_title TEXT NOT NULL,
  research_field TEXT,
  specialization TEXT,
  article_type TEXT,
  study_type TEXT,
  preferred_quartile TEXT,
  max_apc_usd REAL,
  target_journal_id INTEGER,
  target_journal_name TEXT,

  prior_submission INTEGER NOT NULL DEFAULT 0,
  prior_journal TEXT,
  prior_manuscript_id TEXT,
  prior_decision TEXT,

  payment_method TEXT NOT NULL,
  proof_image_url TEXT NOT NULL,
  support_price_usd_cents INTEGER NOT NULL DEFAULT 4900,

  status TEXT NOT NULL DEFAULT 'payment_pending'
    CHECK (status IN (
      'payment_pending','preparing','journal_selection','ready_to_submit',
      'submitted','with_editor','under_review','minor_revision','major_revision',
      'resubmitted','accepted','rejected','production','published','closed'
    )),
  payment_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (payment_status IN ('pending','approved','rejected')),
  payment_rejection_reason TEXT,
  reviewed_by INTEGER,
  reviewed_at TEXT,
  activated_at TEXT,

  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (target_journal_id) REFERENCES orbit_publish_journals(id) ON DELETE SET NULL
);

CREATE TABLE orbit_publish_decisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id INTEGER NOT NULL,
  decision TEXT NOT NULL
    CHECK (decision IN ('accepted','minor_revision','major_revision','rejected','other')),
  decision_date TEXT,
  editor_letter_text TEXT,
  primary_reason TEXT,
  secondary_reasons_json TEXT,
  orbit_review_json TEXT,
  user_notes TEXT,
  reviewed_by INTEGER,
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (case_id) REFERENCES orbit_publish_cases(id) ON DELETE CASCADE
);

CREATE TABLE orbit_publish_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id INTEGER NOT NULL,
  user_id INTEGER,
  event_type TEXT NOT NULL,
  status_from TEXT,
  status_to TEXT,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (case_id) REFERENCES orbit_publish_cases(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE orbit_publish_journal_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  journal_id INTEGER NOT NULL,
  year INTEGER NOT NULL,
  category TEXT,
  quartile TEXT,
  citescore REAL,
  percentile REAL,
  source_label TEXT,
  source_url TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(journal_id, year, category),
  FOREIGN KEY (journal_id) REFERENCES orbit_publish_journals(id) ON DELETE CASCADE
);

CREATE TABLE orbit_publish_journals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  alternative_title TEXT,
  issn TEXT,
  eissn TEXT,
  publisher TEXT,
  country TEXT,
  scope TEXT,
  subjects TEXT,
  website TEXT,
  language TEXT,
  open_access INTEGER NOT NULL DEFAULT 0,
  apc_usd REAL,
  indexing_json TEXT,
  scopus_active INTEGER NOT NULL DEFAULT 0,
  latest_quartile TEXT,
  latest_year INTEGER,
  source_label TEXT,
  source_url TEXT,
  source_updated_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
, scopus_source_id TEXT, scopus_status TEXT, scopus_coverage TEXT, scopus_discontinued INTEGER NOT NULL DEFAULT 0, scopus_languages TEXT, scopus_medline_source INTEGER NOT NULL DEFAULT 0, scopus_open_access_status TEXT, scopus_articles_in_press INTEGER NOT NULL DEFAULT 0, scopus_source_type TEXT, scopus_title_history_note TEXT, scopus_related_titles_json TEXT, scopus_main_publisher TEXT, scopus_asjc_codes TEXT, scopus_top_level_json TEXT, scopus_subject_areas_json TEXT, scopus_snapshot_date TEXT, scopus_final_coverage_year INTEGER, scopus_final_coverage_volume TEXT, scopus_final_coverage_issue TEXT, scopus_final_coverage_pages TEXT, scopus_issn TEXT, scopus_eissn TEXT, crossref_issn TEXT, crossref_title TEXT, crossref_publisher TEXT, crossref_status TEXT, crossref_checked_at TEXT, crossref_last_error TEXT, crossref_attempts INTEGER NOT NULL DEFAULT 0);

CREATE TABLE orbit_publish_saved_journals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  journal_id INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, journal_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (journal_id) REFERENCES orbit_publish_journals(id) ON DELETE CASCADE
);

CREATE TABLE orbit_publish_scimago_metrics (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      journal_id INTEGER NOT NULL,
      scimago_source_id TEXT NOT NULL,
      year INTEGER NOT NULL,
      sjr REAL,
      h_index INTEGER,
      best_quartile TEXT,
      coverage TEXT,
      categories_json TEXT,
      areas_json TEXT,
      area_quartiles_json TEXT,
      category_quartiles_json TEXT,
      source_label TEXT NOT NULL DEFAULT 'SCImago SJR',
      source_url TEXT NOT NULL DEFAULT 'https://www.scimagojr.com/',
      imported_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(journal_id, year),
      UNIQUE(scimago_source_id, year),
      FOREIGN KEY(journal_id)
        REFERENCES orbit_publish_journals(id)
        ON DELETE CASCADE
    );

CREATE TABLE orbit_publish_scopus_discontinued (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  scopus_source_id TEXT,
  title TEXT NOT NULL,
  issn TEXT,
  eissn TEXT,
  publisher TEXT,
  change_type TEXT,
  final_year INTEGER,
  final_volume TEXT,
  final_issue TEXT,
  final_pages TEXT,
  snapshot_date TEXT NOT NULL,
  source_url TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(scopus_source_id,snapshot_date)
);

CREATE TABLE orbit_publish_scopus_pending_titles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  issn TEXT,
  eissn TEXT,
  acceptance_date TEXT,
  publisher TEXT,
  snapshot_date TEXT NOT NULL,
  source_url TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(title,issn,eissn,snapshot_date)
);

CREATE TABLE orbit_publish_source_registry (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_key TEXT NOT NULL UNIQUE,
  source_name TEXT NOT NULL,
  source_url TEXT,
  data_kind TEXT NOT NULL,
  licensing_note TEXT,
  enabled INTEGER NOT NULL DEFAULT 1,
  last_success_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE orbit_publish_sync_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'running'
    CHECK (status IN ('running','success','failed')),
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  finished_at TEXT,
  processed INTEGER NOT NULL DEFAULT 0,
  inserted INTEGER NOT NULL DEFAULT 0,
  updated INTEGER NOT NULL DEFAULT 0,
  skipped INTEGER NOT NULL DEFAULT 0,
  message TEXT
);

CREATE TABLE p2p_ads (
      id INTEGER PRIMARY KEY AUTOINCREMENT, agent_id INTEGER NOT NULL REFERENCES p2p_agents(id),
      price_iqd INTEGER NOT NULL, min_cents INTEGER NOT NULL, max_cents INTEGER NOT NULL, methods_json TEXT NOT NULL DEFAULT '[]',
      terms TEXT, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));

CREATE TABLE p2p_agents (
      id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL UNIQUE REFERENCES users(id),
      display_name TEXT NOT NULL, phone TEXT, city TEXT, note TEXT, methods_json TEXT NOT NULL DEFAULT '[]', id_doc TEXT,
      status TEXT NOT NULL DEFAULT 'pending', admin_note TEXT,
      balance_cents INTEGER NOT NULL DEFAULT 0, locked_cents INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')), approved_at TEXT, updated_at TEXT NOT NULL DEFAULT (datetime('now')));

CREATE TABLE p2p_balances (user_id INTEGER PRIMARY KEY REFERENCES users(id), balance_cents INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL DEFAULT (datetime('now')));

CREATE TABLE p2p_ledger (
      id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, user_id INTEGER, agent_id INTEGER, order_id INTEGER,
      amount_cents INTEGER NOT NULL, note TEXT, created_by INTEGER, created_at TEXT NOT NULL DEFAULT (datetime('now')));

CREATE TABLE p2p_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER NOT NULL REFERENCES p2p_orders(id), sender_id INTEGER, system INTEGER NOT NULL DEFAULT 0,
      body TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));

CREATE TABLE p2p_orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT, ad_id INTEGER NOT NULL REFERENCES p2p_ads(id), agent_id INTEGER NOT NULL REFERENCES p2p_agents(id),
      buyer_id INTEGER NOT NULL REFERENCES users(id), usd_cents INTEGER NOT NULL, price_iqd INTEGER NOT NULL, iqd_amount INTEGER NOT NULL,
      method TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending_payment', pay_deadline TEXT NOT NULL, paid_at TEXT, release_after TEXT,
      released_at TEXT, cancelled_at TEXT, cancel_reason TEXT, proof_file TEXT, appeal_by INTEGER, appeal_reason TEXT, appeal_at TEXT,
      resolved_by INTEGER, resolution TEXT, resolution_note TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));

CREATE TABLE partners (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','suspended')),
  commission_percent INTEGER NOT NULL DEFAULT 5,
  tier TEXT NOT NULL DEFAULT 'partner' CHECK (tier IN ('partner','silver','gold','platinum')),
  applied_at TEXT NOT NULL DEFAULT (datetime('now')),
  reviewed_by INTEGER REFERENCES users(id),
  reviewed_at TEXT,
  rejection_reason TEXT
);

CREATE TABLE password_reset_otps (
  user_id INTEGER PRIMARY KEY, code_hash TEXT NOT NULL, channel TEXT NOT NULL,
  expires_at TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, sent_at TEXT NOT NULL,
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE payment_methods (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name_ar TEXT NOT NULL,
      name_en TEXT,
      instructions_ar TEXT,
      instructions_en TEXT,
      account_name TEXT,
      account_number TEXT,
      currency TEXT NOT NULL DEFAULT 'IQD',
      sort_order INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1 CHECK(active IN(0,1)),
      archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN(0,1)),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

CREATE TABLE payment_proof_hashes (sha256 TEXT PRIMARY KEY, user_id INTEGER, route TEXT, file_name TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));

CREATE TABLE payment_tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,

  user_id INTEGER NOT NULL,

  provider TEXT NOT NULL,

  token_reference TEXT NOT NULL,

  brand TEXT,
  last4 TEXT,
  expiry_month INTEGER,
  expiry_year INTEGER,

  is_default INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,

  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  UNIQUE(provider, token_reference),

  FOREIGN KEY(user_id) REFERENCES users(id)
);

CREATE TABLE payment_transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,

  user_id INTEGER NOT NULL,

  purpose_type TEXT NOT NULL
    CHECK (purpose_type IN (
      'course',
      'membership',
      'research',
      'other'
    )),

  purpose_id INTEGER,

  provider TEXT NOT NULL,
  payment_method TEXT NOT NULL,

  external_reference TEXT UNIQUE,

  amount_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'IQD',

  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN (
      'pending',
      'requires_action',
      'processing',
      'paid',
      'failed',
      'cancelled',
      'refunded'
    )),

  gateway_transaction_id TEXT,

  proof_image_url TEXT,

  metadata_json TEXT,

  paid_at TEXT,
  failed_at TEXT,
  refunded_at TEXT,

  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY(user_id) REFERENCES users(id)
);

CREATE TABLE payment_webhook_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,

  provider TEXT NOT NULL,
  event_id TEXT NOT NULL,
  event_type TEXT,

  payload_json TEXT NOT NULL,

  processed INTEGER NOT NULL DEFAULT 0,
  processed_at TEXT,

  created_at TEXT NOT NULL DEFAULT (datetime('now')),

  UNIQUE(provider, event_id)
);

CREATE TABLE question_bank (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  question_text_ar TEXT NOT NULL,
  question_text_en TEXT NOT NULL,
  choices_json TEXT NOT NULL,
  correct_index INTEGER NOT NULL,
  category TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE recurring_memberships (
  id INTEGER PRIMARY KEY AUTOINCREMENT,

  user_id INTEGER NOT NULL,
  membership_plan_id INTEGER,

  payment_token_id INTEGER,

  provider TEXT NOT NULL,

  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN (
      'pending',
      'active',
      'past_due',
      'cancelled',
      'expired'
    )),

  auto_renew INTEGER NOT NULL DEFAULT 1,

  current_period_start TEXT,
  current_period_end TEXT,
  next_charge_at TEXT,

  cancel_at_period_end INTEGER NOT NULL DEFAULT 0,

  last_payment_transaction_id INTEGER,

  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')), billing_cycle TEXT
    NOT NULL DEFAULT 'monthly',

  FOREIGN KEY(user_id) REFERENCES users(id),
  FOREIGN KEY(payment_token_id) REFERENCES payment_tokens(id),
  FOREIGN KEY(last_payment_transaction_id)
    REFERENCES payment_transactions(id)
);

CREATE TABLE referral_commissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    referrer_id INTEGER NOT NULL,
    referred_user_id INTEGER NOT NULL,
    source_type TEXT NOT NULL,
    source_id TEXT NOT NULL,
    amount_paid_cents INTEGER NOT NULL CHECK(amount_paid_cents > 0),
    commission_percent INTEGER NOT NULL
        CHECK(commission_percent BETWEEN 1 AND 10),
    commission_cents INTEGER NOT NULL CHECK(commission_cents > 0),
    wallet_transaction_id INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY(referrer_id) REFERENCES users(id),
    FOREIGN KEY(referred_user_id) REFERENCES users(id),
    FOREIGN KEY(wallet_transaction_id) REFERENCES wallet_transactions(id),
    UNIQUE(referrer_id,source_type,source_id)
);

CREATE TABLE referral_profiles (
    user_id INTEGER PRIMARY KEY
        REFERENCES users(id) ON DELETE CASCADE,

    commission_percent INTEGER NOT NULL DEFAULT 1
        CHECK (commission_percent BETWEEN 1 AND 10),

    total_upgrade_steps INTEGER NOT NULL DEFAULT 0
        CHECK (total_upgrade_steps BETWEEN 0 AND 9),

    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE referral_rate_upgrades (
    id INTEGER PRIMARY KEY AUTOINCREMENT,

    user_id INTEGER NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,

    from_percent INTEGER NOT NULL
        CHECK (from_percent BETWEEN 1 AND 9),

    to_percent INTEGER NOT NULL
        CHECK (to_percent BETWEEN 2 AND 10),

    amount_cents INTEGER NOT NULL,

    payment_source TEXT NOT NULL
        CHECK (payment_source IN ('wallet','external_payment')),

    status TEXT NOT NULL DEFAULT 'completed'
        CHECK (status IN ('pending','completed','rejected')),

    wallet_transaction_id INTEGER,

    payment_reference TEXT,

    reviewed_by INTEGER
        REFERENCES users(id),

    reviewed_at TEXT,

    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE referrals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  referrer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  referred_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL
);

CREATE TABLE research_application_portfolio (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  application_id INTEGER NOT NULL REFERENCES research_expert_applications(id) ON DELETE CASCADE,
  service_id INTEGER REFERENCES research_service_catalog(id),
  title TEXT,
  description TEXT,
  file_path TEXT NOT NULL,
  original_name TEXT,
  public_display_allowed INTEGER NOT NULL DEFAULT 0,
  admin_only INTEGER NOT NULL DEFAULT 1,
  review_status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE research_application_publications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  application_id INTEGER NOT NULL REFERENCES research_expert_applications(id) ON DELETE CASCADE,
  file_path TEXT NOT NULL,
  original_name TEXT,
  review_status TEXT NOT NULL DEFAULT 'pending',
  reviewer_notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE research_application_services (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      application_id INTEGER NOT NULL,
      service_id INTEGER NOT NULL,
      years_experience INTEGER NOT NULL DEFAULT 0,
      tools_used TEXT,
      completed_project_types TEXT,
      estimated_delivery TEXT,
      starting_price_iqd INTEGER,
      price_after_review INTEGER NOT NULL DEFAULT 0, "urgent_available" INTEGER DEFAULT 0,
      UNIQUE(application_id, service_id),
      FOREIGN KEY(application_id)
        REFERENCES research_expert_applications(id)
        ON DELETE CASCADE,
      FOREIGN KEY(service_id)
        REFERENCES research_service_catalog(id)
        ON DELETE RESTRICT
    );

CREATE TABLE research_audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_user_id INTEGER REFERENCES users(id),
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id INTEGER,
  metadata_json TEXT,
  ip_address TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE research_consultations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL REFERENCES users(id),
  expert_user_id INTEGER NOT NULL REFERENCES users(id),
  service_id INTEGER REFERENCES research_service_catalog(id),
  subject TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','closed','suspended')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE research_deliveries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES research_orders(id) ON DELETE CASCADE,
  expert_user_id INTEGER NOT NULL REFERENCES users(id),
  version_number INTEGER NOT NULL DEFAULT 1,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'submitted',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE research_delivery_files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  delivery_id INTEGER NOT NULL REFERENCES research_deliveries(id) ON DELETE CASCADE,
  file_path TEXT NOT NULL,
  original_name TEXT,
  mime_type TEXT,
  file_size INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE research_disputes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL UNIQUE REFERENCES research_orders(id),
  opened_by INTEGER NOT NULL REFERENCES users(id),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','under_review','resolved','appealed')),
  resolution_type TEXT,
  resolution_notes TEXT,
  refund_iqd INTEGER NOT NULL DEFAULT 0,
  expert_award_iqd INTEGER NOT NULL DEFAULT 0,
  resolved_by INTEGER REFERENCES users(id),
  resolved_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE research_expert_applications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      full_name_ar TEXT NOT NULL,
      full_name_en TEXT,
      academic_title TEXT NOT NULL,
      highest_degree TEXT NOT NULL,
      general_specialty TEXT NOT NULL,
      precise_specialty TEXT NOT NULL,
      university TEXT,
      college TEXT,
      department TEXT,
      current_workplace TEXT,
      country TEXT,
      governorate TEXT,
      phone TEXT NOT NULL,
      email TEXT NOT NULL,
      bio_ar TEXT NOT NULL,
      years_experience INTEGER NOT NULL DEFAULT 0,
      languages TEXT,
      orcid_url TEXT,
      google_scholar_url TEXT,
      researchgate_url TEXT,
      scopus_author_id TEXT,
      publications_count INTEGER NOT NULL DEFAULT 0,
      cv_file TEXT NOT NULL,
      highest_degree_file TEXT,
      status TEXT NOT NULL DEFAULT 'draft',
      activation_fee_iqd INTEGER NOT NULL DEFAULT 50000,
      activation_payment_proof TEXT,
      activation_payment_status TEXT NOT NULL DEFAULT 'unpaid',
      terms_accepted INTEGER NOT NULL DEFAULT 0,
      truth_declaration_accepted INTEGER NOT NULL DEFAULT 0,
      review_notes TEXT,
      reviewed_by INTEGER,
      reviewed_at TEXT,
      submitted_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    , activation_payment_method TEXT, bio_en TEXT, "profile_photo_file" TEXT, "current_position" TEXT, "whatsapp" TEXT, "wos_researcher_id" TEXT, "teaching_experience" TEXT, "supervision_experience" TEXT, "consulting_experience" TEXT, "scientific_committees" TEXT, "verification_score" INTEGER DEFAULT 0, "reviewer_notes" TEXT, "activated_at" TEXT, "non_circumvention_accepted" INTEGER DEFAULT 0);

CREATE TABLE research_expert_profiles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  application_id INTEGER NOT NULL UNIQUE REFERENCES research_expert_applications(id),
  user_id INTEGER NOT NULL UNIQUE REFERENCES users(id),
  slug TEXT NOT NULL UNIQUE,
  active INTEGER NOT NULL DEFAULT 1,
  average_rating REAL NOT NULL DEFAULT 0,
  completed_orders INTEGER NOT NULL DEFAULT 0,
  response_minutes INTEGER,
  completion_rate REAL NOT NULL DEFAULT 100,
  dispute_rate REAL NOT NULL DEFAULT 0,
  badge TEXT NOT NULL DEFAULT 'verified',
  suspended_at TEXT,
  suspension_reason TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE research_expert_services (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      expert_id INTEGER NOT NULL,
      service_id INTEGER NOT NULL,
      description_ar TEXT,
      starting_price_iqd INTEGER,
      estimated_delivery TEXT,
      revisions_included INTEGER NOT NULL DEFAULT 1,
      active INTEGER NOT NULL DEFAULT 1,
      UNIQUE(expert_id, service_id),
      FOREIGN KEY(expert_id)
        REFERENCES research_experts(id)
        ON DELETE CASCADE,
      FOREIGN KEY(service_id)
        REFERENCES research_service_catalog(id)
        ON DELETE RESTRICT
    );

CREATE TABLE research_expert_suspensions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  expert_user_id INTEGER NOT NULL REFERENCES users(id),
  violation_id INTEGER REFERENCES research_violations(id),
  active INTEGER NOT NULL DEFAULT 1,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  lifted_by INTEGER REFERENCES users(id),
  lifted_at TEXT,
  lift_notes TEXT
);

CREATE TABLE research_experts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      application_id INTEGER NOT NULL UNIQUE,
      public_slug TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      academic_title TEXT NOT NULL,
      precise_specialty TEXT NOT NULL,
      university TEXT,
      workplace TEXT,
      bio_ar TEXT NOT NULL,
      photo_path TEXT,
      years_experience INTEGER NOT NULL DEFAULT 0,
      consultation_free INTEGER NOT NULL DEFAULT 1,
      commission_percent REAL NOT NULL DEFAULT 35,
      rating_average REAL NOT NULL DEFAULT 0,
      reviews_count INTEGER NOT NULL DEFAULT 0,
      completed_orders_count INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      accepting_orders INTEGER NOT NULL DEFAULT 1,
      suspended INTEGER NOT NULL DEFAULT 0,
      suspension_reason_internal TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY(application_id)
        REFERENCES research_expert_applications(id)
        ON DELETE RESTRICT
    );

CREATE TABLE research_marketplace_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      description TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

CREATE TABLE research_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  consultation_id INTEGER REFERENCES research_consultations(id) ON DELETE CASCADE,
  order_id INTEGER REFERENCES research_orders(id) ON DELETE CASCADE,
  sender_id INTEGER NOT NULL REFERENCES users(id),
  sender_role TEXT NOT NULL,
  body TEXT NOT NULL,
  blocked INTEGER NOT NULL DEFAULT 0,
  block_reasons TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK(consultation_id IS NOT NULL OR order_id IS NOT NULL)
);

CREATE TABLE research_offers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id INTEGER NOT NULL REFERENCES research_requests(id),
  expert_user_id INTEGER NOT NULL REFERENCES users(id),
  scope_of_work TEXT NOT NULL,
  total_iqd INTEGER NOT NULL,
  duration_days INTEGER NOT NULL,
  free_revisions INTEGER NOT NULL DEFAULT 1,
  deliverables TEXT NOT NULL,
  additional_requirements TEXT,
  status TEXT NOT NULL DEFAULT 'sent' CHECK(status IN ('sent','accepted','rejected','withdrawn')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  accepted_at TEXT
);

CREATE TABLE research_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id INTEGER NOT NULL UNIQUE REFERENCES research_requests(id),
  offer_id INTEGER NOT NULL UNIQUE REFERENCES research_offers(id),
  student_id INTEGER NOT NULL REFERENCES users(id),
  expert_user_id INTEGER NOT NULL REFERENCES users(id),
  gross_iqd INTEGER NOT NULL,
  commission_percent REAL NOT NULL DEFAULT 35,
  orbit_iqd INTEGER NOT NULL,
  expert_net_iqd INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'awaiting_payment' CHECK(status IN (
    'awaiting_payment','payment_review','paid_escrow','in_progress','delivered',
    'revision_requested','completed','expert_payable','expert_paid','dispute','refunded','cancelled'
  )),
  payment_proof TEXT,
  payment_verified_by INTEGER REFERENCES users(id),
  payment_verified_at TEXT,
  started_at TEXT,
  delivered_at TEXT,
  approved_at TEXT,
  objection_deadline TEXT,
  completed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
, payment_method TEXT, wallet_credited_at TEXT);

CREATE TABLE research_payouts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL UNIQUE REFERENCES research_orders(id),
  expert_user_id INTEGER NOT NULL REFERENCES users(id),
  amount_iqd INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','frozen','paid','cancelled')),
  transfer_reference TEXT,
  processed_by INTEGER REFERENCES users(id),
  processed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE research_request_files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id INTEGER NOT NULL REFERENCES research_requests(id) ON DELETE CASCADE,
  uploaded_by INTEGER NOT NULL REFERENCES users(id),
  file_path TEXT NOT NULL,
  original_name TEXT,
  mime_type TEXT,
  file_size INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE research_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL REFERENCES users(id),
  expert_user_id INTEGER NOT NULL REFERENCES users(id),
  service_id INTEGER NOT NULL REFERENCES research_service_catalog(id),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  requested_deadline TEXT,
  expected_budget_iqd INTEGER,
  confidentiality_notes TEXT,
  status TEXT NOT NULL DEFAULT 'submitted' CHECK(status IN (
    'submitted','expert_review','offer_sent','accepted','cancelled','converted'
  )),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE research_reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL UNIQUE REFERENCES research_orders(id),
  student_id INTEGER NOT NULL REFERENCES users(id),
  expert_user_id INTEGER NOT NULL REFERENCES users(id),
  quality INTEGER NOT NULL CHECK(quality BETWEEN 1 AND 5),
  timeliness INTEGER NOT NULL CHECK(timeliness BETWEEN 1 AND 5),
  communication INTEGER NOT NULL CHECK(communication BETWEEN 1 AND 5),
  requirement_match INTEGER NOT NULL CHECK(requirement_match BETWEEN 1 AND 5),
  comment TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE research_service_catalog (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name_ar TEXT NOT NULL,
      name_en TEXT,
      description_ar TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    , "description_en" TEXT);

CREATE TABLE research_violations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  order_id INTEGER REFERENCES research_orders(id),
  consultation_id INTEGER REFERENCES research_consultations(id),
  message_snapshot TEXT NOT NULL,
  reasons TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'high',
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','restored','confirmed')),
  reviewed_by INTEGER REFERENCES users(id),
  review_notes TEXT,
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE schema_migrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      filename TEXT NOT NULL UNIQUE,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

CREATE TABLE scientific_trips (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title_ar TEXT NOT NULL,
  title_en TEXT NOT NULL,
  description_ar TEXT,
  description_en TEXT,
  destination TEXT,
  trip_date TEXT,
  tier_required TEXT NOT NULL DEFAULT 'gold' CHECK (tier_required IN ('gold','diamond')),
  seats_available INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  device_info TEXT,
  ip_address TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL,
  revoked_at TEXT
);

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE "subscriptions" (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
        status TEXT NOT NULL DEFAULT 'pending'
          CHECK (status IN ('pending','active','rejected','expired')),
        payment_method TEXT,
        proof_image_url TEXT,
        price_paid_cents INTEGER,
        discount_percent_applied INTEGER NOT NULL DEFAULT 0,
        reviewed_by INTEGER REFERENCES users(id),
        reviewed_at TEXT,
        rejection_reason TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')), purchase_source TEXT, apple_transaction_id TEXT, apple_product_id TEXT,
        UNIQUE(user_id,course_id)
      );

CREATE TABLE totp_recovery_codes(user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, code_hash TEXT NOT NULL, expires_at TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, sent_at TEXT NOT NULL);

CREATE TABLE totp_used_steps (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  secret_fingerprint TEXT NOT NULL,
  time_step INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_id, secret_fingerprint, time_step)
);

CREATE TABLE user_competition_bans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  banned_at TEXT NOT NULL DEFAULT (datetime('now')),
  reason TEXT
);

CREATE TABLE user_login_emails(email TEXT PRIMARY KEY COLLATE NOCASE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at TEXT NOT NULL DEFAULT (datetime('now')));

CREATE TABLE "user_memberships" (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        tier_id INTEGER NOT NULL REFERENCES membership_tiers(id),
        status TEXT NOT NULL DEFAULT 'pending'
          CHECK (status IN ('pending','active','expired','rejected')),
        billing_cycle TEXT NOT NULL DEFAULT 'monthly'
          CHECK (billing_cycle IN ('monthly','annual')),
        payment_method TEXT,
        proof_image_url TEXT,
        started_at TEXT,
        expires_at TEXT,
        reviewed_by INTEGER REFERENCES users(id),
        reviewed_at TEXT,
        rejection_reason TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      , purchase_source TEXT, apple_transaction_id TEXT, apple_original_transaction_id TEXT, apple_product_id TEXT);

CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  phone TEXT,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user','admin')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
  locale TEXT NOT NULL DEFAULT 'ar' CHECK (locale IN ('ar','en')),
  referral_code TEXT UNIQUE,
  referred_by_user_id INTEGER REFERENCES users(id),
  totp_secret TEXT,
  totp_enabled INTEGER NOT NULL DEFAULT 0,
  password_reset_token_hash TEXT,
  password_reset_expires_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
, email_verified INTEGER NOT NULL DEFAULT 1, email_verification_code_hash TEXT, email_verification_expires_at TEXT, email_verification_sent_at TEXT, username TEXT, avatar_url TEXT, notify_jobs INTEGER NOT NULL DEFAULT 1, notify_courses INTEGER NOT NULL DEFAULT 1, pending_delete_reason TEXT, pending_delete_reason_other TEXT, apple_app_account_token TEXT, totp_pending_secret TEXT);

CREATE TABLE video_progress (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lecture_id INTEGER NOT NULL REFERENCES lectures(id) ON DELETE CASCADE,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  position_seconds INTEGER NOT NULL DEFAULT 0,
  watched_seconds INTEGER NOT NULL DEFAULT 0,
  duration_seconds INTEGER NOT NULL DEFAULT 0,
  max_position_seconds INTEGER NOT NULL DEFAULT 0,
  completed INTEGER NOT NULL DEFAULT 0,
  last_seen_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, lecture_id)
);

CREATE TABLE wallet_balances (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  balance_cents INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE wallet_transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK(type IN ('credit','debit')),
    amount_cents INTEGER NOT NULL,
    source_type TEXT NOT NULL CHECK(source_type IN (
        'referral_commission',
        'admin_adjustment',
        'redeem_on_purchase',
        'referral_rate_upgrade',
        'research_service_order'
    )),
    source_id INTEGER,
    description TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE withdrawal_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount_cents INTEGER NOT NULL,
  payout_method TEXT NOT NULL CHECK (payout_method IN ('bank_transfer','zaincash','mastercard')),
  payout_details TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','completed','rejected')),
  requested_at TEXT NOT NULL DEFAULT (datetime('now')),
  reviewed_by INTEGER REFERENCES users(id),
  reviewed_at TEXT,
  rejection_reason TEXT
);

CREATE INDEX idx_anas_conversations_status ON anas_conversations(status);

CREATE INDEX idx_anas_conversations_user_updated ON anas_conversations(user_id, updated_at);

CREATE UNIQUE INDEX idx_anas_customer_token ON anas_conversations(customer_token);

CREATE INDEX idx_anas_feedback_message ON anas_feedback(message_id);

CREATE INDEX idx_anas_guest_token_hash ON anas_conversations(guest_token_hash);

CREATE INDEX idx_anas_memory_user ON anas_user_memory(user_id);

CREATE UNIQUE INDEX idx_anas_messages_client_message_id
      ON anas_messages(client_message_id)
      WHERE client_message_id IS NOT NULL;

CREATE INDEX idx_anas_messages_conversation ON anas_messages(conversation_id);

CREATE INDEX idx_anas_updated_at ON anas_conversations(updated_at);

CREATE INDEX idx_anas_usage_user_created ON anas_usage(user_id, created_at);

CREATE INDEX idx_anas_v3_conversations_user ON anas_v3_conversations(user_id, updated_at DESC);

CREATE INDEX idx_anas_v3_messages_conversation ON anas_v3_messages(conversation_id, id);

CREATE INDEX idx_anas_v3_usage_user_date ON anas_v3_usage(user_id, created_at);

CREATE INDEX idx_apple_iap_course
ON apple_iap_transactions(course_id);

CREATE INDEX idx_apple_iap_product
ON apple_iap_transactions(product_id);

CREATE INDEX idx_apple_iap_user
ON apple_iap_transactions(user_id);

CREATE INDEX idx_apple_membership_transactions_original
ON apple_membership_transactions(original_transaction_id);

CREATE INDEX idx_apple_membership_transactions_product
ON apple_membership_transactions(product_id);

CREATE INDEX idx_apple_membership_transactions_user
ON apple_membership_transactions(user_id);

CREATE INDEX idx_audit_actor ON audit_logs(actor_id);

CREATE INDEX idx_audit_created ON audit_logs(created_at);

CREATE INDEX idx_certificates_code ON certificates(certificate_code);

CREATE INDEX idx_comp_questions_comp ON competition_questions(competition_id);

CREATE INDEX idx_course_modules_course ON course_modules(course_id,sort_order,id);

CREATE INDEX idx_course_modules_course_sort ON course_modules(course_id, sort_order, id);

CREATE INDEX idx_course_reviews_course ON course_reviews(course_id,status);

CREATE UNIQUE INDEX idx_courses_apple_product_id
    ON courses(apple_product_id)
    WHERE apple_product_id IS NOT NULL
      AND trim(apple_product_id) <> '';

CREATE INDEX idx_exam_attempts_user ON exam_attempts(user_id);

CREATE INDEX idx_exam_questions_exam ON exam_questions(exam_id);

CREATE INDEX idx_expert_conversation_attachments_conversation
ON expert_conversation_attachments(conversation_id);

CREATE INDEX idx_expert_conversation_messages_conversation
ON expert_conversation_messages(conversation_id);

CREATE INDEX idx_expert_conversations_client
ON expert_conversations(client_user_id);

CREATE INDEX idx_expert_conversations_expert
ON expert_conversations(expert_user_id);

CREATE INDEX idx_expert_conversations_status
ON expert_conversations(status);

CREATE INDEX idx_google_play_product_map_course
ON google_play_product_map(course_id);

CREATE INDEX idx_google_play_product_map_tier
ON google_play_product_map(tier_id);

CREATE INDEX idx_google_play_subscription_plans_product
ON google_play_subscription_plans(product_id);

CREATE INDEX idx_google_play_subscription_plans_tier
ON google_play_subscription_plans(tier_id);

CREATE INDEX idx_google_play_transactions_course
ON google_play_transactions(course_id);

CREATE INDEX idx_google_play_transactions_order
ON google_play_transactions(order_id);

CREATE INDEX idx_google_play_transactions_product
ON google_play_transactions(product_id);

CREATE INDEX idx_google_play_transactions_state
ON google_play_transactions(purchase_state);

CREATE INDEX idx_google_play_transactions_tier
ON google_play_transactions(tier_id);

CREATE INDEX idx_google_play_transactions_user
ON google_play_transactions(user_id);

CREATE INDEX idx_instructor_articles_instructor ON instructor_articles(instructor_id,status);

CREATE INDEX idx_instructor_user_links_instructor ON instructor_user_links(instructor_id);

CREATE INDEX idx_instructor_user_links_user ON instructor_user_links(user_id);

CREATE INDEX idx_jobs_category ON jobs(category);

CREATE INDEX idx_jobs_status ON jobs(status);

CREATE INDEX idx_lectures_course ON lectures(course_id);

CREATE INDEX idx_lectures_course_published_order
      ON lectures(course_id, published, sort_order, id);

CREATE INDEX idx_lectures_module_sort ON lectures(module_id, sort_order, id);

CREATE INDEX idx_lesson_notes_user ON lesson_notes(user_id, lecture_id);

CREATE INDEX idx_lms_security_user ON lms_security_events(user_id, created_at);

CREATE INDEX idx_lqa_user_lecture ON lesson_quiz_attempts(user_id, lecture_id, status);

CREATE INDEX idx_lqq_quiz ON lesson_quiz_questions(quiz_id, active);

CREATE INDEX idx_magazine_articles_issue
ON magazine_articles(issue_id,sort_order,id);

CREATE INDEX idx_magazine_status
ON magazine_issues(status,publish_date);

CREATE INDEX idx_magazine_year
ON magazine_issues(year,issue_number);

CREATE INDEX idx_notification_outbox_due
ON notification_outbox(status, next_attempt_at);

CREATE INDEX idx_notification_outbox_membership
ON notification_outbox(membership_id, expiry_snapshot);

CREATE INDEX idx_notification_outbox_service
ON notification_outbox(service_id, status);

CREATE INDEX idx_notifications_user ON notifications(user_id);

CREATE INDEX idx_oie_created ON orbit_issue_events(created_at);

CREATE INDEX idx_oie_issue ON orbit_issue_events(issue_id, id);

CREATE INDEX idx_operational_monitors_enabled
ON operational_service_monitors(enabled, monitor_type);

CREATE INDEX idx_orbit_publish_crossref_status
ON orbit_publish_journals(
    crossref_status,
    crossref_checked_at,
    id
);

CREATE INDEX idx_p2p_orders_agent ON p2p_orders(agent_id);

CREATE INDEX idx_p2p_orders_buyer ON p2p_orders(buyer_id);

CREATE UNIQUE INDEX idx_payment_referral_upgrade_zaincash_active_unique
ON payment_transactions(
  user_id,
  purpose_id,
  provider
)
WHERE purpose_type = 'other'
  AND provider = 'zaincash'
  AND status IN (
    'pending',
    'requires_action',
    'processing',
    'paid'
  )
  AND purpose_id IS NOT NULL;

CREATE INDEX idx_payment_tokens_user
ON payment_tokens(user_id);

CREATE INDEX idx_payment_transactions_purpose
ON payment_transactions(purpose_type, purpose_id);

CREATE INDEX idx_payment_transactions_status
ON payment_transactions(status);

CREATE INDEX idx_payment_transactions_user
ON payment_transactions(user_id);

CREATE INDEX idx_progress_user_course ON lecture_progress(user_id, course_id);

CREATE INDEX idx_publish_access_requests_user
ON orbit_publish_access_requests(user_id, status, created_at DESC);

CREATE INDEX idx_publish_access_user_exp
ON orbit_publish_access(user_id, status, expires_at);

CREATE INDEX idx_publish_cases_status
ON orbit_publish_cases(status, payment_status);

CREATE INDEX idx_publish_cases_user
ON orbit_publish_cases(user_id, created_at DESC);

CREATE INDEX idx_publish_decisions_case
ON orbit_publish_decisions(case_id, created_at DESC);

CREATE INDEX idx_publish_events_case
ON orbit_publish_events(case_id, created_at DESC);

CREATE INDEX idx_publish_history_journal_year
ON orbit_publish_journal_history(journal_id, year DESC);

CREATE INDEX idx_publish_journal_country ON orbit_publish_journals(country);

CREATE UNIQUE INDEX idx_publish_journal_eissn
ON orbit_publish_journals(eissn);

CREATE UNIQUE INDEX idx_publish_journal_issn
ON orbit_publish_journals(issn);

CREATE INDEX idx_publish_journal_quartile ON orbit_publish_journals(latest_quartile);

CREATE INDEX idx_publish_journal_title ON orbit_publish_journals(title);

CREATE INDEX idx_publish_saved_journals_journal
ON orbit_publish_saved_journals(journal_id);

CREATE INDEX idx_publish_saved_journals_user
ON orbit_publish_saved_journals(user_id, created_at DESC);

CREATE INDEX idx_publish_scimago_metrics_quartile
      ON orbit_publish_scimago_metrics(best_quartile);

CREATE INDEX idx_publish_scimago_metrics_sourceid
      ON orbit_publish_scimago_metrics(scimago_source_id);

CREATE INDEX idx_publish_scimago_metrics_year
      ON orbit_publish_scimago_metrics(year);

CREATE INDEX idx_publish_scopus_discontinued_title
ON orbit_publish_scopus_discontinued(title);

CREATE INDEX idx_publish_scopus_eissn ON orbit_publish_journals(scopus_eissn);

CREATE INDEX idx_publish_scopus_issn ON orbit_publish_journals(scopus_issn);

CREATE INDEX idx_publish_scopus_pending_title
ON orbit_publish_scopus_pending_titles(title);

CREATE UNIQUE INDEX idx_publish_scopus_source_id ON orbit_publish_journals(scopus_source_id);

CREATE INDEX idx_publish_sync_runs_source
ON orbit_publish_sync_runs(source_key, started_at DESC);

CREATE INDEX idx_recurring_memberships_next_charge
ON recurring_memberships(status, auto_renew, next_charge_at);

CREATE INDEX idx_recurring_memberships_user
ON recurring_memberships(user_id);

CREATE INDEX idx_referral_commissions_referred
ON referral_commissions(referred_user_id);

CREATE INDEX idx_referral_commissions_referrer
ON referral_commissions(referrer_id);

CREATE UNIQUE INDEX idx_referral_rate_upgrades_payment_reference_unique
ON referral_rate_upgrades(payment_reference)
WHERE payment_reference IS NOT NULL;

CREATE INDEX idx_referral_rate_upgrades_status
ON referral_rate_upgrades(status);

CREATE INDEX idx_referral_rate_upgrades_user
ON referral_rate_upgrades(user_id);

CREATE INDEX idx_referrals_referrer ON referrals(referrer_id);

CREATE INDEX idx_research_apps_status ON research_expert_applications(status);

CREATE INDEX idx_research_apps_user ON research_expert_applications(user_id);

CREATE INDEX idx_research_orders_expert ON research_orders(expert_user_id);

CREATE INDEX idx_research_orders_payment_method ON research_orders(payment_method);

CREATE INDEX idx_research_orders_status ON research_orders(status);

CREATE INDEX idx_research_orders_student ON research_orders(student_id);

CREATE INDEX idx_research_publications_app ON research_application_publications(application_id);

CREATE INDEX idx_research_requests_expert ON research_requests(expert_user_id);

CREATE INDEX idx_research_requests_student ON research_requests(student_id);

CREATE INDEX idx_sessions_user ON sessions(user_id);

CREATE UNIQUE INDEX idx_subscriptions_apple_transaction
ON subscriptions(apple_transaction_id)
WHERE apple_transaction_id IS NOT NULL;

CREATE INDEX idx_totp_used_steps_time_step
ON totp_used_steps(time_step);

CREATE INDEX idx_totp_used_steps_user
ON totp_used_steps(user_id);

CREATE INDEX idx_user_login_emails_user ON user_login_emails(user_id);

CREATE UNIQUE INDEX idx_users_apple_app_account_token
  ON users(apple_app_account_token)
  WHERE apple_app_account_token IS NOT NULL;

CREATE INDEX idx_video_progress_course ON video_progress(user_id, course_id);

CREATE INDEX idx_video_progress_user_course
      ON video_progress(user_id, course_id, last_seen_at);

CREATE INDEX idx_wallet_tx_user
ON wallet_transactions(user_id);

CREATE INDEX idx_withdrawals_status ON withdrawal_requests(status);

CREATE INDEX idx_withdrawals_user ON withdrawal_requests(user_id);

CREATE UNIQUE INDEX ux_research_reviews_order ON research_reviews(order_id);

CREATE TRIGGER trg_courses_apple_product_id_after_insert
    AFTER INSERT ON courses
    WHEN NEW.apple_product_id IS NULL
      OR trim(NEW.apple_product_id) = ''
    BEGIN
        UPDATE courses
        SET apple_product_id =
            'com.orbitiraq.orbitscientific.course.' ||
            replace(lower(NEW.slug), '-', '.')
        WHERE id = NEW.id;
    END;
