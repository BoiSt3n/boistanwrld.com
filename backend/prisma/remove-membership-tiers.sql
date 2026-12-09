-- BOI ST#N: remove paid fan membership tiers (Supporter / Insider / VIP).
-- Run once in Supabase: Dashboard > SQL Editor > New query > paste > Run.
-- Wrapped in a transaction: if any line fails, nothing changes.
-- fan_accounts is empty, so no data is lost.

BEGIN;

DROP INDEX IF EXISTS fan_accounts_status_membership_idx;
ALTER TABLE fan_accounts DROP COLUMN IF EXISTS membership, DROP COLUMN IF EXISTS "memberSince";
DROP TYPE IF EXISTS "MembershipTier";
CREATE INDEX IF NOT EXISTS fan_accounts_status_idx ON fan_accounts (status);

COMMIT;
