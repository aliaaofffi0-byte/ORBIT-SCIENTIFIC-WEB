// Second review, P2P instant activation: one place that adds up the P2P money so the admin
// can check it every day (route GET /api/content/admin/p2p/reconciliation and the daily e-mail).
// Money only enters P2P through an admin top-up of an agent; it moves agent -> buyer on release
// and leaves when a buyer pays a course. So: top-ups - withdrawals = agents + buyers + spent.
// fix85: the platform also pays money INTO balances (referral commissions, instructor shares, old
// wallet money moved over), and a cash-out order holds a user's balance until it completes, so:
// top-ups - withdrawals + platform payouts = agents + users + spent + held in open cash-outs.
const db = require('../db/connection');

function dayBounds(day) {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(String(day || '')) ? day : new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  return { day: d, from: d + ' 00:00:00', to: d + ' 23:59:59' };
}

function reconcile(day) {
  const b = dayBounds(day);
  const sum = (sql, ...a) => Number((db.prepare(sql).get(...a) || {}).s || 0);
  const kinds = db.prepare('SELECT kind, COUNT(*) n, COALESCE(SUM(amount_cents),0) s FROM p2p_ledger WHERE created_at BETWEEN ? AND ? GROUP BY kind').all(b.from, b.to);
  const fundedIn = sum("SELECT COALESCE(SUM(amount_cents),0) s FROM p2p_ledger WHERE kind IN ('topup','withdraw','referral','instructor_share','wallet_move')");
  const platformPaid = sum("SELECT COALESCE(SUM(amount_cents),0) s FROM p2p_ledger WHERE kind IN ('referral','instructor_share','wallet_move')");
  const cashoutHeld = sum("SELECT COALESCE(SUM(usd_cents),0) s FROM p2p_orders WHERE side = 'buy' AND status IN ('pending_payment','paid','appeal')");
  const agents = sum('SELECT COALESCE(SUM(balance_cents),0) s FROM p2p_agents');
  const buyers = sum('SELECT COALESCE(SUM(balance_cents),0) s FROM p2p_balances');
  const spent = -sum("SELECT COALESCE(SUM(amount_cents),0) s FROM p2p_ledger WHERE kind = 'spend'");
  const activations = db.prepare(`SELECT s.id subscription_id, s.user_id, u.email, c.slug course, s.price_paid_cents, s.reviewed_at
      FROM subscriptions s JOIN users u ON u.id = s.user_id JOIN courses c ON c.id = s.course_id
      WHERE s.purchase_source = 'orbit_balance' AND s.reviewed_at BETWEEN ? AND ? ORDER BY s.id`).all(b.from, b.to);
  // fix74 (third review, minor point): match AMOUNTS, not only counts. Every spend row of the day
  // must point to exactly one activation (its proof is 'orbit-balance:<ledger id>') whose price is
  // the amount taken; anything left over on either side, or a different amount, is listed.
  const spends = db.prepare("SELECT id, user_id, -amount_cents amount_cents, note, created_at FROM p2p_ledger WHERE kind = 'spend' AND created_at BETWEEN ? AND ? ORDER BY id").all(b.from, b.to);
  const linked = (sql) => db.prepare(sql).all().map((r) => ({ ...r, ledger_id: Number(String(r.proof).slice('orbit-balance:'.length)) }));
  const ids = spends.map((r) => r.id);
  const items = [];
  if (ids.length) {
    const lo = Math.min(...ids), hi = Math.max(...ids);
    const inRange = (col) => `${col} LIKE 'orbit-balance:%' AND CAST(substr(${col}, 15) AS INTEGER) BETWEEN ${lo} AND ${hi}`;
    items.push(...linked(`SELECT 'course' kind, s.id ref_id, s.user_id, s.proof_image_url proof, s.price_paid_cents amount_cents, c.slug label FROM subscriptions s JOIN courses c ON c.id = s.course_id WHERE ${inRange('s.proof_image_url')}`));
    items.push(...linked(`SELECT 'membership' kind, um.id ref_id, um.user_id, um.proof_image_url proof,
        COALESCE(um.price_paid_cents, CASE um.billing_cycle WHEN 'annual' THEN COALESCE(t.annual_price_cents, t.monthly_price_cents * 12) ELSE t.monthly_price_cents END) amount_cents, t.code label
      FROM user_memberships um JOIN membership_tiers t ON t.id = um.tier_id WHERE ${inRange('um.proof_image_url')}`));
    items.push(...linked(`SELECT 'publish_access' kind, id ref_id, user_id, proof_image_url proof, price_usd_cents amount_cents, 'journal-explorer' label FROM orbit_publish_access_requests WHERE ${inRange('proof_image_url')}`));
    items.push(...linked(`SELECT 'publish_case' kind, id ref_id, user_id, proof_image_url proof, support_price_usd_cents amount_cents, case_code label FROM orbit_publish_cases WHERE ${inRange('proof_image_url')}`));
  }
  const byLedger = new Map();
  for (const it of items) { if (!byLedger.has(it.ledger_id)) byLedger.set(it.ledger_id, []); byLedger.get(it.ledger_id).push(it); }
  const unmatchedSpends = [], amountMismatches = [], doubleLinked = [];
  let matchedAmount = 0;
  for (const sp of spends) {
    const its = byLedger.get(sp.id) || [];
    if (!its.length) { unmatchedSpends.push(sp); continue; }
    if (its.length > 1) doubleLinked.push({ ledger_id: sp.id, items: its });
    const it = its[0];
    if (Number(it.amount_cents) !== Number(sp.amount_cents) || Number(it.user_id) !== Number(sp.user_id)) amountMismatches.push({ ledger_id: sp.id, ledger_amount_cents: sp.amount_cents, ledger_user_id: sp.user_id, kind: it.kind, ref_id: it.ref_id, item_amount_cents: it.amount_cents, item_user_id: it.user_id });
    else matchedAmount += Number(sp.amount_cents);
  }
  const spentDay = spends.reduce((a, r) => a + Number(r.amount_cents), 0);
  const spendRows = spends.length;
  const otherActivations = items.filter((i) => i.kind !== 'course').length;
  const held = db.prepare("SELECT COUNT(*) n, COALESCE(SUM(amount_paid_cents),0) s FROM p2p_held_commissions WHERE status = 'pending'").get();
  const openAppeals = sum("SELECT COUNT(*) s FROM p2p_orders WHERE status = 'appeal'");
  const difference = fundedIn - (agents + buyers + spent + cashoutHeld);
  return {
    day: b.day, by_kind: kinds, instant_activations: activations,
    totals: { funded_in_cents: fundedIn, agents_balance_cents: agents, buyers_balance_cents: buyers, spent_on_courses_cents: spent, platform_paid_cents: platformPaid, cashout_held_cents: cashoutHeld, difference_cents: difference },
    balanced: difference === 0 && unmatchedSpends.length === 0 && amountMismatches.length === 0 && doubleLinked.length === 0 && matchedAmount === spentDay,
    other_balance_activations: otherActivations,
    spend_entries: spendRows, spent_today_cents: spentDay, matched_amount_cents: matchedAmount,
    unmatched_spends: unmatchedSpends, amount_mismatches: amountMismatches, double_linked: doubleLinked, held_commissions_pending: held.n, held_commissions_amount_cents: held.s, open_appeals: openAppeals,
  };
}

module.exports = { reconcile, dayBounds };
