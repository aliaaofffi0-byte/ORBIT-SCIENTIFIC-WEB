'use strict';
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const DBP = process.env.DATABASE_PATH || path.join(__dirname, '..', '..', 'data', 'research-experts.db');

const SCHEMA_SQL = String.raw`
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,role TEXT NOT NULL CHECK(role IN('admin','support','expert','student')),name TEXT NOT NULL,email TEXT UNIQUE NOT NULL,password_hash TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'active',created_at TEXT DEFAULT(datetime('now')));
CREATE TABLE IF NOT EXISTS services(id INTEGER PRIMARY KEY,slug TEXT UNIQUE NOT NULL,name_ar TEXT NOT NULL,name_en TEXT NOT NULL,description_ar TEXT,active INTEGER DEFAULT 1,sort_order INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS expert_applications(id INTEGER PRIMARY KEY,user_id INTEGER UNIQUE NOT NULL REFERENCES users(id),status TEXT DEFAULT 'draft',full_name_ar TEXT,full_name_en TEXT,phone TEXT,whatsapp TEXT,country TEXT,governorate TEXT,professional_bio TEXT,languages TEXT,academic_title TEXT,highest_degree TEXT,graduation_year TEXT,university TEXT,college TEXT,department TEXT,general_specialty TEXT,precise_specialty TEXT,employer TEXT,current_position TEXT,years_experience INTEGER DEFAULT 0,orcid TEXT,google_scholar TEXT,researchgate TEXT,scopus_author_id TEXT,wos_researcher_id TEXT,teaching_experience TEXT,supervision_experience TEXT,consulting_experience TEXT,committees TEXT,internal_score INTEGER DEFAULT 0,reviewer_notes TEXT,submitted_at TEXT,preliminary_approved_at TEXT,activated_at TEXT,created_at TEXT DEFAULT(datetime('now')),updated_at TEXT DEFAULT(datetime('now')));
CREATE TABLE IF NOT EXISTS expert_application_services(application_id INTEGER REFERENCES expert_applications(id) ON DELETE CASCADE,service_id INTEGER REFERENCES services(id),years_experience INTEGER DEFAULT 0,software TEXT,project_types TEXT,turnaround TEXT,urgent INTEGER DEFAULT 0,pricing_mode TEXT DEFAULT 'review',starting_price_iqd INTEGER,PRIMARY KEY(application_id,service_id));
CREATE TABLE IF NOT EXISTS files(id INTEGER PRIMARY KEY,owner_user_id INTEGER NOT NULL REFERENCES users(id),application_id INTEGER REFERENCES expert_applications(id) ON DELETE CASCADE,request_id INTEGER,order_id INTEGER,dispute_id INTEGER,category TEXT NOT NULL,original_name TEXT NOT NULL,stored_name TEXT UNIQUE NOT NULL,mime TEXT NOT NULL,size INTEGER NOT NULL,public_allowed INTEGER DEFAULT 0,review_status TEXT DEFAULT 'pending',created_at TEXT DEFAULT(datetime('now')));
CREATE TABLE IF NOT EXISTS accreditation_payments(id INTEGER PRIMARY KEY,application_id INTEGER UNIQUE NOT NULL REFERENCES expert_applications(id),amount_iqd INTEGER NOT NULL,status TEXT DEFAULT 'not_available',proof_file_id INTEGER REFERENCES files(id),verified_by INTEGER,verified_at TEXT,notes TEXT,created_at TEXT DEFAULT(datetime('now')));
CREATE TABLE IF NOT EXISTS expert_profiles(id INTEGER PRIMARY KEY,user_id INTEGER UNIQUE NOT NULL REFERENCES users(id),application_id INTEGER UNIQUE NOT NULL REFERENCES expert_applications(id),slug TEXT UNIQUE NOT NULL,active INTEGER DEFAULT 0,rating REAL DEFAULT 0,completed_orders INTEGER DEFAULT 0,avg_response_minutes INTEGER,suspended_at TEXT,suspension_reason TEXT,created_at TEXT DEFAULT(datetime('now')));
CREATE TABLE IF NOT EXISTS consultations(id INTEGER PRIMARY KEY,student_id INTEGER NOT NULL,expert_id INTEGER NOT NULL,service_id INTEGER,title TEXT NOT NULL,status TEXT DEFAULT 'open',created_at TEXT DEFAULT(datetime('now')));
CREATE TABLE IF NOT EXISTS service_requests(id INTEGER PRIMARY KEY,student_id INTEGER NOT NULL REFERENCES users(id),expert_id INTEGER NOT NULL REFERENCES users(id),service_id INTEGER NOT NULL REFERENCES services(id),title TEXT NOT NULL,description TEXT NOT NULL,deadline TEXT,expected_budget_iqd INTEGER,confidentiality_notes TEXT,status TEXT DEFAULT 'submitted',created_at TEXT DEFAULT(datetime('now')),updated_at TEXT DEFAULT(datetime('now')));
CREATE TABLE IF NOT EXISTS offers(id INTEGER PRIMARY KEY,request_id INTEGER NOT NULL REFERENCES service_requests(id),expert_id INTEGER NOT NULL REFERENCES users(id),scope TEXT NOT NULL,total_iqd INTEGER NOT NULL,duration_days INTEGER NOT NULL,free_revisions INTEGER DEFAULT 1,deliverables TEXT NOT NULL,status TEXT DEFAULT 'sent',created_at TEXT DEFAULT(datetime('now')));
CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY,request_id INTEGER UNIQUE NOT NULL REFERENCES service_requests(id),offer_id INTEGER UNIQUE NOT NULL REFERENCES offers(id),student_id INTEGER NOT NULL,expert_id INTEGER NOT NULL,gross_iqd INTEGER NOT NULL,commission_percent REAL NOT NULL,orbit_iqd INTEGER NOT NULL,expert_iqd INTEGER NOT NULL,status TEXT DEFAULT 'awaiting_payment',payment_proof_file_id INTEGER,payment_verified_by INTEGER,payment_verified_at TEXT,submitted_at TEXT,approved_at TEXT,objection_deadline TEXT,created_at TEXT DEFAULT(datetime('now')),updated_at TEXT DEFAULT(datetime('now')));
CREATE TABLE IF NOT EXISTS order_messages(id INTEGER PRIMARY KEY,order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,sender_id INTEGER NOT NULL,sender_role TEXT NOT NULL,message TEXT NOT NULL,blocked INTEGER DEFAULT 0,block_reasons TEXT,created_at TEXT DEFAULT(datetime('now')));
CREATE TABLE IF NOT EXISTS deliveries(id INTEGER PRIMARY KEY,order_id INTEGER NOT NULL REFERENCES orders(id),expert_id INTEGER NOT NULL,notes TEXT,version_no INTEGER DEFAULT 1,status TEXT DEFAULT 'submitted',created_at TEXT DEFAULT(datetime('now')));
CREATE TABLE IF NOT EXISTS disputes(id INTEGER PRIMARY KEY,order_id INTEGER UNIQUE NOT NULL,opened_by INTEGER NOT NULL,reason TEXT NOT NULL,status TEXT DEFAULT 'open',resolution TEXT,resolved_by INTEGER,resolved_at TEXT,created_at TEXT DEFAULT(datetime('now')));
CREATE TABLE IF NOT EXISTS reviews(id INTEGER PRIMARY KEY,order_id INTEGER UNIQUE NOT NULL,student_id INTEGER NOT NULL,expert_id INTEGER NOT NULL,quality INTEGER,timeliness INTEGER,communication INTEGER,match_score INTEGER,comment TEXT,created_at TEXT DEFAULT(datetime('now')));
CREATE TABLE IF NOT EXISTS payouts(id INTEGER PRIMARY KEY,order_id INTEGER UNIQUE NOT NULL,expert_id INTEGER NOT NULL,amount_iqd INTEGER NOT NULL,status TEXT DEFAULT 'pending',reference TEXT,processed_by INTEGER,processed_at TEXT,created_at TEXT DEFAULT(datetime('now')));
CREATE TABLE IF NOT EXISTS violations(id INTEGER PRIMARY KEY,user_id INTEGER NOT NULL,order_id INTEGER,message_snapshot TEXT NOT NULL,reasons TEXT NOT NULL,status TEXT DEFAULT 'open',reviewed_by INTEGER,review_notes TEXT,reviewed_at TEXT,created_at TEXT DEFAULT(datetime('now')));
CREATE TABLE IF NOT EXISTS audit_logs(id INTEGER PRIMARY KEY,actor_id INTEGER,action TEXT NOT NULL,entity_type TEXT NOT NULL,entity_id INTEGER,metadata TEXT,ip TEXT,created_at TEXT DEFAULT(datetime('now')));
`;

function initializeSchema() {
  fs.mkdirSync(path.dirname(DBP), { recursive: true });
  const db = new Database(DBP);
  try {
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    db.exec(SCHEMA_SQL);
    console.log(`[db:init] schema ready: ${DBP}`);
  } finally {
    db.close();
  }
}

if (require.main === module) {
  initializeSchema();
}

module.exports = { initializeSchema, SCHEMA_SQL };
