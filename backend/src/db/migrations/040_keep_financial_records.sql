-- Review M-p: wallet_transactions, subscriptions and user_memberships are deleted automatically
-- (ON DELETE CASCADE) when a user row is deleted. Accounts are anonymised, never deleted, but this
-- trigger makes sure a hard delete can never silently erase money records.
CREATE TRIGGER IF NOT EXISTS trg_users_keep_financial_records
BEFORE DELETE ON users
WHEN EXISTS (SELECT 1 FROM wallet_transactions WHERE user_id = OLD.id)
  OR EXISTS (SELECT 1 FROM subscriptions WHERE user_id = OLD.id AND COALESCE(price_paid_cents, 0) > 0)
  OR EXISTS (SELECT 1 FROM user_memberships WHERE user_id = OLD.id)
BEGIN
  SELECT RAISE(ABORT, 'user_has_financial_records: anonymise the account instead of deleting it');
END;
