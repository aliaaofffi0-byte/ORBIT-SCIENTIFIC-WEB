
-- Orbit Research Experts Enterprise — additive migration only.
CREATE TABLE IF NOT EXISTS research_service_catalog (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  description_ar TEXT,
  description_en TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS research_expert_applications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  full_name_ar TEXT NOT NULL,
  full_name_en TEXT,
  profile_photo_file TEXT,
  academic_title TEXT NOT NULL,
  highest_degree TEXT NOT NULL,
  general_specialty TEXT NOT NULL,
  precise_specialty TEXT NOT NULL,
  university TEXT,
  college TEXT,
  department TEXT,
  current_workplace TEXT,
  current_position TEXT,
  country TEXT,
  governorate TEXT,
  phone TEXT NOT NULL,
  whatsapp TEXT,
  email TEXT NOT NULL,
  bio_ar TEXT NOT NULL,
  bio_en TEXT,
  years_experience INTEGER NOT NULL DEFAULT 0,
  languages TEXT,
  orcid_url TEXT,
  google_scholar_url TEXT,
  researchgate_url TEXT,
  scopus_author_id TEXT,
  wos_researcher_id TEXT,
  teaching_experience TEXT,
  supervision_experience TEXT,
  consulting_experience TEXT,
  scientific_committees TEXT,
  cv_file TEXT NOT NULL,
  highest_degree_file TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN (
    'draft','submitted','under_review','needs_information','preliminary_approved',
    'awaiting_activation_payment','activation_payment_review','active','rejected','suspended'
  )),
  verification_score INTEGER NOT NULL DEFAULT 0,
  activation_fee_iqd INTEGER NOT NULL DEFAULT 50000,
  activation_payment_status TEXT NOT NULL DEFAULT 'unavailable' CHECK(activation_payment_status IN (
    'unavailable','awaiting_payment','under_review','verified','rejected'
  )),
  activation_payment_proof TEXT,
  reviewer_notes TEXT,
  reviewed_by INTEGER REFERENCES users(id),
  reviewed_at TEXT,
  activated_at TEXT,
  terms_accepted INTEGER NOT NULL DEFAULT 0,
  truth_declaration_accepted INTEGER NOT NULL DEFAULT 0,
  non_circumvention_accepted INTEGER NOT NULL DEFAULT 0,
  submitted_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_research_apps_user ON research_expert_applications(user_id);
CREATE INDEX IF NOT EXISTS idx_research_apps_status ON research_expert_applications(status);

CREATE TABLE IF NOT EXISTS research_application_services (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  application_id INTEGER NOT NULL REFERENCES research_expert_applications(id) ON DELETE CASCADE,
  service_id INTEGER NOT NULL REFERENCES research_service_catalog(id),
  years_experience INTEGER NOT NULL DEFAULT 0,
  tools_used TEXT,
  completed_project_types TEXT,
  estimated_delivery TEXT,
  starting_price_iqd INTEGER,
  price_after_review INTEGER NOT NULL DEFAULT 0,
  urgent_available INTEGER NOT NULL DEFAULT 0,
  UNIQUE(application_id, service_id)
);

CREATE TABLE IF NOT EXISTS research_application_publications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  application_id INTEGER NOT NULL REFERENCES research_expert_applications(id) ON DELETE CASCADE,
  file_path TEXT NOT NULL,
  original_name TEXT,
  review_status TEXT NOT NULL DEFAULT 'pending',
  reviewer_notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_research_publications_app ON research_application_publications(application_id);

CREATE TABLE IF NOT EXISTS research_application_portfolio (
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

CREATE TABLE IF NOT EXISTS research_expert_profiles (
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

CREATE TABLE IF NOT EXISTS research_consultations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL REFERENCES users(id),
  expert_user_id INTEGER NOT NULL REFERENCES users(id),
  service_id INTEGER REFERENCES research_service_catalog(id),
  subject TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','closed','suspended')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS research_requests (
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
CREATE INDEX IF NOT EXISTS idx_research_requests_student ON research_requests(student_id);
CREATE INDEX IF NOT EXISTS idx_research_requests_expert ON research_requests(expert_user_id);

CREATE TABLE IF NOT EXISTS research_request_files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id INTEGER NOT NULL REFERENCES research_requests(id) ON DELETE CASCADE,
  uploaded_by INTEGER NOT NULL REFERENCES users(id),
  file_path TEXT NOT NULL,
  original_name TEXT,
  mime_type TEXT,
  file_size INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS research_offers (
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

CREATE TABLE IF NOT EXISTS research_orders (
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
);
CREATE INDEX IF NOT EXISTS idx_research_orders_student ON research_orders(student_id);
CREATE INDEX IF NOT EXISTS idx_research_orders_expert ON research_orders(expert_user_id);
CREATE INDEX IF NOT EXISTS idx_research_orders_status ON research_orders(status);

CREATE TABLE IF NOT EXISTS research_messages (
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

CREATE TABLE IF NOT EXISTS research_deliveries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES research_orders(id) ON DELETE CASCADE,
  expert_user_id INTEGER NOT NULL REFERENCES users(id),
  version_number INTEGER NOT NULL DEFAULT 1,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'submitted',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS research_delivery_files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  delivery_id INTEGER NOT NULL REFERENCES research_deliveries(id) ON DELETE CASCADE,
  file_path TEXT NOT NULL,
  original_name TEXT,
  mime_type TEXT,
  file_size INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS research_reviews (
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

CREATE TABLE IF NOT EXISTS research_disputes (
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

CREATE TABLE IF NOT EXISTS research_payouts (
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

CREATE TABLE IF NOT EXISTS research_violations (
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

CREATE TABLE IF NOT EXISTS research_expert_suspensions (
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

CREATE TABLE IF NOT EXISTS research_audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_user_id INTEGER REFERENCES users(id),
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id INTEGER,
  metadata_json TEXT,
  ip_address TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO research_service_catalog(code,name_ar,name_en,description_ar,sort_order) VALUES
('statistics','التحليل الإحصائي SPSS وR','Statistical Analysis','تنظيف البيانات، الاختبارات، الجداول والنتائج',1),
('english-editing','المراجعة والتحرير باللغة الإنجليزية','English Editing','تدقيق وإعادة صياغة أكاديمية',2),
('figures','تصميم الرسوم والأشكال العلمية','Scientific Figures','أشكال عالية الدقة للنشر',3),
('graphical-abstract','تصميم Graphical Abstract','Graphical Abstract','ملخص بصري احترافي',4),
('thesis-formatting','تنسيق رسائل الماجستير والأطاريح','Thesis Formatting','تنسيق كامل حسب دليل الجامعة',5),
('references','تنسيق المراجع','Reference Formatting','APA وVancouver وHarvard وغيرها',6),
('prepublication-review','المراجعة العلمية والفنية قبل النشر','Pre-publication Review','مراجعة البحث ومتطلبات المجلة',7);
