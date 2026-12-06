-- V7__onboarding_ack_at.sql
-- Add nullable onboarding_ack_at timestamp on customers and backfill existing approved/active accounts.
ALTER TABLE customers
    ADD COLUMN IF NOT EXISTS onboarding_ack_at TIMESTAMPTZ NULL;

UPDATE customers
SET onboarding_ack_at = COALESCE(updated_at, created_at, now()),
    onboarding_acknowledged = TRUE
WHERE status IN ('KYC_APPROVED', 'ACTIVE')
  AND onboarding_ack_at IS NULL;
