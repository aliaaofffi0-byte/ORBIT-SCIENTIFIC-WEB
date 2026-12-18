// Second review, P2P instant activation: one place that adds up the P2P money so the admin
// can check it every day (route GET /api/content/admin/p2p/reconciliation and the daily e-mail).
// Money only enters P2P through an admin top-up of an agent; it moves agent -> buyer on release
// and leaves when a buyer pays a course. So: top-ups - withdrawals = agents + buyers + spent.
const db = require('../db/connection');

function dayBounds(day) {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(String(day || '')) ? day : new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  return { day: d, from: d + ' 00:00:00', to: d + ' 23:59:59' };
}

function reconcile(day) {
  const b = dayBounds(day);
  const sum = (sql, ...a) => Number((db.prepare(sql).get(...a) || {}).s || 0);
  const kinds = db.prepare('SELECT kind, COUNT(*) n, COALESCE(SUM(amount_cents),0) s FROM p2p_ledger WHERE created_at BETWEEN ? AND ? GROUP BY kind').all(b.from, b.to);
  const fundedIn = sum("SELECT COALESCE(SUM(amount_cents),0) s FROM p2p_ledger WHERE kind IN ('topup','withdraw')");
  const agents = sum('SELECT COALESCE(SUM(balance_cents),0) s FROM p2p_agents');
  const buyers = sum('SELECT COALESCE(SUM(balance_cents),0) s FROM p2p_balances');
  const spent = -sum("SELECT COALESCE(SUM(amount_cents),0) s FROM p2p_ledger WHERE kind = 'spend'");
  const activations = db.prepare(`SELECT s.id subscription_id, s.user_id, u.email, c.slug course, s.price_paid_cents, s.reviewed_at
      FROM subscriptions s JOIN users u ON u.id = s.user_id JOIN courses c ON c.id = s.course_id
      WHERE s.purchase_source = 'orbit_balance' AND s.reviewed_at BETWEEN ? AND ? ORDER BY s.id`).all(b.from, b.to);
  const spendRows = sum("SELECT COUNT(*) s FROM p2p_ledger WHERE kind = 'spend' AND created_at BETWEEN ? AND ?", b.from, b.to);
  // fix73: memberships and publishing access can be paid from balance too
  const otherActivations = sum("SELECT COUNT(*) s FROM user_memberships WHERE proof_image_url LIKE 'orbit-balance:%' AND reviewed_at BETWEEN ? AND ?", b.from, b.to)
    + sum("SELECT COUNT(*) s FROM orbit_publish_access_requests WHERE proof_image_url LIKE 'orbit-balance:%' AND reviewed_at BETWEEN ? AND ?", b.from, b.to)
    + sum("SELECT COUNT(*) s FROM orbit_publish_cases WHERE proof_image_url LIKE 'orbit-balance:%' AND created_at BETWEEN ? AND ?", b.from, b.to);
  const held = db.prepare("SELECT COUNT(*) n, COALESCE(SUM(amount_paid_cents),0) s FROM p2p_held_commissions WHERE status = 'pending'").get();
  const openAppeals = sum("SELECT COUNT(*) s FROM p2p_orders WHERE status = 'appeal'");
  const difference = fundedIn - (agents + buyers + spent);
  return {
    day: b.day, by_kind: kinds, instant_activations: activations,
    totals: { funded_in_cents: fundedIn, agents_balance_cents: agents, buyers_balance_cents: buyers, spent_on_courses_cents: spent, difference_cents: difference },
    balanced: difference === 0 && spendRows === activations.length + otherActivations, other_balance_activations: otherActivations,
    spend_entries: spendRows, held_commissions_pending: held.n, held_commissions_amount_cents: held.s, open_appeals: openAppeals,
  };
}

module.exports = { reconcile, dayBounds };
