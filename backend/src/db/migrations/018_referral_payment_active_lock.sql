/*
 * Prevent concurrent active ZainCash payment sessions
 * for the same referral-rate upgrade.
 *
 * Scope is intentionally narrow:
 * - purpose_type = other
 * - provider = zaincash
 * - active/payment-success statuses only
 *
 * Failed/cancelled/refunded attempts remain retryable.
 */
CREATE UNIQUE INDEX
IF NOT EXISTS
idx_payment_referral_upgrade_zaincash_active_unique
ON payment_transactions(
  user_id,
  purpose_id,
  provider
)
WHERE purpose_type = 'other'
  AND provider = 'zaincash'
  AND status IN (
    'pending',
    'requires_action',
    'processing',
    'paid'
  )
  AND purpose_id IS NOT NULL;
