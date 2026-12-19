// fix73: take money from a buyer's Orbit (P2P) balance inside the caller's transaction.
// Daily cap (ORBIT_P2P_DAILY_SPEND_CAP_CENTS, default 50000 = $500; 0 = none) and a ledger row.
// fix74 (third review):
//  - opts.cap: a higher cap for one kind of purchase (memberships: ORBIT_P2P_MEMBERSHIP_SPEND_CAP_CENTS,
//    default 100000 = $1000, so the annual Diamond plan can be bought; courses keep $500).
//  - opts.dedupe: a ledger note prefix. The same purchase from the same account inside
//    ORBIT_P2P_DUPLICATE_WINDOW_SECONDS (default 120) is refused with 409, so double clicks,
//    two tabs or a resent request take the money once.
//  - claimKey(): the client's Idempotency-Key; the same key twice is refused with 409.
// Every check runs inside the caller's db.transaction, and better-sqlite3 runs one transaction
// at a time, so two requests can never both pass a check.
const db = require('../db/connection');
function fail(status, message, error) { const e = new Error(message); e.code = status; e.status = status; if (error) e.error = error; return e; }
function balance(userId) { const r = db.prepare('SELECT balance_cents FROM p2p_balances WHERE user_id = ?').get(userId); return r ? r.balance_cents : 0; }
function dailyCap() { return Number(process.env.ORBIT_P2P_DAILY_SPEND_CAP_CENTS || 50000); }
function membershipCap() { return Math.max(dailyCap(), Number(process.env.ORBIT_P2P_MEMBERSHIP_SPEND_CAP_CENTS || 100000)); }
function windowSeconds() { const n = Number(process.env.ORBIT_P2P_DUPLICATE_WINDOW_SECONDS || 120); return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 120; }

function spentToday(userId) {
  return -Number(db.prepare("SELECT COALESCE(SUM(amount_cents),0) s FROM p2p_ledger WHERE kind = 'spend' AND user_id = ? AND created_at >= datetime('now','start of day')").get(userId).s || 0);
}

function assertNotDuplicate(userId, prefix) {
  const w = windowSeconds();
  if (!prefix || w === 0) return;
  const like = String(prefix).replace(/[\\%_]/g, (c) => '\\' + c) + '%';
  const hit = db.prepare("SELECT id FROM p2p_ledger WHERE kind = 'spend' AND user_id = ? AND note LIKE ? ESCAPE '\\' AND created_at >= datetime('now', ?) LIMIT 1").get(userId, like, '-' + w + ' seconds');
  if (hit) throw fail(409, 'هذا الدفع انحسب قبل شوية. حدّث الصفحة وشوف حالة الطلب قبل ما تدفع مرة ثانية.', 'duplicate_request');
}

function spend(userId, price, note, opts = {}) {
  if (process.env.ORBIT_P2P_ENABLED === '0') throw fail(503, 'P2P متوقف مؤقتاً');
  price = Math.round(Number(price));
  if (!Number.isFinite(price) || price < 0) throw fail(400, 'سعر غير صالح');
  assertNotDuplicate(userId, opts.dedupe);
  const cap = opts.cap != null ? Number(opts.cap) : dailyCap();
  if (cap > 0 && spentToday(userId) + price > cap) throw fail(429, 'وصلت الحد اليومي للدفع من الرصيد (' + (cap / 100).toFixed(2) + '$). تكدر تكمل باچر.', 'daily_cap');
  const bal = balance(userId);
  if (bal < price) throw fail(409, 'رصيدك ' + (bal / 100).toFixed(2) + '$ والسعر ' + (price / 100).toFixed(2) + '$. اشحن رصيدك من وكلاء أوربت.', 'insufficient_balance');
  const r = db.prepare("UPDATE p2p_balances SET balance_cents = balance_cents - ?, updated_at = datetime('now') WHERE user_id = ? AND balance_cents >= ?").run(price, userId, price);
  if (r.changes !== 1) throw fail(409, 'رصيدك ما يكفي', 'insufficient_balance');
  return db.prepare('INSERT INTO p2p_ledger (kind, user_id, amount_cents, note, created_by) VALUES (?, ?, ?, ?, ?)').run('spend', userId, -price, note, userId).lastInsertRowid;
}

// The key comes from the Idempotency-Key header (or body.idempotencyKey). No key: nothing to claim
// (the dedupe window above still protects). A malformed key is refused.
function readKey(req) {
  const raw = (req.get && req.get('Idempotency-Key')) || (req.body && req.body.idempotencyKey) || '';
  const k = String(raw).trim();
  if (!k) return null;
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(k)) throw fail(400, 'Idempotency-Key غير صالح', 'bad_idempotency_key');
  return k;
}
function claimKey(userId, key, route) {
  if (!key) return;
  db.prepare("DELETE FROM p2p_payment_keys WHERE created_at < datetime('now','-2 days')").run();
  const r = db.prepare('INSERT OR IGNORE INTO p2p_payment_keys (user_id, idem_key, route) VALUES (?, ?, ?)').run(userId, key, route);
  if (r.changes !== 1) throw fail(409, 'هذا الطلب انرسل قبل. حدّث الصفحة وشوف حالة الطلب.', 'duplicate_request');
}

module.exports = { spend, balance, fail, readKey, claimKey, dailyCap, membershipCap, windowSeconds };
