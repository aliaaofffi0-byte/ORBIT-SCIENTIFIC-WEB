// fix74 (third review, minor point): Journal Explorer access paid from Orbit balance lives in ONE
// place. Both routes (POST /api/publish/access/request with paymentMethod=orbit_balance and
// POST /api/content/p2p/pay-publish-access) call this, so they behave the same:
// an account with active access is refused (409 already_active); it is never extended or charged twice.
const db = require('../db/connection');
const { spend, fail } = require('./p2pSpend');

function priceCents() { return Number(process.env.ORBIT_PUBLISH_ACCESS_USD_CENTS || 500); }
function days() { return Number(process.env.ORBIT_PUBLISH_ACCESS_DAYS || 30); }

function activeAccessRow(userId) {
  return db.prepare("SELECT * FROM orbit_publish_access WHERE user_id = ? AND status = 'active' AND datetime(expires_at) > datetime('now') LIMIT 1").get(userId);
}

// Call inside nothing: it opens its own transaction.
function payFromBalance(userId) {
  return db.transaction(() => {
    const cur = activeAccessRow(userId);
    if (cur) { const e = fail(409, 'الوصول مفعل عندك لغاية ' + String(cur.expires_at).slice(0, 10), 'already_active'); e.expiresAt = cur.expires_at; throw e; }
    const price = require('./promo').apply(userId, priceCents()); // fix118: the new-year offer
    const led = spend(userId, price, 'publish-access', { dedupe: 'publish-access' });
    const reqId = Number(db.prepare("INSERT INTO orbit_publish_access_requests (user_id,payment_method,proof_image_url,price_usd_cents,status,reviewed_at,updated_at) VALUES (?,?,?,?,'approved',datetime('now'),datetime('now'))").run(userId, 'orbit_balance', 'orbit-balance:' + led, price).lastInsertRowid);
    const expires = new Date(Date.now() + days() * 86400000).toISOString();
    db.prepare(`INSERT INTO orbit_publish_access(user_id,request_id,status,starts_at,expires_at) VALUES (?,?, 'active', datetime('now'), ?)
      ON CONFLICT(user_id) DO UPDATE SET request_id=excluded.request_id, status='active', starts_at=datetime('now'), expires_at=excluded.expires_at, updated_at=datetime('now')`).run(userId, reqId, expires);
    return { price, requestId: reqId, expiresAt: expires, ledgerId: Number(led) };
  })();
}

module.exports = { payFromBalance, activeAccessRow, priceCents, days };
