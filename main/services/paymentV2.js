const crypto = require('crypto');
const db = require('../db/connection');

function makeReference(prefix = 'orbit') {
  return `${prefix}-${crypto.randomUUID()}`;
}

function createTransaction({
  userId,
  purposeType,
  purposeId = null,
  provider,
  paymentMethod,
  amountCents,
  currency = 'IQD',
  metadata = null
}) {
  const externalReference =
    makeReference(purposeType);

  const result = db.prepare(`
    INSERT INTO payment_transactions (
      user_id,
      purpose_type,
      purpose_id,
      provider,
      payment_method,
      external_reference,
      amount_cents,
      currency,
      status,
      metadata_json
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)
  `).run(
    userId,
    purposeType,
    purposeId,
    provider,
    paymentMethod,
    externalReference,
    amountCents,
    currency,
    metadata
      ? JSON.stringify(metadata)
      : null
  );

  return db.prepare(`
    SELECT *
    FROM payment_transactions
    WHERE id = ?
  `).get(result.lastInsertRowid);
}

function markPaid({
  transactionId,
  gatewayTransactionId = null
}) {
  const current = db.prepare(`
    SELECT *
    FROM payment_transactions
    WHERE id = ?
  `).get(transactionId);

  if (!current) {
    const error = new Error('PAYMENT_TRANSACTION_NOT_FOUND');
    error.code = 'PAYMENT_TRANSACTION_NOT_FOUND';
    throw error;
  }

  if (current.status === 'paid') {
    if (
      gatewayTransactionId &&
      current.gateway_transaction_id &&
      String(current.gateway_transaction_id) !== String(gatewayTransactionId)
    ) {
      const error = new Error('PAID_TRANSACTION_GATEWAY_ID_CONFLICT');
      error.code = 'PAID_TRANSACTION_GATEWAY_ID_CONFLICT';
      throw error;
    }
    return current;
  }

  if (!['pending', 'requires_action', 'processing'].includes(current.status)) {
    const error = new Error('INVALID_PAYMENT_STATE_TRANSITION');
    error.code = 'INVALID_PAYMENT_STATE_TRANSITION';
    throw error;
  }

  const result = db.prepare(`
    UPDATE payment_transactions
    SET
      status = 'paid',
      gateway_transaction_id = COALESCE(?, gateway_transaction_id),
      paid_at = datetime('now'),
      updated_at = datetime('now')
    WHERE id = ?
      AND status IN ('pending', 'requires_action', 'processing')
  `).run(gatewayTransactionId, transactionId);

  if (result.changes !== 1) {
    const error = new Error('PAYMENT_STATE_UPDATE_CONFLICT');
    error.code = 'PAYMENT_STATE_UPDATE_CONFLICT';
    throw error;
  }

  return db.prepare(`
    SELECT *
    FROM payment_transactions
    WHERE id = ?
      AND status = 'paid'
  `).get(transactionId);
}
function markFailed(transactionId) {
  db.prepare(`
    UPDATE payment_transactions
    SET
      status = 'failed',
      failed_at = datetime('now'),
      updated_at = datetime('now')
    WHERE id = ?
      AND status IN ('pending','requires_action','processing')
  `).run(transactionId);
}

function saveToken({
  userId,
  provider,
  tokenReference,
  brand = null,
  last4 = null,
  expiryMonth = null,
  expiryYear = null
}) {
  db.prepare(`
    INSERT INTO payment_tokens (
      user_id,
      provider,
      token_reference,
      brand,
      last4,
      expiry_month,
      expiry_year
    )
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(provider, token_reference)
    DO UPDATE SET
      brand = excluded.brand,
      last4 = excluded.last4,
      expiry_month = excluded.expiry_month,
      expiry_year = excluded.expiry_year,
      active = 1,
      updated_at = datetime('now')
  `).run(
    userId,
    provider,
    tokenReference,
    brand,
    last4,
    expiryMonth,
    expiryYear
  );

  return db.prepare(`
    SELECT *
    FROM payment_tokens
    WHERE provider = ?
      AND token_reference = ?
  `).get(provider, tokenReference);
}

function createRecurringMembership() {
  const error = new Error('manual_proof_payment_only');
  error.code = 'MANUAL_PROOF_PAYMENT_ONLY';
  throw error;
}
module.exports = {
  makeReference,
  createTransaction,
  markPaid,
  markFailed,
  saveToken,
  createRecurringMembership
};
