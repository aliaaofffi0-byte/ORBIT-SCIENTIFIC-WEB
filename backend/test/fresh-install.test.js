// Review (2nd check): a database built ONLY from migrations (fresh install) must accept manual P2P payments.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { execFileSync } = require('node:child_process');
const Database = require('better-sqlite3');
const ROOT = path.resolve(__dirname, '..');

test('Fresh install: migrations alone accept a manual P2P payment for a course and a membership', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-fresh-')), 'orbit.db');
  execFileSync(process.execPath, ['src/db/migrate.js'], { cwd: ROOT, env: { ...process.env, DB_PATH: file }, stdio: 'ignore' });
  const db = new Database(file);
  for (const t of ['subscriptions', 'user_memberships']) {
    const sql = db.prepare('SELECT sql FROM sqlite_master WHERE name=?').get(t).sql;
    assert.doesNotMatch(sql, /mastercard|zaincash/i, `${t} still limits payment_method`);
  }
  db.prepare("INSERT INTO payment_methods(code,name_ar,active) VALUES('p2p_binance','بايننس P2P',1)").run();
  const uid = db.prepare("INSERT INTO users(email,password_hash,first_name,last_name,email_verified) VALUES('s@t.test','x','s','t',1)").run().lastInsertRowid;
  const tierCols = db.prepare('PRAGMA table_info(membership_tiers)').all().map((c) => c.name);
  const tier = db.prepare(`INSERT INTO membership_tiers(code,name_ar,name_en,monthly_price_cents${tierCols.includes('sort_order') ? ',sort_order' : ''}) VALUES('gold','ذهبي','Gold',1000${tierCols.includes('sort_order') ? ',1' : ''})`).run().lastInsertRowid;
  const cCols = db.prepare('PRAGMA table_info(courses)').all();
  const vals = {}; for (const c of cCols) if (c.notnull && c.dflt_value === null && !c.pk) vals[c.name] = /INT|REAL|NUM/i.test(c.type) ? 0 : 'x';
  const k = Object.keys(vals);
  const course = db.prepare(`INSERT INTO courses(${k.join(',')}) VALUES(${k.map(() => '?').join(',')})`).run(...k.map((x) => vals[x])).lastInsertRowid;
  // the same statements the routes run (routes/subscriptions.js, routes/membership.js)
  db.prepare("INSERT INTO subscriptions (user_id, course_id, status, payment_method, proof_image_url, price_paid_cents, discount_percent_applied) VALUES (?, ?, 'pending', ?, ?, ?, ?)").run(uid, course, 'p2p_binance', '/uploads/proofs/a.png', 1000, 0);
  db.prepare("INSERT INTO user_memberships (user_id, tier_id, status, payment_method, billing_cycle, proof_image_url) VALUES (?, ?, 'pending', ?, ?, ?)").run(uid, tier, 'p2p_binance', 'monthly', '/uploads/proofs/b.png');
  assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');
  db.close();
});
