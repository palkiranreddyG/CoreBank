-- =============================================================================
-- CoreBank Database Migration V3
-- Milestone: M3a — Customer Profile and Accounts
-- Objective: Restart account_number_seq in the 11-digit range so that
--            11 sequence digits + 1 Luhn check digit = 12 total digits.
-- =============================================================================

ALTER SEQUENCE account_number_seq RESTART WITH 10000000001;

GRANT USAGE, SELECT ON SEQUENCE account_number_seq TO corebank_app;

