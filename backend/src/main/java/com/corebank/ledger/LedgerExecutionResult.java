package com.corebank.ledger;

/**
 * Encapsulates the execution result and whether it was an idempotent replay.
 */
public record LedgerExecutionResult(
    TransactionResponse response,
    boolean isReplay
) {}

