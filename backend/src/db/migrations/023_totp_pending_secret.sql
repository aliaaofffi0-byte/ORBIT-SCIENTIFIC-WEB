-- Add a separate pending TOTP secret so setup never overwrites an active factor.
ALTER TABLE users ADD COLUMN totp_pending_secret TEXT;
