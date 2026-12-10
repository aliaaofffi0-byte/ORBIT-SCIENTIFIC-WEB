const db = require('../db/connection');
const { logAction } = require('./audit');

function makeError(code, message) {
  const error = new Error(message || code);
  error.code = code;
  return error;
}

function getWalletSummary(userId) {
  const balance = db.prepare(
    'SELECT balance_cents FROM wallet_balances WHERE user_id = ?'
  ).get(userId);

  const pending = db.prepare(`
    SELECT COALESCE(SUM(amount_cents), 0) AS total
    FROM withdrawal_requests
    WHERE user_id = ? AND status = 'pending'
  `).get(userId);

  const currentCents = Number(balance?.balance_cents || 0);
  const pendingCents = Number(pending?.total || 0);

  return {
    currentCents,
    pendingCents,
    availableCents: Math.max(0, currentCents - pendingCents)
  };
}

function requestWithdrawal(userId, amountCents, payoutMethod, payoutDetails) {
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
    throw makeError('INVALID', 'invalid_amount');
  }

  if (
    !['bank_transfer', 'zaincash', 'mastercard'].includes(payoutMethod) ||
    typeof payoutDetails !== 'string' ||
    !payoutDetails.trim()
  ) {
    throw makeError('INVALID', 'invalid_payout_details');
  }

  const create = db.transaction(() => {
    const balance = db.prepare(`
      SELECT balance_cents
      FROM wallet_balances
      WHERE user_id = ?
    `).get(userId);

    const pending = db.prepare(`
      SELECT COALESCE(SUM(amount_cents), 0) AS total
      FROM withdrawal_requests
      WHERE user_id = ? AND status = 'pending'
    `).get(userId);

    const available =
      Number(balance?.balance_cents || 0) -
      Number(pending?.total || 0);

    if (amountCents > available) {
      throw makeError('INSUFFICIENT', 'insufficient_funds');
    }

    const result = db.prepare(`
      INSERT INTO withdrawal_requests
        (user_id, amount_cents, payout_method, payout_details)
      VALUES (?, ?, ?, ?)
    `).run(userId, amountCents, payoutMethod, payoutDetails.trim());

    return Number(result.lastInsertRowid);
  }).immediate();

  logAction({
    actorId: userId,
    action: 'withdrawal_requested',
    targetType: 'withdrawal_request',
    targetId: create,
    meta: { amountCents }
  });

  return db.prepare(
    'SELECT * FROM withdrawal_requests WHERE id = ?'
  ).get(create);
}

function completeWithdrawal(withdrawalId, adminId) {
  const result = db.transaction(() => {
    const withdrawal = db.prepare(`
      SELECT *
      FROM withdrawal_requests
      WHERE id = ? AND status = 'pending'
    `).get(withdrawalId);

    if (!withdrawal) {
      const exists = db.prepare(
        'SELECT id FROM withdrawal_requests WHERE id = ?'
      ).get(withdrawalId);

      throw makeError(exists ? 'INVALID_STATE' : 'NOT_FOUND');
    }

    const debit = db.prepare(`
      UPDATE wallet_balances
      SET balance_cents = balance_cents - ?,
          updated_at = datetime('now')
      WHERE user_id = ?
        AND balance_cents >= ?
    `).run(
      withdrawal.amount_cents,
      withdrawal.user_id,
      withdrawal.amount_cents
    );

    if (debit.changes !== 1) {
      throw makeError('INSUFFICIENT', 'insufficient_funds');
    }

    const marked = db.prepare(`
      UPDATE withdrawal_requests
      SET status = 'completed',
          reviewed_by = ?,
          reviewed_at = datetime('now')
      WHERE id = ? AND status = 'pending'
    `).run(adminId, withdrawalId);

    if (marked.changes !== 1) {
      throw makeError('INVALID_STATE');
    }

    db.prepare(`
      INSERT INTO wallet_transactions
        (user_id, type, amount_cents, source_type, source_id, description)
      VALUES (?, 'debit', ?, 'redeem_on_purchase', ?, 'سحب أموال مكتمل')
    `).run(
      withdrawal.user_id,
      withdrawal.amount_cents,
      withdrawalId
    );

    return withdrawal;
  }).immediate();

  logAction({
    actorId: adminId,
    action: 'withdrawal_completed',
    targetType: 'withdrawal_request',
    targetId: withdrawalId,
    meta: {
      amountCents: result.amount_cents,
      userId: result.user_id
    }
  });

  return db.prepare(
    'SELECT * FROM withdrawal_requests WHERE id = ?'
  ).get(withdrawalId);
}

function rejectWithdrawal(withdrawalId, adminId, reason) {
  const result = db.transaction(() => {
    const update = db.prepare(`
      UPDATE withdrawal_requests
      SET status = 'rejected',
          reviewed_by = ?,
          reviewed_at = datetime('now'),
          rejection_reason = ?
      WHERE id = ? AND status = 'pending'
    `).run(adminId, reason || null, withdrawalId);

    if (update.changes !== 1) {
      const exists = db.prepare(
        'SELECT id FROM withdrawal_requests WHERE id = ?'
      ).get(withdrawalId);

      throw makeError(exists ? 'INVALID_STATE' : 'NOT_FOUND');
    }
  }).immediate();

  logAction({
    actorId: adminId,
    action: 'withdrawal_rejected',
    targetType: 'withdrawal_request',
    targetId: withdrawalId,
    meta: { reason: reason || null }
  });

  return db.prepare(
    'SELECT * FROM withdrawal_requests WHERE id = ?'
  ).get(withdrawalId);
}

module.exports = {
  getWalletSummary,
  requestWithdrawal,
  completeWithdrawal,
  rejectWithdrawal
};
