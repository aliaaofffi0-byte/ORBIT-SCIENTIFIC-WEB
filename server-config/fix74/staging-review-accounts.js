// fix74 (third review, part 4): three review accounts on STAGING only (student with balance, P2P agent
// with balance and an ad, admin). Run from the staging backend folder: node staging-review-accounts.js
// Passwords are random, written only to /root/orbit-staging-review-accounts.txt (root, 600), never printed.
const path = require('path'); const fs = require('fs'); const crypto = require('crypto');
const SB = process.cwd();
if (!/orbit-staging/.test(SB)) { console.error('refusing: not the staging folder'); process.exit(1); }
const Database = require(path.join(SB, 'node_modules', 'better-sqlite3'));
const bcrypt = require(path.join(SB, 'node_modules', 'bcryptjs'));
const db = new Database(path.join(SB, 'data', 'orbit.db'));
db.pragma('foreign_keys = ON');
const pw = () => crypto.randomBytes(12).toString('base64').replace(/[^A-Za-z0-9]/g, '').slice(0, 14) + '-Rv7';
const cols = (t) => db.prepare(`PRAGMA table_info("${t}")`).all().map((c) => c.name);
const ucols = cols('users');
const out = [];
const accounts = [
  { key: 'student', email: 'review.student@orbitiraq.test', role: 'user', first: 'طالب', last: 'تجريبي' },
  { key: 'agent', email: 'review.agent@orbitiraq.test', role: 'user', first: 'وكيل', last: 'تجريبي' },
  { key: 'admin', email: 'review.admin@orbitiraq.test', role: 'admin', first: 'أدمن', last: 'تجريبي' },
];
const ids = {};
db.transaction(() => {
  for (const a of accounts) {
    const p = pw(); const h = bcrypt.hashSync(p, 12);
    const ex = db.prepare('SELECT id FROM users WHERE email = ?').get(a.email);
    if (ex) { db.prepare("UPDATE users SET password_hash = ?, role = ?, status = 'active', email_verified = 1, updated_at = datetime('now') WHERE id = ?").run(h, a.role, ex.id); ids[a.key] = ex.id; }
    else {
      const v = { email: a.email, password_hash: h, first_name: a.first, last_name: a.last, role: a.role, status: 'active', locale: 'ar', email_verified: 1 };
      const k = Object.keys(v).filter((x) => ucols.includes(x));
      ids[a.key] = Number(db.prepare(`INSERT INTO users (${k.join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => v[x])).lastInsertRowid);
    }
    out.push(`${a.key.padEnd(8)} ${a.email}   ${p}`);
  }
  // Agent: funded by the platform with $1000 (ledger 'topup'), $300 already sold to the student
  // (ledger 'release'), so the daily reconciliation on staging stays balanced.
  let ag = db.prepare('SELECT * FROM p2p_agents WHERE user_id = ?').get(ids.agent);
  const methods = JSON.stringify([{ type: 'zaincash', account: '07700000000 (تجريبي)', holder: 'وكيل تجريبي' }]);
  if (!ag) {
    const agentId = Number(db.prepare("INSERT INTO p2p_agents (user_id, display_name, phone, city, methods_json, status, balance_cents, locked_cents, approved_at) VALUES (?, 'وكيل المراجعة', '07700000000', 'بغداد', ?, 'active', 0, 0, datetime('now'))").run(ids.agent, methods).lastInsertRowid);
    db.prepare("INSERT INTO p2p_ledger (kind, agent_id, amount_cents, note, created_by) VALUES ('topup', ?, 100000, 'staging review account', ?)").run(agentId, ids.admin);
    db.prepare('UPDATE p2p_agents SET balance_cents = balance_cents + 100000 WHERE id = ?').run(agentId);
    db.prepare("UPDATE p2p_agents SET balance_cents = balance_cents - 30000 WHERE id = ?").run(agentId);
    db.prepare('INSERT INTO p2p_balances (user_id, balance_cents) VALUES (?, 30000) ON CONFLICT(user_id) DO UPDATE SET balance_cents = balance_cents + 30000').run(ids.student);
    db.prepare("INSERT INTO p2p_ledger (kind, user_id, agent_id, amount_cents, note, created_by) VALUES ('release', ?, ?, 30000, 'staging review account', ?)").run(ids.student, agentId, ids.admin);
    db.prepare("INSERT INTO p2p_ads (agent_id, price_iqd, min_cents, max_cents, methods_json, terms, active) VALUES (?, 1500, 100, 30000, ?, 'حساب تجريبي على staging', 1)").run(agentId, JSON.stringify(['zaincash']));
    ag = { id: agentId };
  } else db.prepare("UPDATE p2p_agents SET status = 'active' WHERE id = ?").run(ag.id);
})();
const s = db.prepare('SELECT balance_cents FROM p2p_balances WHERE user_id = ?').get(ids.student);
const a = db.prepare('SELECT balance_cents FROM p2p_agents WHERE user_id = ?').get(ids.agent);
const txt = ['Orbit STAGING review accounts — ' + new Date().toISOString(),
  'site:      https://staging.orbitiraq.com', 'dashboard: https://staging-dashboard.orbitiraq.com (admin: 2FA is set up at first sign-in)', '', ...out, '',
  'student balance: $' + ((s ? s.balance_cents : 0) / 100).toFixed(2) + ' | agent balance: $' + ((a ? a.balance_cents : 0) / 100).toFixed(2),
  'Emails on staging do not leave the server.'].join('\n') + '\n';
fs.writeFileSync('/root/orbit-staging-review-accounts.txt', txt, { mode: 0o600 });
console.log('  PASS staging review accounts ready (student $' + ((s ? s.balance_cents : 0) / 100).toFixed(2) + ', agent $' + ((a ? a.balance_cents : 0) / 100).toFixed(2) + ', admin). Passwords saved in /root/orbit-staging-review-accounts.txt (not printed).');
