package com.corebank.ledger;

/**
 * Wrapper indicating whether a branch operation was newly executed or replayed via idempotency.
 */
public record BranchExecutionResult(
    BranchTransactionResponse response,
    boolean isReplay
) {}
