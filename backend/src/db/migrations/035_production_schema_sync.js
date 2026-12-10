// 035_production_schema_sync
// C5: tables, columns, indexes and a trigger that exist on the production
// database but were never written as migrations (they were created by hand
// or at runtime). A fresh `npm run migrate` now builds the same schema as
// production. Every step is idempotent, so running it on production adds only
// what is missing (the indexes in H8) and changes nothing else.
'use strict';

const TABLES = [
  "CREATE TABLE IF NOT EXISTS course_reviews(\n  id INTEGER PRIMARY KEY AUTOINCREMENT,\n  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,\n  rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),\n  review_text TEXT,\n  status TEXT NOT NULL DEFAULT 'approved' CHECK(status IN('approved','hidden')),\n  created_at TEXT NOT NULL DEFAULT(datetime('now')),\n  updated_at TEXT NOT NULL DEFAULT(datetime('now')),\n  UNIQUE(user_id,course_id)\n)",
  "CREATE TABLE IF NOT EXISTS expert_conversation_attachments (\n  id INTEGER PRIMARY KEY AUTOINCREMENT,\n\n  conversation_id INTEGER NOT NULL,\n  message_id INTEGER,\n  uploader_user_id INTEGER NOT NULL,\n\n  original_name TEXT NOT NULL,\n  stored_name TEXT NOT NULL,\n  file_path TEXT NOT NULL,\n  mime_type TEXT,\n  file_size INTEGER NOT NULL DEFAULT 0,\n\n  created_at TEXT NOT NULL DEFAULT (datetime('now')),\n\n  FOREIGN KEY(conversation_id)\n    REFERENCES expert_conversations(id)\n    ON DELETE CASCADE,\n\n  FOREIGN KEY(message_id)\n    REFERENCES expert_conversation_messages(id)\n    ON DELETE CASCADE,\n\n  FOREIGN KEY(uploader_user_id)\n    REFERENCES users(id)\n    ON DELETE CASCADE\n)",
  "CREATE TABLE IF NOT EXISTS expert_conversation_messages (\n  id INTEGER PRIMARY KEY AUTOINCREMENT,\n\n  conversation_id INTEGER NOT NULL,\n  sender_user_id INTEGER NOT NULL,\n\n  body TEXT,\n\n  created_at TEXT NOT NULL DEFAULT (datetime('now')),\n\n  FOREIGN KEY(conversation_id)\n    REFERENCES expert_conversations(id)\n    ON DELETE CASCADE,\n\n  FOREIGN KEY(sender_user_id)\n    REFERENCES users(id)\n    ON DELETE CASCADE\n)",
  "CREATE TABLE IF NOT EXISTS expert_conversations (\n  id INTEGER PRIMARY KEY AUTOINCREMENT,\n\n  client_user_id INTEGER NOT NULL,\n  expert_user_id INTEGER NOT NULL,\n  service_id INTEGER,\n\n  subject TEXT,\n  status TEXT NOT NULL DEFAULT 'open',\n\n  created_at TEXT NOT NULL DEFAULT (datetime('now')),\n  updated_at TEXT NOT NULL DEFAULT (datetime('now')),\n\n  FOREIGN KEY(client_user_id) REFERENCES users(id) ON DELETE CASCADE,\n  FOREIGN KEY(expert_user_id) REFERENCES users(id) ON DELETE CASCADE\n)",
  "CREATE TABLE IF NOT EXISTS instructor_articles(\n  id INTEGER PRIMARY KEY AUTOINCREMENT,\n  instructor_id INTEGER NOT NULL REFERENCES instructors(id) ON DELETE CASCADE,\n  title_ar TEXT NOT NULL,title_en TEXT NOT NULL,\n  excerpt_ar TEXT,excerpt_en TEXT,\n  external_link TEXT,cover_image_url TEXT,\n  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN('draft','published')),\n  published_at TEXT,\n  created_at TEXT NOT NULL DEFAULT(datetime('now')),\n  updated_at TEXT NOT NULL DEFAULT(datetime('now'))\n)",
  "CREATE TABLE IF NOT EXISTS instructor_profiles(\n  instructor_id INTEGER PRIMARY KEY REFERENCES instructors(id) ON DELETE CASCADE,\n  profile_slug TEXT UNIQUE,\n  bio_ar TEXT,bio_en TEXT,\n  specialty_ar TEXT,specialty_en TEXT,\n  academic_title_ar TEXT,academic_title_en TEXT,\n  credentials_ar TEXT,credentials_en TEXT,\n  featured_quote_ar TEXT,featured_quote_en TEXT,\n  created_at TEXT NOT NULL DEFAULT(datetime('now')),\n  updated_at TEXT NOT NULL DEFAULT(datetime('now'))\n)",
  "CREATE TABLE IF NOT EXISTS lms_upgrade_history (\n    version TEXT PRIMARY KEY,\n    installed_at TEXT NOT NULL DEFAULT (datetime('now')),\n    details TEXT\n  )",
  "CREATE TABLE IF NOT EXISTS magazine_articles (\n  id INTEGER PRIMARY KEY AUTOINCREMENT,\n\n  issue_id INTEGER NOT NULL\n    REFERENCES magazine_issues(id)\n    ON DELETE CASCADE,\n\n  sort_order INTEGER NOT NULL DEFAULT 0,\n\n  title_ar TEXT NOT NULL,\n  title_en TEXT,\n\n  author_ar TEXT,\n  author_en TEXT,\n\n  summary_ar TEXT,\n  summary_en TEXT,\n\n  category_ar TEXT,\n  category_en TEXT,\n\n  page_from INTEGER,\n  page_to INTEGER,\n\n  created_at TEXT NOT NULL DEFAULT (datetime('now')),\n  updated_at TEXT NOT NULL DEFAULT (datetime('now'))\n)",
  "CREATE TABLE IF NOT EXISTS magazine_issues (\n  id INTEGER PRIMARY KEY AUTOINCREMENT,\n\n  issue_number INTEGER NOT NULL,\n  year INTEGER NOT NULL,\n\n  slug TEXT NOT NULL UNIQUE,\n\n  title_ar TEXT NOT NULL,\n  title_en TEXT,\n\n  subtitle_ar TEXT,\n  subtitle_en TEXT,\n\n  description_ar TEXT,\n  description_en TEXT,\n\n  editor_note_ar TEXT,\n  editor_note_en TEXT,\n\n  category_ar TEXT,\n  category_en TEXT,\n\n  tags TEXT,\n\n  cover_file TEXT,\n  pdf_file TEXT,\n\n  pages_count INTEGER,\n\n  publish_date TEXT,\n\n  status TEXT NOT NULL DEFAULT 'draft'\n    CHECK(status IN (\n      'draft',\n      'published',\n      'archived',\n      'deleted'\n    )),\n\n  featured INTEGER NOT NULL DEFAULT 0\n    CHECK(featured IN (0,1)),\n\n  allow_download INTEGER NOT NULL DEFAULT 1\n    CHECK(allow_download IN (0,1)),\n\n  require_login INTEGER NOT NULL DEFAULT 0\n    CHECK(require_login IN (0,1)),\n\n  views_count INTEGER NOT NULL DEFAULT 0,\n  downloads_count INTEGER NOT NULL DEFAULT 0,\n\n  created_by INTEGER REFERENCES users(id),\n  updated_by INTEGER REFERENCES users(id),\n\n  published_at TEXT,\n  archived_at TEXT,\n\n  created_at TEXT NOT NULL DEFAULT (datetime('now')),\n  updated_at TEXT NOT NULL DEFAULT (datetime('now')),\n\n  UNIQUE(year,issue_number)\n)",
  "CREATE TABLE IF NOT EXISTS orbit_exchange_rates (\n    id INTEGER PRIMARY KEY AUTOINCREMENT,\n    iqd_per_usd REAL NOT NULL,\n    set_by INTEGER,\n    created_at TEXT NOT NULL DEFAULT (datetime('now'))\n  )",
  "CREATE TABLE IF NOT EXISTS orbit_issue_events (\n      id INTEGER PRIMARY KEY AUTOINCREMENT, issue_id INTEGER NOT NULL REFERENCES orbit_issues(id) ON DELETE CASCADE,\n      user_key TEXT, role TEXT, page TEXT, net_type TEXT, online INTEGER, rtt INTEGER, device TEXT, browser TEXT, duration_ms INTEGER, detail_json TEXT,\n      created_at TEXT NOT NULL DEFAULT (datetime('now')))",
  "CREATE TABLE IF NOT EXISTS orbit_issues (\n      id INTEGER PRIMARY KEY AUTOINCREMENT, fingerprint TEXT NOT NULL UNIQUE, kind TEXT NOT NULL, title TEXT NOT NULL, page TEXT,\n      count INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'new', note TEXT,\n      first_seen TEXT NOT NULL DEFAULT (datetime('now')), last_seen TEXT NOT NULL DEFAULT (datetime('now')), resolved_at TEXT, reopened INTEGER NOT NULL DEFAULT 0)",
  "CREATE TABLE IF NOT EXISTS p2p_ads (\n      id INTEGER PRIMARY KEY AUTOINCREMENT, agent_id INTEGER NOT NULL REFERENCES p2p_agents(id),\n      price_iqd INTEGER NOT NULL, min_cents INTEGER NOT NULL, max_cents INTEGER NOT NULL, methods_json TEXT NOT NULL DEFAULT '[]',\n      terms TEXT, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')))",
  "CREATE TABLE IF NOT EXISTS p2p_agents (\n      id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL UNIQUE REFERENCES users(id),\n      display_name TEXT NOT NULL, phone TEXT, city TEXT, note TEXT, methods_json TEXT NOT NULL DEFAULT '[]', id_doc TEXT,\n      status TEXT NOT NULL DEFAULT 'pending', admin_note TEXT,\n      balance_cents INTEGER NOT NULL DEFAULT 0, locked_cents INTEGER NOT NULL DEFAULT 0,\n      created_at TEXT NOT NULL DEFAULT (datetime('now')), approved_at TEXT, updated_at TEXT NOT NULL DEFAULT (datetime('now')))",
  "CREATE TABLE IF NOT EXISTS p2p_balances (user_id INTEGER PRIMARY KEY REFERENCES users(id), balance_cents INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL DEFAULT (datetime('now')))",
  "CREATE TABLE IF NOT EXISTS p2p_ledger (\n      id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, user_id INTEGER, agent_id INTEGER, order_id INTEGER,\n      amount_cents INTEGER NOT NULL, note TEXT, created_by INTEGER, created_at TEXT NOT NULL DEFAULT (datetime('now')))",
  "CREATE TABLE IF NOT EXISTS p2p_messages (\n      id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER NOT NULL REFERENCES p2p_orders(id), sender_id INTEGER, system INTEGER NOT NULL DEFAULT 0,\n      body TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')))",
  "CREATE TABLE IF NOT EXISTS p2p_orders (\n      id INTEGER PRIMARY KEY AUTOINCREMENT, ad_id INTEGER NOT NULL REFERENCES p2p_ads(id), agent_id INTEGER NOT NULL REFERENCES p2p_agents(id),\n      buyer_id INTEGER NOT NULL REFERENCES users(id), usd_cents INTEGER NOT NULL, price_iqd INTEGER NOT NULL, iqd_amount INTEGER NOT NULL,\n      method TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending_payment', pay_deadline TEXT NOT NULL, paid_at TEXT, release_after TEXT,\n      released_at TEXT, cancelled_at TEXT, cancel_reason TEXT, proof_file TEXT, appeal_by INTEGER, appeal_reason TEXT, appeal_at TEXT,\n      resolved_by INTEGER, resolution TEXT, resolution_note TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')))",
  "CREATE TABLE IF NOT EXISTS payment_methods (\n      id INTEGER PRIMARY KEY AUTOINCREMENT,\n      code TEXT NOT NULL UNIQUE,\n      name_ar TEXT NOT NULL,\n      name_en TEXT,\n      instructions_ar TEXT,\n      instructions_en TEXT,\n      account_name TEXT,\n      account_number TEXT,\n      currency TEXT NOT NULL DEFAULT 'IQD',\n      sort_order INTEGER NOT NULL DEFAULT 0,\n      active INTEGER NOT NULL DEFAULT 1 CHECK(active IN(0,1)),\n      archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN(0,1)),\n      created_at TEXT NOT NULL DEFAULT (datetime('now')),\n      updated_at TEXT NOT NULL DEFAULT (datetime('now'))\n    )",
  "CREATE TABLE IF NOT EXISTS payment_proof_hashes (sha256 TEXT PRIMARY KEY, user_id INTEGER, route TEXT, file_name TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')))",
  "CREATE TABLE IF NOT EXISTS research_expert_services (\n      id INTEGER PRIMARY KEY AUTOINCREMENT,\n      expert_id INTEGER NOT NULL,\n      service_id INTEGER NOT NULL,\n      description_ar TEXT,\n      starting_price_iqd INTEGER,\n      estimated_delivery TEXT,\n      revisions_included INTEGER NOT NULL DEFAULT 1,\n      active INTEGER NOT NULL DEFAULT 1,\n      UNIQUE(expert_id, service_id),\n      FOREIGN KEY(expert_id)\n        REFERENCES research_experts(id)\n        ON DELETE CASCADE,\n      FOREIGN KEY(service_id)\n        REFERENCES research_service_catalog(id)\n        ON DELETE RESTRICT\n    )",
  "CREATE TABLE IF NOT EXISTS research_experts (\n      id INTEGER PRIMARY KEY AUTOINCREMENT,\n      user_id INTEGER,\n      application_id INTEGER NOT NULL UNIQUE,\n      public_slug TEXT NOT NULL UNIQUE,\n      display_name TEXT NOT NULL,\n      academic_title TEXT NOT NULL,\n      precise_specialty TEXT NOT NULL,\n      university TEXT,\n      workplace TEXT,\n      bio_ar TEXT NOT NULL,\n      photo_path TEXT,\n      years_experience INTEGER NOT NULL DEFAULT 0,\n      consultation_free INTEGER NOT NULL DEFAULT 1,\n      commission_percent REAL NOT NULL DEFAULT 35,\n      rating_average REAL NOT NULL DEFAULT 0,\n      reviews_count INTEGER NOT NULL DEFAULT 0,\n      completed_orders_count INTEGER NOT NULL DEFAULT 0,\n      active INTEGER NOT NULL DEFAULT 1,\n      accepting_orders INTEGER NOT NULL DEFAULT 1,\n      suspended INTEGER NOT NULL DEFAULT 0,\n      suspension_reason_internal TEXT,\n      created_at TEXT NOT NULL DEFAULT (datetime('now')),\n      updated_at TEXT NOT NULL DEFAULT (datetime('now')),\n      FOREIGN KEY(application_id)\n        REFERENCES research_expert_applications(id)\n        ON DELETE RESTRICT\n    )",
  "CREATE TABLE IF NOT EXISTS research_marketplace_settings (\n      key TEXT PRIMARY KEY,\n      value TEXT NOT NULL,\n      description TEXT,\n      updated_at TEXT NOT NULL DEFAULT (datetime('now'))\n    )",
  "CREATE TABLE IF NOT EXISTS totp_recovery_codes(user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, code_hash TEXT NOT NULL, expires_at TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, sent_at TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS user_login_emails(email TEXT PRIMARY KEY COLLATE NOCASE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at TEXT NOT NULL DEFAULT (datetime('now')))"
];

const COLUMNS = [
  [
    "courses",
    "apple_product_id",
    "\"apple_product_id\" TEXT"
  ],
  [
    "orbit_publish_journals",
    "scopus_source_id",
    "\"scopus_source_id\" TEXT"
  ],
  [
    "orbit_publish_journals",
    "scopus_status",
    "\"scopus_status\" TEXT"
  ],
  [
    "orbit_publish_journals",
    "scopus_coverage",
    "\"scopus_coverage\" TEXT"
  ],
  [
    "orbit_publish_journals",
    "scopus_discontinued",
    "\"scopus_discontinued\" INTEGER NOT NULL DEFAULT 0"
  ],
  [
    "orbit_publish_journals",
    "scopus_languages",
    "\"scopus_languages\" TEXT"
  ],
  [
    "orbit_publish_journals",
    "scopus_medline_source",
    "\"scopus_medline_source\" INTEGER NOT NULL DEFAULT 0"
  ],
  [
    "orbit_publish_journals",
    "scopus_open_access_status",
    "\"scopus_open_access_status\" TEXT"
  ],
  [
    "orbit_publish_journals",
    "scopus_articles_in_press",
    "\"scopus_articles_in_press\" INTEGER NOT NULL DEFAULT 0"
  ],
  [
    "orbit_publish_journals",
    "scopus_source_type",
    "\"scopus_source_type\" TEXT"
  ],
  [
    "orbit_publish_journals",
    "scopus_title_history_note",
    "\"scopus_title_history_note\" TEXT"
  ],
  [
    "orbit_publish_journals",
    "scopus_related_titles_json",
    "\"scopus_related_titles_json\" TEXT"
  ],
  [
    "orbit_publish_journals",
    "scopus_main_publisher",
    "\"scopus_main_publisher\" TEXT"
  ],
  [
    "orbit_publish_journals",
    "scopus_asjc_codes",
    "\"scopus_asjc_codes\" TEXT"
  ],
  [
    "orbit_publish_journals",
    "scopus_top_level_json",
    "\"scopus_top_level_json\" TEXT"
  ],
  [
    "orbit_publish_journals",
    "scopus_subject_areas_json",
    "\"scopus_subject_areas_json\" TEXT"
  ],
  [
    "orbit_publish_journals",
    "scopus_snapshot_date",
    "\"scopus_snapshot_date\" TEXT"
  ],
  [
    "orbit_publish_journals",
    "scopus_final_coverage_year",
    "\"scopus_final_coverage_year\" INTEGER"
  ],
  [
    "orbit_publish_journals",
    "scopus_final_coverage_volume",
    "\"scopus_final_coverage_volume\" TEXT"
  ],
  [
    "orbit_publish_journals",
    "scopus_final_coverage_issue",
    "\"scopus_final_coverage_issue\" TEXT"
  ],
  [
    "orbit_publish_journals",
    "scopus_final_coverage_pages",
    "\"scopus_final_coverage_pages\" TEXT"
  ],
  [
    "orbit_publish_journals",
    "scopus_issn",
    "\"scopus_issn\" TEXT"
  ],
  [
    "orbit_publish_journals",
    "scopus_eissn",
    "\"scopus_eissn\" TEXT"
  ],
  [
    "orbit_publish_journals",
    "crossref_issn",
    "\"crossref_issn\" TEXT"
  ],
  [
    "orbit_publish_journals",
    "crossref_title",
    "\"crossref_title\" TEXT"
  ],
  [
    "orbit_publish_journals",
    "crossref_publisher",
    "\"crossref_publisher\" TEXT"
  ],
  [
    "orbit_publish_journals",
    "crossref_status",
    "\"crossref_status\" TEXT"
  ],
  [
    "orbit_publish_journals",
    "crossref_checked_at",
    "\"crossref_checked_at\" TEXT"
  ],
  [
    "orbit_publish_journals",
    "crossref_last_error",
    "\"crossref_last_error\" TEXT"
  ],
  [
    "orbit_publish_journals",
    "crossref_attempts",
    "\"crossref_attempts\" INTEGER NOT NULL DEFAULT 0"
  ],
  [
    "research_expert_applications",
    "publications_count",
    "\"publications_count\" INTEGER NOT NULL DEFAULT 0"
  ],
  [
    "research_expert_applications",
    "review_notes",
    "\"review_notes\" TEXT"
  ]
];

const INDEXES = [
  "CREATE INDEX IF NOT EXISTS idx_course_modules_course_sort ON course_modules(course_id, sort_order, id)",
  "CREATE INDEX IF NOT EXISTS idx_course_reviews_course ON course_reviews(course_id,status)",
  "CREATE UNIQUE INDEX IF NOT EXISTS idx_courses_apple_product_id\n    ON courses(apple_product_id)\n    WHERE apple_product_id IS NOT NULL\n      AND trim(apple_product_id) <> ''",
  "CREATE INDEX IF NOT EXISTS idx_expert_conversation_attachments_conversation\nON expert_conversation_attachments(conversation_id)",
  "CREATE INDEX IF NOT EXISTS idx_expert_conversation_messages_conversation\nON expert_conversation_messages(conversation_id)",
  "CREATE INDEX IF NOT EXISTS idx_expert_conversations_client\nON expert_conversations(client_user_id)",
  "CREATE INDEX IF NOT EXISTS idx_expert_conversations_expert\nON expert_conversations(expert_user_id)",
  "CREATE INDEX IF NOT EXISTS idx_expert_conversations_status\nON expert_conversations(status)",
  "CREATE INDEX IF NOT EXISTS idx_instructor_articles_instructor ON instructor_articles(instructor_id,status)",
  "CREATE INDEX IF NOT EXISTS idx_instructor_user_links_instructor ON instructor_user_links(instructor_id)",
  "CREATE INDEX IF NOT EXISTS idx_instructor_user_links_user ON instructor_user_links(user_id)",
  "CREATE INDEX IF NOT EXISTS idx_lectures_course_published_order\n      ON lectures(course_id, published, sort_order, id)",
  "CREATE INDEX IF NOT EXISTS idx_lectures_module_sort ON lectures(module_id, sort_order, id)",
  "CREATE INDEX IF NOT EXISTS idx_magazine_articles_issue\nON magazine_articles(issue_id,sort_order,id)",
  "CREATE INDEX IF NOT EXISTS idx_magazine_status\nON magazine_issues(status,publish_date)",
  "CREATE INDEX IF NOT EXISTS idx_magazine_year\nON magazine_issues(year,issue_number)",
  "CREATE INDEX IF NOT EXISTS idx_oie_created ON orbit_issue_events(created_at)",
  "CREATE INDEX IF NOT EXISTS idx_oie_issue ON orbit_issue_events(issue_id, id)",
  "CREATE INDEX IF NOT EXISTS idx_orbit_publish_crossref_status\nON orbit_publish_journals(\n    crossref_status,\n    crossref_checked_at,\n    id\n)",
  "CREATE INDEX IF NOT EXISTS idx_p2p_orders_agent ON p2p_orders(agent_id)",
  "CREATE INDEX IF NOT EXISTS idx_p2p_orders_buyer ON p2p_orders(buyer_id)",
  "CREATE INDEX IF NOT EXISTS idx_publish_scopus_eissn ON orbit_publish_journals(scopus_eissn)",
  "CREATE INDEX IF NOT EXISTS idx_publish_scopus_issn ON orbit_publish_journals(scopus_issn)",
  "CREATE UNIQUE INDEX IF NOT EXISTS idx_publish_scopus_source_id ON orbit_publish_journals(scopus_source_id)",
  "CREATE INDEX IF NOT EXISTS idx_user_login_emails_user ON user_login_emails(user_id)",
  "CREATE INDEX IF NOT EXISTS idx_video_progress_user_course\n      ON video_progress(user_id, course_id, last_seen_at)",
  "CREATE UNIQUE INDEX IF NOT EXISTS ux_research_reviews_order ON research_reviews(order_id)",
  "CREATE INDEX IF NOT EXISTS idx_subscriptions_status ON subscriptions(status)",
  "CREATE INDEX IF NOT EXISTS idx_subscriptions_user ON subscriptions(user_id)",
  "CREATE INDEX IF NOT EXISTS idx_user_memberships_user ON user_memberships(user_id)"
];

const TRIGGERS = [
  "CREATE TRIGGER IF NOT EXISTS trg_courses_apple_product_id_after_insert\n    AFTER INSERT ON courses\n    WHEN NEW.apple_product_id IS NULL\n      OR trim(NEW.apple_product_id) = ''\n    BEGIN\n        UPDATE courses\n        SET apple_product_id =\n            'com.orbitiraq.orbitscientific.course.' ||\n            replace(lower(NEW.slug), '-', '.')\n        WHERE id = NEW.id;\n    END"
];

function hasColumn(db, table, column) {
  return db.prepare(`PRAGMA table_info("${table.replace(/"/g, '""')}")`).all().some((c) => c.name === column);
}
function hasTable(db, table) {
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table);
}

function up(db) {
  for (const sql of TABLES) db.exec(sql);
  for (const [table, column, definition] of COLUMNS) {
    if (hasTable(db, table) && !hasColumn(db, table, column)) db.exec(`ALTER TABLE "${table}" ADD COLUMN ${definition}`);
  }
  for (const sql of INDEXES) db.exec(sql);
  for (const sql of TRIGGERS) db.exec(sql);

  // H8: memberships are looked up by user, status and expiry.
  db.exec('CREATE INDEX IF NOT EXISTS idx_user_memberships_user_status_expires ON user_memberships(user_id, status, expires_at)');
  // H8: at most one active membership per user. Created only when the data
  // already respects it, so the migration never fails on existing rows.
  const dup = db.prepare("SELECT user_id FROM user_memberships WHERE status='active' GROUP BY user_id HAVING COUNT(*) > 1 LIMIT 1").get();
  if (dup) {
    console.warn('[migrate] 035: some users have more than one active membership; unique index not created. Fix the data, then run: CREATE UNIQUE INDEX ux_user_memberships_one_active ON user_memberships(user_id) WHERE status=\'active\'');
  } else {
    db.exec("CREATE UNIQUE INDEX IF NOT EXISTS ux_user_memberships_one_active ON user_memberships(user_id) WHERE status='active'");
  }
}

module.exports = { up };
