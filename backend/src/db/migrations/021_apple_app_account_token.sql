-- ORBIT_APPLE_APP_ACCOUNT_TOKEN_V82
-- Permanent UUID binding between an Orbit account
-- and Apple StoreKit purchases.

ALTER TABLE users
ADD COLUMN apple_app_account_token TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS
idx_users_apple_app_account_token
ON users(apple_app_account_token)
WHERE apple_app_account_token IS NOT NULL;
