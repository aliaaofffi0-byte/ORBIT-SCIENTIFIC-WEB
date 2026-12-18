// fix73: take money from a buyer's Orbit (P2P) balance inside the caller's transaction.
// Daily cap (ORBIT_P2P_DAILY_SPEND_CAP_CENTS, default 50000 = $500; 0 = none) and a ledger row.
const db = require('../db/connection');
function fail(status, message) { const e = new Error(message); e.code = status; e.status = status; return e; }
function balance(userId) { const r = db.prepare('SELECT balance_cents FROM p2p_balances WHERE user_id = ?').get(userId); return r ? r.balance_cents : 0; }
function spend(userId, price, note) {
  if (process.env.ORBIT_P2P_ENABLED === '0') throw fail(503, 'P2P متوقف مؤقتاً');
  const cap = Number(process.env.ORBIT_P2P_DAILY_SPEND_CAP_CENTS || 50000);
  if (cap > 0) {
    const spentToday = -Number(db.prepare("SELECT COALESCE(SUM(amount_cents),0) s FROM p2p_ledger WHERE kind = 'spend' AND user_id = ? AND created_at >= datetime('now','start of day')").get(userId).s || 0);
    if (spentToday + price > cap) throw fail(429, 'وصلت الحد اليومي للدفع من الرصيد (' + (cap / 100).toFixed(2) + '$). تكدر تكمل باچر.');
  }
  const bal = balance(userId);
  if (bal < price) throw fail(409, 'رصيدك ' + (bal / 100).toFixed(2) + '$ والسعر ' + (price / 100).toFixed(2) + '$. اشحن رصيدك من وكلاء أوربت.');
  const r = db.prepare("UPDATE p2p_balances SET balance_cents = balance_cents - ?, updated_at = datetime('now') WHERE user_id = ? AND balance_cents >= ?").run(price, userId, price);
  if (r.changes !== 1) throw fail(409, 'رصيدك ما يكفي');
  return db.prepare('INSERT INTO p2p_ledger (kind, user_id, amount_cents, note, created_by) VALUES (?, ?, ?, ?, ?)').run('spend', userId, -price, note, userId).lastInsertRowid;
}
module.exports = { spend, balance, fail };
