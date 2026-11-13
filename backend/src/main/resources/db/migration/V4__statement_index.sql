-- V4__statement_index.sql
-- Optimizes transaction history and statement window function queries by account, posted_at, and entry_id.
-- Eliminates explicit Sort nodes during running-balance calculation.
CREATE INDEX idx_ledger_entries_account_posted_entry ON ledger_entries (account_id, posted_at, entry_id);

